// Runs in the game page itself. While its tab is hidden or minimized, Chrome runs the page's own timers as rarely as
// once a minute, so the game's countdown and Place Bet button fall behind the draw. timers.js sends a tick twice a
// second while automation is running and the tab is hidden; each tick runs the page's timers that are already due.
// Nothing runs early or twice, and with the tab in view the page uses Chrome's own timers as usual.
(() => {
    const native = { setTimeout: window.setTimeout, setInterval: window.setInterval, clearTimeout: window.clearTimeout, clearInterval: window.clearInterval };
    const timers = new Map();   // Chrome's own timer id -> { run, due, every }

    // Runs a timer if it is due. every: its interval, 0 for a single run.
    function run(id, timer, now) {
        if (timers.get(id) !== timer || now < timer.due - 4) return;
        if (timer.every) timer.due = Math.max(timer.due + timer.every, now + timer.every / 2);
        else { timers.delete(id); native.clearTimeout.call(window, id); }
        timer.run();
    }
    const wrap = (name, repeats) => {
        window[name] = function (fn, ms, ...args) {
            if (typeof fn !== 'function') return native[name].call(window, fn, ms, ...args);
            const delay = Math.max(0, Number(ms) || 0);
            const timer = { run: () => fn.apply(window, args), due: performance.now() + delay, every: repeats ? Math.max(4, delay) : 0 };
            const id = native[name].call(window, () => run(id, timer, performance.now()), delay);
            timers.set(id, timer);
            return id;
        };
    };
    wrap('setTimeout', false);
    wrap('setInterval', true);
    for (const name of ['clearTimeout', 'clearInterval']) window[name] = id => { timers.delete(Number(id)); native[name].call(window, id); };

    document.addEventListener('balls49-tick', () => {
        if (!document.hidden) return;
        const now = performance.now();
        // Only the timers waiting now: one added by these waits for the next tick.
        for (const [id, timer] of [...timers].filter(([, t]) => t.due <= now).sort((a, b) => a[1].due - b[1].due)) {
            try { run(id, timer, now); } catch (error) { native.setTimeout.call(window, () => { throw error; }, 0); }
        }
    });
})();

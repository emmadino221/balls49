'use strict';
// The game keeps playing while its tab is hidden or minimized (docs/76).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const read = file => fs.readFileSync(path.join(__dirname, 'balls49-extension', file), 'utf8').replace(/\r\n/g, '\n');

// A page whose own timers Chrome runs only when asked: chrome(ms) moves the time on and runs them, later(ms) only moves the time.
function page() {
    const s = { now: 0, hidden: true, chromeTimers: new Map(), id: 0, tick: null };
    const add = repeats => (fn, ms = 0) => { s.chromeTimers.set(++s.id, { fn, due: s.now + ms, ms, repeats }); return s.id; };
    const drop = id => { s.chromeTimers.delete(id); };
    const window = { setTimeout: add(false), setInterval: add(true), clearTimeout: drop, clearInterval: drop };
    vm.runInNewContext(read('page-timers.js'), { window, performance: { now: () => s.now }, Map, Math, Number,
        document: { get hidden() { return s.hidden; }, addEventListener: (type, fn) => { assert.equal(type, 'balls49-tick'); s.tick = fn; } } });
    s.later = ms => { s.now += ms; };
    s.chrome = () => { for (const [id, t] of [...s.chromeTimers]) if (t.due <= s.now && s.chromeTimers.has(id)) { if (t.repeats) t.due = s.now + t.ms; else s.chromeTimers.delete(id); t.fn(); } };
    return { s, window };
}

test('hidden: ticks run the page timers that are due, once, in order, never early', () => {
    const { s, window } = page(), ran = [];
    window.setTimeout(x => ran.push(x), 900, 'b'); window.setTimeout(() => ran.push('a'), 300); window.setTimeout(() => ran.push('late'), 5000);
    s.later(200); s.tick(); assert.deepEqual(ran, []);
    s.later(800); s.tick(); s.tick(); assert.deepEqual(ran, ['a', 'b']);
    s.chrome(); assert.deepEqual(ran, ['a', 'b'], 'Chrome does not run them again');
    s.later(4000); s.chrome(); s.tick(); assert.deepEqual(ran, ['a', 'b', 'late']);
});
test('hidden: a countdown that sets its next timer each time keeps going; cancelled timers never run', () => {
    const { s, window } = page(); let beats = 0, never = 0, every = 0;
    (function beat() { beats++; window.setTimeout(beat, 1000); })();
    window.clearTimeout(window.setTimeout(() => never++, 1000));
    const interval = window.setInterval(() => every++, 1000);
    for (let i = 0; i < 20; i++) { s.later(500); s.tick(); }
    assert.ok(beats >= 10 && beats <= 11, `${beats}`); assert.ok(every >= 9 && every <= 10, `${every}`);
    window.clearInterval(interval); const was = every;
    for (let i = 0; i < 6; i++) { s.later(500); s.tick(); s.chrome(); }
    assert.equal(every, was); assert.equal(never, 0);
});
test('in view: ticks do nothing and Chrome runs the timers; one failing timer does not stop the others', () => {
    const { s, window } = page(); let ran = 0, every = 0;
    s.hidden = false; window.setTimeout(() => ran++, 100); window.setInterval(() => every++, 100);
    s.later(150); s.tick(); assert.equal(ran, 0);
    s.chrome(); s.later(100); s.chrome(); assert.deepEqual([ran, every], [1, 2]);
    s.hidden = true; window.setTimeout(() => { throw new Error('page'); }, 10); window.setTimeout(() => ran++, 20);
    s.later(50); s.tick(); assert.equal(ran, 2);
});

test('a Place Bet button that stays grey skips two draws and stops on the third; an open one starts the count again', async () => {
    const source = read('content.js'), cut = name => { const at = source.indexOf(`async function ${name}(`); return source.slice(at, source.indexOf('\n}\n', at) + 3); };
    const button = { grey: true }; let clock = 0;
    const c = vm.createContext({ SERVER_URL: '', CLIENT_ID: '', EXECUTION_CLIENT_TOKEN: '', console: { error() {}, warn() {} }, Date: { now: () => clock }, Number, Set, Math, Error, String, Infinity, Array,
        sleep: async ms => { clock += ms; }, getStorage: async () => ({ running: true }), setOverlayDecisionReason() {}, describeControl: () => '', safeClick() { c.clicks++; },
        getLiveAccountBalance: () => 1000 - c.clicks * 50, findPlaceBetButton: () => button.missing ? null : button, isControlDisabled: b => !b || b.grey, document: { querySelector: () => null, querySelectorAll: () => [] },
        extensionFetch: async () => ({ ok: true, status: 200, json: async () => ({ action: 'EXECUTE_BET', drawId: c.lastExecutedDrawId, timeLeftMs: 40000 }) }), clicks: 0 });
    vm.runInContext(`var betBalanceUnconfirmed=false, placementWindowClosed=false, placementFailureReason='', executionNotice='', liveBalanceLagging=false, lastExecutedDrawId='';
        var GREY_DRAWS=${/const GREY_DRAWS = (\d+)/.exec(source)[1]}, greyDraws=[];\n${cut('placeBet')}`, c);
    const draw = async id => { c.placementWindowClosed = false; c.lastExecutedDrawId = id; return [await c.placeBet(), c.placementWindowClosed]; };
    assert.deepEqual(await draw('1'), [false, true]);
    assert.deepEqual(await draw('1'), [false, true], 'a second game of the same draw is not another draw');
    assert.deepEqual(await draw('2'), [false, true]);
    assert.deepEqual(await draw('3'), [false, false], 'not only a closed window: automation stops');
    assert.equal(c.clicks, 0);
    button.grey = false; assert.deepEqual(await draw('4'), [true, false]); assert.equal(c.clicks, 1);
    button.grey = true; assert.deepEqual(await draw('5'), [false, true]);
    button.missing = true; assert.deepEqual(await draw('6'), [false, false], 'a page without the button stops at once');
});

test('the page script runs in the game page before it starts, and the tab is never put to sleep', () => {
    const scripts = JSON.parse(read('manifest.json')).content_scripts.find(x => x.js.includes('page-timers.js'));
    assert.deepEqual([scripts.world, scripts.run_at, scripts.matches], ['MAIN', 'document_start', ['https://logigames.bet9ja.com/*']]);
    assert.match(read('background.js'), /tabs\.update\(sender\.tab\.id, \{ autoDiscardable: false \}\)/);
    assert.match(read('timers.js'), /if \(running && document\.hidden\) document\.dispatchEvent\(new Event\('balls49-tick'\)\)/);
});

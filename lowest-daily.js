'use strict';
// The owner can let a live prediction follow the logic with the lowest average daily losing streak: the average of
// each finished day's highest losing streak (daily-logic-streaks.js, the last 7 days as the owner page shows them).
// The website keeps which markets follow it, and tells the bot to stay on that logic (live-logic.js) whenever the
// lowest one changes, normally just after midnight. If the website is off, the bot stays on the last one.
// Learning and Highest are never chosen here: they only play when the owner picks them by name.
const { MARKETS, RULES } = require('./adaptive-rules');
const { isLearned } = require('./learned-picks');

const LOWEST = 'LOWEST_DAILY';
const PART = .75;       // fewer picks than this share of the day's most: the day was not counted in full
const MIN_DAYS = 2;     // finished days needed
const CHECK = 300000;

// board: read(7) of daily-logic-streaks.js. Every logic is averaged over the same finished days, so none looks
// better because a bad day is missing. Logics without the two newest finished days are left out.
// -> { days, averages: { rule: number }, best: [rules with the lowest average] }
function lowest(board, market) {
    const rows = (board?.markets?.[market] || []).filter(r => r.rule && RULES[market].includes(r.rule)), all = board?.markets?.[market] || [];
    const finished = (board?.days || []).map((d, i) => ({ day: d.day, i })).filter(d => d.day < board.today);
    const whole = (row, i) => { const most = Math.max(0, ...all.map(r => r.days[i]?.[0] || 0)); return !!row.days[i] && row.days[i][0] >= most * PART; };
    const newest = finished.slice(0, MIN_DAYS), none = { days: 0, averages: {}, best: [] };
    if (newest.length < MIN_DAYS) return none;
    const able = rows.filter(r => !isLearned(r.rule) && newest.every(d => whole(r, d.i)));
    if (!able.length) return none;
    const days = finished.filter(d => able.every(r => whole(r, d.i)));
    const average = r => days.reduce((sum, d) => sum + r.days[d.i][2], 0) / days.length;
    const shown = rows.filter(r => days.every(d => whole(r, d.i)));
    const least = Math.min(...able.map(average));
    return { days: days.length, averages: Object.fromEntries(shown.map(r => [r.rule, Math.round(average(r) * 10) / 10])), best: able.filter(r => average(r) === least).map(r => r.rule) };
}

// daily: daily-logic-streaks.js. ask: sends { action: 'live-logic', market?, rule? } to the bot and returns its view.
function createLowestDaily(db, daily, ask, { now = () => Date.now(), log = console } = {}) {
    db.exec('CREATE TABLE IF NOT EXISTS live_logic_lowest (market TEXT PRIMARY KEY, since INTEGER NOT NULL)');
    const follows = () => new Map(db.prepare('SELECT market, since FROM live_logic_lowest').all().filter(r => MARKETS.includes(r.market)).map(r => [r.market, r.since]));
    const add = db.prepare('INSERT OR IGNORE INTO live_logic_lowest(market, since) VALUES (?, ?)'), drop = db.prepare('DELETE FROM live_logic_lowest WHERE market = ?');
    // One change at a time, so a check never undoes what the owner has just chosen.
    let queue = Promise.resolve();
    const inTurn = work => { const result = queue.then(work); queue = result.catch(() => {}); return result; };

    function show(view, board) {
        const on = follows();
        return { ...view, markets: Object.fromEntries(Object.entries(view.markets).map(([market, m]) => [market, { ...m, lowest: on.get(market) || null, daily: lowest(board, market) }])) };
    }
    // Moves every following market to its lowest logic. A tie keeps the logic it is on.
    async function settle(view, board) {
        if (!daily.ready()) return view;   // the past days are still being worked out
        for (const market of follows().keys()) {
            const { best } = lowest(board, market), locked = view.markets[market]?.locked;
            if (!best.length || best.includes(locked)) continue;
            view = await ask({ action: 'live-logic', market, rule: best[0] });
            log.log(`[LiveLogic] ${market}: now on ${best[0]}, the lowest average daily losing streak.`);
        }
        return view;
    }
    return {
        view: () => inTurn(async () => show(await ask({ action: 'live-logic' }), daily.read(7))),
        // rule: a logic, null for automatic, or LOWEST.
        set: (market, rule) => inTurn(async () => {
            const board = daily.read(7);
            if (rule === LOWEST) {
                const view = await ask({ action: 'live-logic' });   // the bot must answer before anything is saved
                add.run(market, now());
                return show(await settle(view, board), board);
            }
            const view = await ask({ action: 'live-logic', market, rule });
            drop.run(market);
            return show(view, board);
        }),
        check: () => inTurn(async () => { if (follows().size) await settle(await ask({ action: 'live-logic' }), daily.read(7)); }),
        start() {
            const run = () => this.check().catch(error => log.error('[LiveLogic] Could not check the lowest daily average:', error.message));
            setInterval(run, CHECK).unref();
        }
    };
}
module.exports = { LOWEST, MIN_DAYS, lowest, createLowestDaily };

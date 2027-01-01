'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const live = require('./live-logic');
const { MARKETS, RULES } = require('./adaptive-rules');
const { LOWEST, lowest, createLowestDaily } = require('./lowest-daily');

const DAYS = ['2027-01-04', '2027-01-03', '2027-01-02', '2027-01-01'];
const cell = (worst, picks = 1700) => worst === null ? null : [picks, 700, worst, 0];
// streaks: { rule: [today, yesterday, ...] }; every other logic of every market has 9 a day.
function board(streaks = {}, market = 'betzero') {
    return { today: DAYS[0], days: DAYS.map(day => ({ day, draws: 1700 })), markets: Object.fromEntries(MARKETS.map(m => [m, [{ rule: null, days: DAYS.map(() => cell(1)) },
        ...[...RULES[m], ...(m === 'bet49' ? ['FAST_FOUR'] : [])].map(rule => ({ rule, days: (m === market && streaks[rule] || [9, 9, 9, 9]).map(v => Array.isArray(v) ? cell(...v) : cell(v)) }))]])) };
}
const quiet = { log() {}, error() {} };
function setup(first, { ready = true, locks = {} } = {}) {
    const db = new DatabaseSync(':memory:'), s = { board: first, ready, locks, sent: [], down: false };
    const ask = async data => {
        if (s.down) throw new Error('down');
        if (data.market) { s.sent.push([data.market, data.rule]); s.locks = live.set(s.locks, data.market, data.rule, 1); }
        return { drawId: 1, ...live.view(s.locks) };
    };
    s.follow = createLowestDaily(db, { read: () => s.board, ready: () => s.ready }, ask, { now: () => 50, log: quiet });
    return s;
}

test('the lowest average of the finished days wins; today does not count', () => {
    const r = lowest(board({ HOTTEST: [30, 5, 6, 7], COLDEST: [1, 8, 8, 8] }), 'betzero');
    assert.deepEqual([r.days, r.best, r.averages.HOTTEST, r.averages.COLDEST], [3, ['HOTTEST'], 6, 8]);
});
test('Learning, Highest, the live row and Bet49 4 numbers are never chosen', () => {
    const r = lowest(board({ LEARNED: [1, 1, 1, 1], LEARNED_HIGHEST: [1, 1, 1, 1], HOTTEST: [9, 8, 8, 8] }), 'betzero');
    assert.deepEqual([r.best, r.averages.LEARNED], [['HOTTEST'], 1], 'its average is still shown');
    const four = lowest(board({ FAST_FOUR: [1, 1, 1, 1] }, 'bet49'), 'bet49');
    assert.ok(!four.best.includes('FAST_FOUR') && four.averages.FAST_FOUR === undefined);
});
test('all logics are compared on the same full days', () => {
    // Fast has no first day, where the others lost most: that day is left out for all.
    const r = lowest(board({ FAST_STAY: [5, 7, 7, null], HOTTEST: [5, 6, 6, 40] }), 'betzero');
    assert.deepEqual([r.days, r.best], [2, ['HOTTEST']]);
    // A day counted only in part is not a full day: this logic is left out.
    assert.deepEqual(lowest(board({ HOTTEST: [5, [1, 200], 5, 5], COLDEST: [9, 8, 8, 8] }), 'betzero').best, ['COLDEST']);
    const short = board(); short.days = short.days.slice(0, 2);
    assert.deepEqual(lowest(short, 'betzero').best, [], 'one finished day is too few');
    assert.deepEqual(lowest(null, 'betzero').best, []);
});
test('following: it tells the bot at once, and again only when the lowest one changes', async () => {
    const s = setup(board({ HOTTEST: [9, 5, 5, 5] }));
    const view = await s.follow.set('betzero', LOWEST);
    assert.deepEqual(s.sent, [['betzero', 'HOTTEST']]);
    assert.deepEqual([view.markets.betzero.locked, view.markets.betzero.lowest, view.markets.hilo.lowest], ['HOTTEST', 50, null]);
    await s.follow.check();
    assert.equal(s.sent.length, 1);
    s.board = board({ HOTTEST: [9, 5, 5, 5], COLDEST: [9, 5, 5, 5] });
    await s.follow.check();
    assert.equal(s.sent.length, 1, 'a tie keeps the logic it is on');
    s.board = board({ HOTTEST: [9, 9, 5, 5], COLDEST: [9, 5, 5, 5] });
    await s.follow.check();
    assert.deepEqual(s.sent.at(-1), ['betzero', 'COLDEST']);
});
test('choosing a logic or Automatic ends it, and a check at the same moment does not undo that', async () => {
    for (const choice of ['LAST_DRAW', null]) {
        const s = setup(board({ HOTTEST: [9, 5, 5, 5] }));
        await s.follow.set('betzero', LOWEST);
        s.board = board({ COLDEST: [9, 5, 5, 5] });
        const [view] = await Promise.all([s.follow.set('betzero', choice), s.follow.check()]);
        assert.equal(view.markets.betzero.lowest, null);
        assert.equal(s.locks.betzero?.rule ?? null, choice);
    }
});
test('it waits while past days are worked out, and nothing is saved when the bot does not answer', async () => {
    const s = setup(board({ HOTTEST: [9, 5, 5, 5] }), { ready: false });
    await s.follow.set('betzero', LOWEST);
    assert.deepEqual(s.sent, []);
    s.ready = true;
    await s.follow.check();
    assert.deepEqual(s.sent, [['betzero', 'HOTTEST']]);
    const t = setup(board()); t.down = true;
    await assert.rejects(t.follow.set('hilo', LOWEST));
    t.down = false;
    assert.equal((await t.follow.view()).markets.hilo.lowest, null);
    await s.follow.set('betzero', LOWEST); s.down = true;
    await assert.rejects(s.follow.set('betzero', null));
    s.down = false;
    assert.equal((await s.follow.view()).markets.betzero.lowest, 50, 'still following');
});

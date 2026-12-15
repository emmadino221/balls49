'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const best = require('./best-against-luck');

// Markets in the API's order (time-history.js); codes: W win, L loss, S skip.
const MARKETS = ['betzero', 'betzeroSingle', 'bet49', 'rainbow', 'hilo', 'totalColor', 'totalColor1'];
const LUCK = { betzero: 0.6, betzeroSingle: 0.88, bet49: 0.12, rainbow: 0.65, hilo: 0.5, totalColor: 0.75, totalColor1: 0.25 };
const START = Date.UTC(2026, 11, 16, 8);
// n draws from id; wins: { market: how many of the n each market wins (the first ones) }.
function history(from, n, wins) {
    const rows = [];
    for (let i = 0; i < n; i++) {
        const codes = MARKETS.map(m => (i < (wins[m] ?? 0) ? 'W' : 'L')).join('');
        rows.push([from + i, new Date(START + i * 60000).toISOString(), codes, MARKETS.map(m => LUCK[m].toFixed(4)).join(',')]);
    }
    return { markets: MARKETS, rows };
}

test('the recovery stake makes one win cover the shortfall plus normal profit', () => {
    assert.equal(best.nextStake('sum', { base: 500, odds: 2, deficit: 0 }), 500);
    assert.equal(best.nextStake('sum', { base: 500, odds: 2, deficit: 3000 }), 3500);
    // BetZero 1.65: (3000 + 500 x 0.65) / 0.65 = 5115.4, rounded up.
    assert.equal(best.nextStake('u4', { base: 500, odds: 1.65, deficit: 3000 }), 5116);
    // Total Color 3-way: each of the 3 selections; one win returns 3.8, so 0.8 above the cost.
    assert.equal(best.nextStake('totalColor', { base: 500, odds: 3.8, deficit: 3000 }), 4250);
    assert.equal(best.nextStake('sum', { base: 0, odds: 2, deficit: 3000 }), 0);
    assert.equal(best.nextStake('totalColor', { base: 500, odds: 3, deficit: 0 }), 0, 'no profit possible: no bet');
});

test('a shared shortfall carries across markets and a win clears it', () => {
    const s = best.fresh();
    best.settle(s, { unit: 500, odds: 2, won: false });                 // High / Low lost 500
    best.settle(s, { unit: 1000, count: 3, odds: 3.8, won: false });    // Total Color lost 3000
    assert.deepEqual([s.deficit, s.step], [3500, 3]);
    const stake = best.nextStake('u4', { base: 500, odds: 1.65, deficit: s.deficit });
    const { spent, returned } = best.settle(s, { unit: stake, odds: 1.65, won: true });
    assert.deepEqual([s.deficit, s.step], [0, 1]);
    assert.ok(returned - spent >= 3500 + 500 * 0.65 - 1, 'the win covers the shortfall and the normal profit');
});

test('the best market among the ones this draw can play; BetZero Single is never chosen', () => {
    // BetZero Single beats luck most, then High / Low, then Rainbow.
    const records = require('./web/src/market-dashboard.js').parseTimeHistory(history(100, 100, { betzeroSingle: 100, hilo: 60, rainbow: 70, betzero: 60, bet49: 12, totalColor: 75, totalColor1: 25 }));
    const ranking = best.rank(records, { since: START, now: START + DAY_MS() });
    assert.deepEqual(ranking.slice(0, 2).map(r => r.key), ['sum', 'color']);
    assert.ok(!ranking.some(r => r.key === 'betzeroSingle'));
    assert.equal(best.choose(ranking, ['u4', 'color', 'sum']).key, 'sum');
    assert.equal(best.choose(ranking, ['u4', 'color']).key, 'color');
    assert.equal(best.choose(ranking, []), null);
    assert.equal(best.choose(null, ['sum']), null);
});
function DAY_MS() { return 86400000; }

test('fewer than 30 results: no ranking, so nothing is chosen', () => {
    const records = require('./web/src/market-dashboard.js').parseTimeHistory(history(100, 20, { hilo: 15 }));
    assert.deepEqual(best.rank(records, { since: START, now: START + DAY_MS() }), []);
});

test('the feed counts from where the page does, adds new draws, and goes stale', async () => {
    let clock = START + 3600000, review = { rulesSince: START, rulesFromDraw: 150 };
    const asked = [];
    const all = history(100, 120, { hilo: 120 });
    const fetchJson = async path => {
        asked.push(path);
        if (path.startsWith('/public-loss-review')) return review;
        const after = Number(new URL(path, 'https://x').searchParams.get('after'));
        return { markets: all.markets, rows: all.rows.filter(r => r[0] > after) };
    };
    const feed = best.createFeed({ fetchJson, now: () => clock });
    const ranking = await feed.refresh();
    assert.equal(ranking[0].key, 'sum');
    assert.equal(ranking[0].settled, 70, 'only draws from the first switching draw (150) on');
    assert.match(asked[1], /after=149/);
    all.rows.push(...history(220, 5, { hilo: 0 }).rows.map(r => [r[0], new Date(START + 125 * 60000).toISOString(), r[2], r[3]]));
    assert.equal((await feed.refresh())[0].settled, 75);
    assert.match(asked[3], /after=219/, 'later refreshes ask only for newer draws');
    clock += best.STALE_MS + 1;
    assert.equal(feed.current(), null, 'too old to bet on');
    // Before rule switching the page counts from the fixed rules.
    review = {};
    await feed.refresh();
    assert.deepEqual(feed.start(), { since: best.OWN_STATISTICS_SINCE, fromDraw: null });
});

test('saved state is cleaned', () => {
    assert.deepEqual(best.clean({ deficit: -5, step: 0, lastKey: 'nope', lastStake: 'x' }), best.fresh());
    assert.deepEqual(best.clean({ deficit: 1200, step: 4, lastKey: 'sum', lastStake: 700, lastDrawId: 5961000 }),
        { deficit: 1200, step: 4, lastKey: 'sum', lastStake: 700, lastDrawId: '5961000' });
    // A placed bet waiting to settle survives a restart; a broken one is dropped.
    assert.deepEqual(best.clean({ pending: { drawId: 5961001, key: 'u4', stake: 5116, gap: 0.02 } }).pending, { drawId: '5961001', key: 'u4', stake: 5116, gap: 0.02 });
    assert.equal(best.clean({ pending: { drawId: 'x', key: 'u4', stake: 5116 } }).pending, undefined);
    assert.equal(best.clean({ pending: { drawId: 1, key: 'betzeroSingle', stake: 5 } }).pending, undefined);
});

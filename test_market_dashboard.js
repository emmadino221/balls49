'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

const load = () => import(pathToFileURL(path.join(__dirname, 'web/src/market-dashboard.js')).href);
// Markets in the API's order; codes: W win, L loss, S skip, P pending.
const MARKETS = ['betzero', 'betzeroSingle', 'bet49', 'rainbow', 'hilo', 'totalColor', 'totalColor1'];
const DAY1 = Date.UTC(2026, 11, 13, 9), DAY2 = Date.UTC(2026, 11, 14, 9);
const row = (id, time, betzero, chance = '0.6000') =>
    [id, new Date(time).toISOString(), betzero + 'SSSSSS', [chance, '', '', '', '', '', ''].join(',')];

test('win rate, luck, losing runs and daily series per market', async () => {
    const { parseTimeHistory, marketSummary } = await load();
    const records = parseTimeHistory({ markets: MARKETS, rows: [
        row(1, DAY1, 'W'), row(2, DAY1 + 60e3, 'L'), row(3, DAY1 + 120e3, 'S'), row(4, DAY1 + 180e3, 'L'),
        row(5, DAY2, 'L'), row(6, DAY2 + 60e3, 'W'), row(7, DAY2 + 120e3, 'L'), row(8, DAY2 + 180e3, 'P'),
    ] });
    const s = marketSummary(records, 'betzero', { now: DAY2 + 3600e3 });
    assert.equal(s.settled, 6);
    assert.equal(s.wins, 2);
    assert.equal(s.skips, 1);
    assert.equal(s.winRate, 2 / 6);
    assert.ok(Math.abs(s.luckRate - 0.6) < 1e-9);
    // A skip neither breaks nor extends a run: 2, skip, 4, 5 is three losses in a row.
    assert.equal(s.worstLosingRun, 3);
    assert.equal(s.losingRunNow, 1);
    assert.deepEqual(s.daily.map(d => [d.day, d.n, d.wins, d.worstLosingRun]), [['2026-12-13', 3, 1, 2], ['2026-12-14', 3, 1, 1]]);
    assert.deepEqual(s.recent.map(r => r.outcome), ['WIN', 'LOSS', 'SKIP', 'LOSS', 'LOSS', 'WIN', 'LOSS']);
    assert.equal(s.verdict.key, 'small');
    // Last 1 day: only the second day's draws.
    assert.equal(marketSummary(records, 'betzero', { days: 1, now: DAY2 + 3600e3 }).settled, 3);
});

test('verdict against luck needs enough results and a clear gap', async () => {
    const { parseTimeHistory, marketSummary } = await load();
    const rows = Array.from({ length: 100 }, (_, i) => row(i + 1, DAY1 + i * 50e3, i < 80 ? 'W' : 'L', '0.5000'));
    const above = marketSummary(parseTimeHistory({ markets: MARKETS, rows }), 'betzero');
    assert.equal(above.verdict.key, 'above');
    const even = Array.from({ length: 100 }, (_, i) => row(i + 1, DAY1 + i * 50e3, i % 2 ? 'W' : 'L', '0.5000'));
    assert.equal(marketSummary(parseTimeHistory({ markets: MARKETS, rows: even }), 'betzero').verdict.key, 'luck');
});

test('dashboard covers all seven markets and picks the best against luck', async () => {
    const { parseTimeHistory, dashboard, MARKETS: names } = await load();
    assert.equal(names.length, 7);
    const rows = Array.from({ length: 40 }, (_, i) => row(i + 1, DAY1 + i * 50e3, i < 30 ? 'W' : 'L', '0.5000'));
    const report = dashboard(parseTimeHistory({ markets: MARKETS, rows }), { now: DAY1 + 86400e3 });
    assert.equal(report.markets.length, 7);
    assert.equal(report.draws, 40);
    assert.equal(report.best.market, 'betzero');
    assert.equal(report.longestRunNow.market, 'betzero');
    assert.equal(report.longestRunNow.losingRunNow, 10);
    assert.throws(() => parseTimeHistory({}), /incomplete/);
});

test('since keeps only draws from the switch on', async () => {
    const { parseTimeHistory, marketSummary, dashboard } = await load();
    const records = parseTimeHistory({ markets: MARKETS, rows: [row(1, DAY1, 'W'), row(2, DAY2, 'L'), row(3, DAY2 + 60e3, 'W')] });
    const since = DAY2 - 1000;
    assert.equal(marketSummary(records, 'betzero', { since, now: DAY2 + 3600e3 }).settled, 2);
    assert.equal(dashboard(records, { since, now: DAY2 + 3600e3 }).draws, 2);
    // A day range cannot reach back before the switch either.
    assert.equal(marketSummary(records, 'betzero', { days: 7, since, now: DAY2 + 3600e3 }).settled, 2);
});

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, 'web/src/prediction-graphs.js')).href);
const draw = (drawId, balls, predicted, result, status = 'SETTLED') => ({ drawId: String(drawId), status, predicted, result: { balls, ...result } });
const A = [1, 2, 3, 4, 5, 6], B = [7, 8, 9, 10, 11, 49];

test('only finished draws are used, oldest first, and skipped ones carry no pick', async () => {
    const { settledDraws } = await load();
    const rows = settledDraws([
        draw(12, A, { betzero: [1, 2, 3, 4] }, { betzero: 'PENDING' }, 'PENDING'),
        draw(11, B, { betzero: [7, 20, 21, 22] }, { betzero: 'LOSS' }),
        draw(10, A, { betzero: [20, 21, 22, 23] }, { betzero: 'SKIP' }),
        draw(9, [1, 2, 3], { betzero: [20, 21, 22, 23] }, { betzero: 'WIN' }),
    ], 'betzero');
    assert.deepEqual(rows.map(r => [r.drawId, r.outcome, r.picks.length]), [[10, 'SKIP', 0], [11, 'LOSS', 4]]);
});

test('number board: drawn, longest wait, and right picks (BetZero stays out, Bet49 comes out)', async () => {
    const { numberStats } = await load();
    const rows = [A, B, B, A].map((balls, i) => ({ drawId: i, balls, picks: [1], outcome: 'WIN' }));
    const [zero] = numberStats(rows, 'betzero'), [one] = numberStats(rows, 'bet49');
    assert.deepEqual([zero.drawn, zero.longestWait, zero.picked, zero.right, one.right], [2, 2, 4, 2, 2]);
    assert.deepEqual([1, 2, 3, 49].map(n => numberStats([], 'bet49')[n - 1].color), ['red', 'blue', 'green', 'yellow']);
});

test('BetZero hits against luck: the luck column adds up to the draws', async () => {
    const { hitSpread } = await load();
    const spread = hitSpread([{ balls: A, picks: [1, 2, 20, 21] }, { balls: B, picks: [1, 2, 20, 21] }, { balls: B, picks: [] }]);
    assert.deepEqual(spread.map(b => b.count), [1, 0, 1, 0, 0]);
    assert.ok(Math.abs(spread.reduce((a, b) => a + b.luck, 0) - 2) < 1e-9);
    assert.ok(Math.abs(spread[0].luck / 2 - 0.5825) < 0.001);
});

test('losing runs, rolling win rate and pick records', async () => {
    const { losingRuns, rollingRate, pickRecord } = await load();
    const rows = [...'LLWLSLWWL'].map((c, i) => ({ drawId: i, outcome: { L: 'LOSS', W: 'WIN', S: 'SKIP' }[c], picks: c === 'S' ? [] : ['red', 'blue', 'black'] }));
    assert.deepEqual(losingRuns(rows), { longest: 2, bars: [{ label: '1', count: 1 }, { label: '2', count: 2 }] });
    assert.equal(losingRuns(Array(35).fill({ outcome: 'LOSS' })).bars.at(-1).label, '33-36');
    assert.deepEqual(rollingRate(rows, 4).map(p => p.value), [.25, .25, .5, .5, .5]);
const played = rows.map((r, i) => ({ ...r, balls: i ? [1, 4, 7, 2, 3, 5] : [3, 6, 9, 1, 2, 4], total: i ? 22 : 200 }));
    const green = pickRecord(played, 'totalColor').find(g => g.key === 'green');
    assert.deepEqual([green.picked, green.won, green.draws, green.hits], [8, 3, 9, 8]);
    assert.deepEqual(pickRecord(played, 'hilo').map(g => g.hits), [1, 8]);
    assert.deepEqual(pickRecord(played, 'rainbow').map(g => g.hits), [9, 8, 1]);
});

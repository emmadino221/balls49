'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { betzero, betzeroSingle, BETZERO_STRATEGY } = require('./own-picks');
const { fromDraws } = require('./own-draw-statistics');

const stats = (streaks, sourceDrawId = 100) => ({ source: 'OWN_DRAWS', sourceDrawId, available: true,
    numberStreaks: streaks, colourTotals: { windowFirstDrawId: 1, windowSize: 100 } });
const streaksWith = ones => Array.from({ length: 49 }, (_, i) => ones.includes(i + 1) ? 1 : (i % 2 ? 2 : 0));

test('BetZero picks the four lowest numbers with streak exactly 1', () => {
    const pick = betzero(stats(streaksWith([40, 3, 17, 8, 22])), 101);
    assert.equal(pick.status, 'ACTIVE');
    assert.deepEqual(pick.numbers, [3, 8, 17, 22]);
    assert.equal(pick.strategy, BETZERO_STRATEGY);
    assert.equal(pick.sourceDrawId, 100);
});

test('BetZero skips with fewer than four, wrong draw or no statistics', () => {
    assert.equal(betzero(stats(streaksWith([3, 8, 17])), 101).status, 'SKIP');
    assert.equal(betzero(stats(streaksWith([3, 8, 17, 22])), 102).reason, 'OWN_STATISTICS_NOT_FOR_THIS_DRAW');
    assert.match(betzero({ available: false, reason: 'MISSING_DRAWS' }, 101).reason, /OWN_STATISTICS_UNAVAILABLE: MISSING_DRAWS/);
    assert.equal(betzero(null, 101).status, 'SKIP');
});

test('BetZero works end to end from the collector draws', () => {
    const MIDNIGHT = Date.UTC(2026, 11, 14, 23);
    // Draw 1 is yesterday's; today's draws are 2-5. Numbers in exactly one of today's draws have streak 1.
    const draws = [[1, [1, 2, 3, 4, 5, 6], -40], [2, [10, 11, 12, 13, 14, 15], 10], [3, [10, 20, 21, 22, 23, 24], 60],
        [4, [30, 31, 32, 33, 34, 35], 110], [5, [40, 41, 42, 43, 44, 45], 160]]
        .map(([id, balls, s]) => ({ id: String(id), dr: balls.join(','), timestamp: new Date(MIDNIGHT + s * 1000).toISOString() }));
    const pick = betzero(fromDraws(draws, 6), 6);
    assert.equal(pick.status, 'ACTIVE');
    assert.deepEqual(pick.numbers, [11, 12, 13, 14]); // 10 came out twice in a row: streak 2
});

test('BetZero Single is the smallest number of the last draw plus 10', () => {
    const draws = [{ id: '100', dr: '12,5,33,40,21,9' }, { id: '99', dr: '1,2,3,4,5,6' }];
    assert.equal(betzeroSingle(draws, 101), 15);
    assert.equal(betzeroSingle([{ id: '100', dr: '40,41,42,43,44,45' }], 101), 'SKIP'); // 50 is over 49
    assert.equal(betzeroSingle(draws, 102), 'SKIP');                                   // previous draw missing
    assert.equal(betzeroSingle([{ id: '100', dr: '1,1,2,3,4,5' }], 101), 'SKIP');        // invalid result
});

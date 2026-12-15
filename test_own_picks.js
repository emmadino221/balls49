'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const ownPicks = require('./own-picks');
const { fromDraws } = require('./own-draw-statistics');

const MIDNIGHT = Date.UTC(2026, 11, 14, 23);
const stats = (counts, gaps = Array(49).fill(0), extra = {}) => ({ source: 'OWN_DRAWS', sourceDrawId: 100, available: true,
    numberCounts: counts, numberGaps: gaps, colourTotals: { red: 10, blue: 8, green: 12, black: 2, windowSize: 32 },
    highLow: { h: 3, l: 2 }, highLowCounts: { h: 15, l: 12, m: 5 }, ...extra });
const countsWith = map => Array.from({ length: 49 }, (_, i) => map[i + 1] ?? 5);

test('BetZero takes the 4 numbers that came out least; ties go to the longest unseen', () => {
    const gaps = Array(49).fill(0); gaps[29] = 9; gaps[39] = 2;           // 30 unseen longer than 40
    const pick = ownPicks.betzero(stats(countsWith({ 7: 1, 3: 2, 40: 2, 30: 2, 12: 3 }), gaps), 101);
    assert.equal(pick.status, 'ACTIVE');
    assert.deepEqual(pick.numbers, [7, 30, 40, 3]);
    assert.equal(pick.strategy, ownPicks.BETZERO_STRATEGY);
});

test('BetZero Single is the number that came out least; Bet49 the one that came out most', () => {
    const s = stats(countsWith({ 22: 0, 9: 11, 44: 11 }), Array.from({ length: 49 }, (_, i) => i === 43 ? 0 : 4));
    assert.equal(ownPicks.betzeroSingle(s, 101), 22);
    assert.deepEqual(ownPicks.bet49(s, 101).numbers, [44]);          // tie at 11: 44 seen more recently
});

test('colours go to the fewest wins; High/Low to the side seen more often', () => {
    const c = ownPicks.colours(stats(countsWith({})), 101);
    assert.equal(c.single, 'blue');
    assert.deepEqual(c.pair, ['blue', 'red']);
    assert.equal(ownPicks.highLow(stats(countsWith({})), 101), 'HIGH');
    assert.equal(ownPicks.highLow(stats(countsWith({}), undefined, { highLowCounts: { h: 4, l: 4, m: 0 } }), 101), null);
});

test('every market skips without statistics for the draw', () => {
    for (const s of [null, { available: false, reason: 'MISSING_DRAWS' }, stats(countsWith({}))]) {
        const target = s?.available ? 102 : 101;                       // wrong draw for the available one
        assert.equal(ownPicks.betzero(s, target).status, 'SKIP');
        assert.equal(ownPicks.betzeroSingle(s, target), 'SKIP');
        assert.equal(ownPicks.bet49(s, target).status, 'SKIP');
        assert.equal(ownPicks.colours(s, target).single, null);
        assert.equal(ownPicks.highLow(s, target), null);
    }
});

test('works end to end from the collector draws', () => {
    const draws = [[1, [1, 2, 3, 4, 5, 6], -40], [2, [10, 11, 12, 13, 14, 15], 10], [3, [10, 20, 21, 22, 23, 24], 60],
        [4, [10, 31, 32, 33, 34, 35], 110]]
        .map(([id, balls, sec]) => ({ id: String(id), dr: balls.join(','), timestamp: new Date(MIDNIGHT + sec * 1000).toISOString() }));
    const s = fromDraws(draws, 5);
    assert.deepEqual(ownPicks.bet49(s, 5).numbers, [10]);               // came out in all three draws today
    assert.deepEqual(ownPicks.betzero(s, 5).numbers, [1, 2, 3, 4]);      // never seen today; lowest first
    assert.equal(ownPicks.betzeroSingle(s, 5), 1);
});

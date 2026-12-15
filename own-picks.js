'use strict';
// Every live pick, made by the worker from our own statistics (own-draw-statistics.js): the last
// 100 draws since Nigeria midnight. One idea runs through all of them: numbers that come out
// often are expected to come out, numbers that rarely come out are expected to stay away, and
// for colours the colour that has won least is expected to win.
//
// Tested on about 1,900 past draws (first 60% to choose, last 40% to check): no rule, these or
// the ones they replace, did better than luck on both parts. Balls49 draws are random; these
// rules are a consistent way to pick, not an edge.
//
// - BetZero (4 numbers, wins if none come out): the 4 numbers that came out least in the window.
// - BetZero Single (1 number, wins if it does not come out): the number that came out least.
// - Bet49 (1 number, wins if it comes out): the number that came out most.
//   Ties: fewest/most appearances, then the longest/shortest time since last seen, then lowest.
// - Rainbow, Winning Color: the colour with the fewest wins in our colour totals.
// - Total Color 3-way: the two colours with the fewest wins, plus "no winning colour".
// - High / Low: the side (HIGH or LOW) that came up more often in the window.
// A tie the rule cannot break, or unavailable statistics, gives no prediction (SKIP).

const BETZERO_STRATEGY = 'OWN_COLDEST_FOUR_V1';
const COLOURS = ['red', 'blue', 'green'];
const NUMBERS = Array.from({ length: 49 }, (_, i) => i + 1);

function usable(ownStats, targetDrawId) {
    const target = Number(targetDrawId);
    if (!Number.isSafeInteger(target) || target <= 1) return 'INVALID_TARGET_DRAW';
    if (!ownStats?.available) return `OWN_STATISTICS_UNAVAILABLE${ownStats?.reason ? `: ${ownStats.reason}` : ''}`;
    if (ownStats.sourceDrawId !== target - 1 || ownStats.numberCounts?.length !== 49 || ownStats.numberGaps?.length !== 49)
        return 'OWN_STATISTICS_NOT_FOR_THIS_DRAW';
    return null;
}

// Fewest appearances first; then longest since last seen; then lowest number.
const coldest = s => [...NUMBERS].sort((a, b) => s.numberCounts[a - 1] - s.numberCounts[b - 1]
    || s.numberGaps[b - 1] - s.numberGaps[a - 1] || a - b);
// Most appearances first; then most recently seen; then lowest number.
const hottest = s => [...NUMBERS].sort((a, b) => s.numberCounts[b - 1] - s.numberCounts[a - 1]
    || s.numberGaps[a - 1] - s.numberGaps[b - 1] || a - b);

function betzero(ownStats, targetDrawId) {
    const reason = usable(ownStats, targetDrawId);
    if (reason) return { status: 'SKIP', numbers: [], strategy: BETZERO_STRATEGY, reason };
    const numbers = coldest(ownStats).slice(0, 4);
    return { status: 'ACTIVE', numbers, strategy: BETZERO_STRATEGY, reason: '', sourceDrawId: Number(targetDrawId) - 1,
        conditions: { rule: 'FEWEST_APPEARANCES_LAST_100', appearances: numbers.map(n => ownStats.numberCounts[n - 1]),
            windowSize: ownStats.colourTotals?.windowSize ?? null } };
}

// Returns the number, or 'SKIP'.
function betzeroSingle(ownStats, targetDrawId) {
    return usable(ownStats, targetDrawId) ? 'SKIP' : coldest(ownStats)[0];
}

function bet49(ownStats, targetDrawId) {
    const reason = usable(ownStats, targetDrawId);
    if (reason) return { status: 'SKIP', numbers: [], strategy: 'OWN_HOTTEST_ONE_V1', reason };
    const number = hottest(ownStats)[0];
    return { status: 'ACTIVE', numbers: [number], strategy: 'OWN_HOTTEST_ONE_V1', reason: '',
        conditions: { rule: 'MOST_APPEARANCES_LAST_100', appearances: ownStats.numberCounts[number - 1] } };
}

// Colours ordered by fewest wins in our colour totals.
function colours(ownStats, targetDrawId) {
    const reason = usable(ownStats, targetDrawId);
    if (reason) return { reason, totals: null, single: null, pair: null };
    const totals = ownStats.colourTotals;
    const order = [...COLOURS].sort((a, b) => totals[a] - totals[b]);
    return { reason: null, totals: { red: totals.red, blue: totals.blue, green: totals.green },
        // The colour with fewest wins, if no other colour has as few.
        single: totals[order[0]] !== totals[order[1]] ? order[0] : null,
        // The two with fewest wins, if the third has more than both.
        pair: totals[order[1]] !== totals[order[2]] ? [order[0], order[1]] : null };
}

// Returns 'HIGH', 'LOW' or null.
function highLow(ownStats, targetDrawId) {
    if (usable(ownStats, targetDrawId) || !ownStats.highLowCounts) return null;
    const { h, l } = ownStats.highLowCounts;
    return h === l ? null : h > l ? 'HIGH' : 'LOW';
}

module.exports = { BETZERO_STRATEGY, betzero, betzeroSingle, bet49, colours, highLow, coldest, hottest, usable };

'use strict';
// Live picks made by the worker from our own data. They replace the BetZero Lab, which used to
// make these picks and hand them to the worker; the rules are unchanged:
// - BetZero (Streak 1): numbers whose streak is exactly 1 in our own number statistics
//   (own-draw-statistics.js); the four lowest. Fewer than four means no prediction.
// - BetZero Single (Smallest +10): the smallest number of the previous draw plus 10; no
//   prediction when that is over 49.

const BETZERO_STRATEGY = 'OWN_STREAK_ONE_EXACT_FOUR_V1';

function betzero(ownStats, targetDrawId) {
    const skip = reason => ({ status: 'SKIP', numbers: [], strategy: BETZERO_STRATEGY, reason });
    const target = Number(targetDrawId);
    if (!Number.isSafeInteger(target) || target <= 1) return skip('INVALID_TARGET_DRAW');
    if (!ownStats?.available) return skip(`OWN_STATISTICS_UNAVAILABLE${ownStats?.reason ? `: ${ownStats.reason}` : ''}`);
    if (ownStats.sourceDrawId !== target - 1 || !Array.isArray(ownStats.numberStreaks) || ownStats.numberStreaks.length !== 49)
        return skip('OWN_STATISTICS_NOT_FOR_THIS_DRAW');
    const qualified = ownStats.numberStreaks.flatMap((value, i) => value === 1 ? [i + 1] : []);
    if (qualified.length < 4) return { ...skip('FEWER_THAN_FOUR_NUMBERS_WITH_STREAK_ONE'), conditions: { qualified } };
    return { status: 'ACTIVE', numbers: qualified.slice(0, 4), strategy: BETZERO_STRATEGY, reason: '',
        sourceDrawId: target - 1, conditions: { qualified, statisticsSource: ownStats.source,
            windowFirstDrawId: ownStats.colourTotals?.windowFirstDrawId ?? null, windowSize: ownStats.colourTotals?.windowSize ?? null } };
}

// draws: collector draws ({ id, dr } or { id, balls }). Returns the number, or 'SKIP'.
function betzeroSingle(draws, targetDrawId) {
    const source = Number(targetDrawId) - 1;
    for (const draw of Array.isArray(draws) ? draws : []) {
        if (Number(draw?.id) !== source) continue;
        const balls = typeof draw.dr === 'string' ? draw.dr.split(',').map(Number) : draw.balls;
        if (!Array.isArray(balls) || balls.length !== 6 || new Set(balls).size !== 6
            || balls.some(n => !Number.isInteger(n) || n < 1 || n > 49)) return 'SKIP';
        const pick = Math.min(...balls) + 10;
        return pick <= 49 ? pick : 'SKIP';
    }
    return 'SKIP';
}

module.exports = { BETZERO_STRATEGY, betzero, betzeroSingle };

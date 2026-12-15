'use strict';

// Our own Balls49 number statistics, calculated from Bet9ja's draws instead of being requested
// from Bet9ja. own-draw-statistics.js uses these rules on the collector's draws.
//
// The rule copies Bet9ja's "strk" (btc 11090, period 100) exactly. It was matched against
// 60,144 saved Bet9ja snapshots (draws 5898968-5960132) with no unexplained difference:
//   strk(n) = the longest run of consecutive draws in which n was drawn, counted over the last
//             100 draws up to and including the source draw, but only draws whose result arrived
//             at or after the start of the current Nigeria day (00:00 WAT = 23:00 UTC).
// After midnight the window therefore starts empty and grows back to 100 draws.
const WINDOW = 100;
const NIGERIA_OFFSET_MS = 60 * 60 * 1000; // WAT is UTC+1 all year.
const DAY_MS = 24 * 60 * 60 * 1000;
const SOURCE = 'OWN_DRAWS';
const RULE = 'LONGEST_CONSECUTIVE_HIT_RUN_LAST_100_SINCE_NIGERIA_MIDNIGHT';

// Start (in UTC milliseconds) of the Nigeria day containing time t.
function nigeriaDayStart(t) {
    return Math.floor((t + NIGERIA_OFFSET_MS) / DAY_MS) * DAY_MS - NIGERIA_OFFSET_MS;
}

// draws: ascending, consecutive draws making up the window (each { balls }). Returns 49 values.
function longestRuns(draws) {
    const values = Array(49).fill(0), run = Array(49).fill(0);
    for (const draw of draws) {
        const drawn = new Set(draw.balls);
        for (let n = 1; n <= 49; n++) {
            run[n - 1] = drawn.has(n) ? run[n - 1] + 1 : 0;
            if (run[n - 1] > values[n - 1]) values[n - 1] = run[n - 1];
        }
    }
    return values;
}

// rows: Map(drawId -> { balls, time }) holding at least draws sourceId-99 .. sourceId.
// Returns { values, windowFirstDrawId, windowSize, dayStart } or { reason } when it cannot be
// calculated exactly (a missing or disputed draw, or no result time).
function compute(rows, sourceId) {
    const source = rows.get(sourceId);
    if (!source) return { reason: 'SOURCE_DRAW_MISSING' };
    if (!Number.isFinite(source.time)) return { reason: 'SOURCE_RESULT_TIME_MISSING' };
    const dayStart = nigeriaDayStart(source.time);
    // The window begins after the last draw that arrived before midnight. Searching from the
    // newest draw down means one late-recorded older draw cannot widen the window.
    let first = sourceId - WINDOW + 1;
    for (let id = sourceId; id >= sourceId - WINDOW + 1; id--) {
        const row = rows.get(id);
        if (!row) return { reason: 'MISSING_DRAWS_IN_WINDOW', missingDrawId: id };
        if (Number.isFinite(row.time) && row.time < dayStart) { first = id + 1; break; }
    }
    const window = [];
    for (let id = first; id <= sourceId; id++) window.push(rows.get(id));
    return { values: longestRuns(window), windowFirstDrawId: first, windowSize: window.length, dayStart };
}

module.exports = { compute, longestRuns, nigeriaDayStart, WINDOW, SOURCE, RULE };

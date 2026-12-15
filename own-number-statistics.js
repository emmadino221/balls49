'use strict';
const crypto = require('node:crypto');

// Our own Balls49 number statistics, calculated from the Lab's draw archive instead of being
// requested from Bet9ja.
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

function createOwnStatistics(db) {
    // Earliest time each result was known to the prediction worker (its settledAt), which is
    // what decides the Nigeria-midnight boundary. Draws without one fall back to the time the
    // Lab archived them.
    db.exec(`CREATE TABLE IF NOT EXISTS betzero_lab_draw_times (
        draw_id INTEGER PRIMARY KEY, result_at INTEGER NOT NULL)`);
    const noteTime = db.prepare(`INSERT INTO betzero_lab_draw_times(draw_id, result_at) VALUES (?, ?)
        ON CONFLICT(draw_id) DO UPDATE SET result_at = MIN(result_at, excluded.result_at)`);
    const windowRows = db.prepare(`SELECT d.draw_id AS id, d.balls_json AS balls, d.conflicted,
            COALESCE(t.result_at, d.observed_at) AS time
        FROM betzero_lab_minmax_draws d LEFT JOIN betzero_lab_draw_times t USING(draw_id)
        WHERE d.draw_id BETWEEN ? AND ?`);

    function noteResultTime(drawId, resultAt) {
        if (Number.isSafeInteger(drawId) && drawId > 0 && Number.isSafeInteger(resultAt) && resultAt > 0) noteTime.run(drawId, resultAt);
    }

    // Same shape as a stored Bet9ja sample, so the existing pick rules can use it unchanged.
    function readDetailed(sourceDrawId) {
        const id = Number(sourceDrawId);
        if (!Number.isSafeInteger(id) || id < 1) return { sample: null, reason: 'INVALID_SOURCE_DRAW' };
        const rows = new Map();
        for (const row of windowRows.all(id - WINDOW + 1, id)) {
            if (row.conflicted) continue; // A disputed result is treated as missing.
            let balls;
            try { balls = JSON.parse(row.balls); } catch { continue; }
            rows.set(row.id, { balls, time: Number(row.time) });
        }
        const result = compute(rows, id);
        if (!result.values) return { sample: null, reason: result.reason, missingDrawId: result.missingDrawId ?? null };
        const time = rows.get(id).time;
        return { reason: null, sample: {
            source: SOURCE, rule: RULE, sourceDrawId: id, targetDrawId: id + 1, values: result.values,
            windowFirstDrawId: result.windowFirstDrawId, windowSize: result.windowSize, dayStart: result.dayStart,
            // Available as soon as the source result is known; the target result is never used.
            requestedAt: time, receivedAt: time, recordedAt: time, conflicted: false,
            signature: crypto.createHash('sha256').update(JSON.stringify(result.values)).digest('hex')
        } };
    }
    const read = sourceDrawId => readDetailed(sourceDrawId).sample;

    // pick: the strategy rule from betzero-statistics-transition.js. `before` excludes a source
    // result that was not yet known when the prediction was made.
    function predict(pick, strategy, target, seed, before = Infinity) {
        const { sample, reason, missingDrawId } = readDetailed(Number(target) - 1);
        const market = strategy.id.endsWith('_bet49') ? 'BET49' : 'BETZERO';
        if (!sample) return { status: 'SKIP', selections: [], conditions: { reason: 'OWN_STATISTICS_UNAVAILABLE', detail: reason, missingDrawId, market } };
        if (sample.receivedAt >= before) return { status: 'SKIP', selections: [], conditions: { reason: 'STATISTICS_NOT_AVAILABLE_BEFORE_TARGET', market } };
        return pick(strategy, null, sample, Number(target), seed);
    }

    // Compares a Bet9ja sample (normalized 49 values) with ours for the same source draw.
    function compare(providerSample) {
        if (!providerSample?.values) return null;
        const ours = read(providerSample.sourceDrawId);
        if (!ours) return { sourceDrawId: providerSample.sourceDrawId, outcome: 'OURS_UNAVAILABLE', differences: null };
        const differences = ours.values.reduce((count, value, i) => count + (value === providerSample.values[i] ? 0 : 1), 0);
        return { sourceDrawId: providerSample.sourceDrawId, outcome: differences ? 'DIFFERENT' : 'MATCH', differences };
    }

    return { read, readDetailed, predict, compare, noteResultTime };
}

module.exports = { createOwnStatistics, compute, longestRuns, nigeriaDayStart, WINDOW, SOURCE, RULE };

'use strict';
// Our own replacement for the Bet9ja colour (btc 11120, period 100) and High/Low (btc 11050, 24HRS)
// statistics, calculated from the collector's draws. Rules matched against saved Bet9ja values
// (docs/47-own-number-statistics.md):
// - Colour totals: winning colour of each of the last 100 draws up to the source draw, counting
//   only draws since the start of the Nigeria day. Ball 49 has no colour; a tie counts as black.
// - Number streaks: each number's longest run of consecutive draws in the same window (Bet9ja's
//   number statistics, btc 11090).
// - High/Low streaks: longest run of HIGH (sum > 151) and LOW (sum <= 148) draws since the start of
//   the Nigeria day, up to the source draw. A MID draw ends both runs.
const { nigeriaDayStart, longestRuns } = require('./own-number-statistics');

const SOURCE = 'OWN_DRAWS';
const COLOUR_WINDOW = 100;
// The first draw of a day finishes within one draw cycle (about 50 seconds) of midnight.
const FIRST_DRAW_GRACE_MS = 3 * 60 * 1000;

function colourOf(n) {
    if (n === 49) return null;
    return n % 3 === 1 ? 'red' : n % 3 === 2 ? 'blue' : 'green';
}

function winningColour(balls) {
    const counts = { red: 0, blue: 0, green: 0 };
    for (const n of balls) { const c = colourOf(n); if (c) counts[c]++; }
    const most = Math.max(...Object.values(counts));
    const leaders = Object.keys(counts).filter(c => counts[c] === most);
    return leaders.length === 1 ? leaders[0] : 'black';
}

function highLowSide(balls) {
    const sum = balls.reduce((a, n) => a + n, 0);
    return sum > 151 ? 'h' : sum <= 148 ? 'l' : 'm';
}

function parse(draw) {
    const id = Number(draw?.id);
    const balls = typeof draw?.dr === 'string' ? draw.dr.split(',').map(Number) : draw?.balls;
    if (!Number.isSafeInteger(id) || id <= 0 || !Array.isArray(balls) || balls.length !== 6
        || new Set(balls).size !== 6 || balls.some(n => !Number.isInteger(n) || n < 1 || n > 49)) return null;
    return { id, balls: [...balls], time: Date.parse(draw.timestamp ?? draw.resultAt ?? '') };
}

function unavailable(sourceDrawId, reason, detail = null) {
    return { source: SOURCE, sourceDrawId, available: false, reason, detail, colourTotals: null, highLow: null };
}

// draws: collector draws ({ id, dr, timestamp }) in any order. Uses only draws up to targetDrawId - 1.
function fromDraws(draws, targetDrawId) {
    const sourceDrawId = Number(targetDrawId) - 1;
    if (!Number.isSafeInteger(sourceDrawId) || sourceDrawId <= 0) return unavailable(null, 'INVALID_TARGET');
    const byId = new Map();
    for (const raw of Array.isArray(draws) ? draws : []) {
        const draw = parse(raw);
        if (!draw || draw.id > sourceDrawId) continue;
        const known = byId.get(draw.id);
        if (known && known.balls.some(n => !draw.balls.includes(n))) return unavailable(sourceDrawId, 'CONFLICTING_DRAW', draw.id);
        if (!known) byId.set(draw.id, draw);
    }
    const source = byId.get(sourceDrawId);
    if (!source) return unavailable(sourceDrawId, 'SOURCE_DRAW_MISSING');
    if (!Number.isFinite(source.time)) return unavailable(sourceDrawId, 'SOURCE_RESULT_TIME_MISSING');
    const dayStart = nigeriaDayStart(source.time);
    const day = [];
    let id = sourceDrawId, reachedYesterday = false;
    for (; byId.has(id); id--) {
        const draw = byId.get(id);
        if (!Number.isFinite(draw.time)) return unavailable(sourceDrawId, 'RESULT_TIME_MISSING', id);
        if (draw.time < dayStart) { reachedYesterday = true; break; }
        day.push(draw);
    }
    // A draw from today below the gap means a draw is missing inside today's history.
    for (const draw of byId.values()) {
        if (draw.id < id && Number.isFinite(draw.time) && draw.time >= dayStart) {
            return unavailable(sourceDrawId, 'MISSING_DRAWS', id);
        }
    }
    day.reverse();
    // Without yesterday's last draw, today's history must start with the first draw after midnight
    // (the collector keeps today's draws only). Otherwise earlier draws of today are missing.
    if (!reachedYesterday && day[0].time - dayStart > FIRST_DRAW_GRACE_MS) {
        return unavailable(sourceDrawId, 'DAY_START_MISSING', day[0].id);
    }
    const colourTotals = { red: 0, blue: 0, green: 0, black: 0, windowSize: 0, windowFirstDrawId: null };
    const window = day.slice(-COLOUR_WINDOW);
    for (const draw of window) colourTotals[winningColour(draw.balls)]++;
    colourTotals.windowSize = window.length;
    // Bet9ja's number "strk" over the same window: each number's longest run of draws in a row.
    const numberStreaks = longestRuns(window);
    // How often each number came out in the window, and how many draws since it was last seen
    // (counted within today's draws; a number not seen today has the whole day as its gap).
    const numberCounts = Array(49).fill(0), numberGaps = Array(49).fill(day.length);
    for (const draw of window) for (const n of draw.balls) numberCounts[n - 1]++;
    day.forEach((draw, index) => { for (const n of draw.balls) numberGaps[n - 1] = day.length - 1 - index; });
    // HIGH / LOW / MID draws in the window.
    const highLowCounts = { h: 0, l: 0, m: 0 };
    for (const draw of window) highLowCounts[highLowSide(draw.balls)]++;
    colourTotals.windowFirstDrawId = window[0].id;
    const highLow = { h: 0, l: 0, drawsCounted: day.length, firstDrawId: day[0].id };
    let side = null, run = 0;
    for (const draw of day) {
        const next = highLowSide(draw.balls);
        run = next === side ? run + 1 : 1;
        side = next;
        if (side !== 'm') highLow[side] = Math.max(highLow[side], run);
    }
    return { source: SOURCE, sourceDrawId, available: true, reason: null, detail: null,
        dayStart: new Date(dayStart).toISOString(), colourTotals, highLow, numberStreaks,
        numberCounts, numberGaps, highLowCounts };
}

module.exports = { SOURCE, COLOUR_WINDOW, fromDraws, winningColour, highLowSide };

'use strict';
// "Stay on 1": how long a number waits, after coming out on its own, before it comes out in two
// draws in a row. Used by BetZero's Fast and Slow rules (adaptive-rules.js), as the owner asked:
// - A number is "on 1" when it comes out in a draw it was not in the draw before.
// - Its stay is the number of draws from there to the draw where it comes out a second draw in a
//   row (coming out again on its own in between does not end the stay).
// - Each number's average stay over the last 2,000 draws; Fast picks the 4 shortest averages,
//   Slow the 4 longest.
// The collector and the prediction history both restart at Nigeria midnight, so the worker keeps
// its own archive of the last 2,000 draws (draw_archive.json). A missing draw breaks "in a row",
// so open stays are dropped at a gap. Balls49 draws are random; this is a way to pick, not an edge.

const WINDOW = 2000;        // draws kept and looked back on
const MIN_DRAWS = 500;      // draws needed in the window before the rules pick
const MIN_STAYS = 3;        // finished stays a number needs to be ranked
const NUMBERS = Array.from({ length: 49 }, (_, i) => i + 1);

function ballsOf(draw) {
    const balls = typeof draw?.dr === 'string' ? draw.dr.split(',').map(Number) : draw?.balls;
    return Array.isArray(balls) && balls.length === 6 && new Set(balls).size === 6
        && balls.every(n => Number.isInteger(n) && n >= 1 && n <= 49) ? balls.map(Number) : null;
}

// The archive is [[drawId, [6 balls]], ...] in draw order. Adds draws ({ id, dr } or { id, balls },
// or [id, balls]) and keeps the newest WINDOW. A draw already kept is not changed.
function merge(archive, draws) {
    const byId = new Map();
    for (const item of [...(Array.isArray(archive) ? archive : []), ...(Array.isArray(draws) ? draws : [])]) {
        const id = Number(Array.isArray(item) ? item[0] : item?.id);
        const balls = Array.isArray(item) ? ballsOf({ balls: item[1] }) : ballsOf(item);
        if (Number.isSafeInteger(id) && id > 0 && balls && !byId.has(id)) byId.set(id, balls);
    }
    return [...byId].sort((a, b) => a[0] - b[0]).slice(-WINDOW);
}

// Statistics for the draw targetDrawId, from the archive draws before it (at most WINDOW draws back).
// { available, reason, draws, avg: [49], stays: [49], open: [49] } — avg is null for a number with
// fewer than MIN_STAYS finished stays; open is the current stay of a number on 1, else null.
function stays(archive, targetDrawId) {
    const target = Number(targetDrawId);
    const rows = (Array.isArray(archive) ? archive : []).filter(([id]) => id < target && id >= target - WINDOW);
    const total = Array(49).fill(0), count = Array(49).fill(0), start = Array(49).fill(null);
    // ended: the number's stay has just ended (it came out two draws in a row) and it has not come out
    // on its own since. Slow leaves these out until a new stay starts.
    const ended = Array(49).fill(false);
    let prev = null;
    for (const [id, balls] of rows) {
        const inRow = prev && prev[0] === id - 1;
        if (!inRow) { start.fill(null); ended.fill(false); }   // a gap: "in a row" is unknown
        for (const n of balls) {
            const i = n - 1;
            if (inRow && prev[1].includes(n)) {
                if (start[i] !== null) { total[i] += id - start[i]; count[i]++; start[i] = null; ended[i] = true; }
            } else if (start[i] === null) { start[i] = id; ended[i] = false; }
        }
        prev = [id, balls];
    }
    const last = rows.length ? rows[rows.length - 1][0] : null;
    const avg = total.map((t, i) => count[i] >= MIN_STAYS ? t / count[i] : null);
    const ranked = avg.filter(a => a !== null).length;
    const reason = last !== target - 1 ? 'LAST_DRAW_MISSING' : rows.length < MIN_DRAWS ? 'TOO_FEW_DRAWS'
        : ranked < 4 ? 'TOO_FEW_STAYS' : null;
    return { available: !reason, reason, draws: rows.length, avg, stays: count, ended,
        open: start.map(s => s === null || last === null ? null : last - s + 1) };
}

// Numbers by average stay: Fast shortest first, Slow longest first. More finished stays, then the
// lower number, break ties. Unranked numbers are left out. Slow also leaves out a number whose stay
// has just ended (it came out two draws in a row), until it comes out on its own again.
function order(s, fastest) {
    if (!s?.available) return [];
    return NUMBERS.filter(n => s.avg[n - 1] !== null && (fastest || !s.ended?.[n - 1])).sort((a, b) =>
        (fastest ? s.avg[a - 1] - s.avg[b - 1] : s.avg[b - 1] - s.avg[a - 1]) || s.stays[b - 1] - s.stays[a - 1] || a - b);
}


// Follow-up for the owner: Fast and Slow's picks for every draw, whether or not BetZero uses them,
// settled against the drawn balls. The tracker is { picks: [[drawId, fast|null, slow|null, result|null]] },
// result 'WW', 'WL', ... (Fast then Slow; '-' when that rule had no pick). The last 2,000 draws are kept.
const RULE_KEYS = ['fast', 'slow'];
function cleanTracker(value) {
    const ok = p => p === null || (Array.isArray(p) && p.length === 4 && p.every(n => Number.isInteger(n) && n >= 1 && n <= 49));
    const rows = Array.isArray(value?.picks) ? value.picks.filter(r => Array.isArray(r) && Number.isSafeInteger(r[0]) && r[0] > 0
        && ok(r[1]) && ok(r[2]) && (r[3] === null || (typeof r[3] === 'string' && /^[WL-]{2}$/.test(r[3])))) : [];
    return { picks: rows.map(r => [r[0], r[1], r[2], r[3]]).sort((a, b) => a[0] - b[0]).slice(-WINDOW) };
}
// Adds this draw's picks (a draw already tracked is kept) and settles every tracked draw the archive has.
function track(tracker, drawId, s, archive) {
    const t = cleanTracker(tracker), id = Number(drawId);
    const pick = list => list.length >= 4 ? list.slice(0, 4) : null;
    if (Number.isSafeInteger(id) && id > 0 && !t.picks.some(r => r[0] === id))
        t.picks.push([id, pick(order(s, true)), pick(order(s, false)), null]);
    const balls = new Map(Array.isArray(archive) ? archive : []);
    for (const r of t.picks) if (r[3] === null && balls.has(r[0])) {
        const b = balls.get(r[0]);
        r[3] = [r[1], r[2]].map(p => !p ? '-' : p.some(n => b.includes(n)) ? 'L' : 'W').join('');
    }
    t.picks.sort((a, b) => a[0] - b[0]);
    t.picks = t.picks.slice(-WINDOW);
    return t;
}
// Each rule's record over the tracked draws: bets, losses, losing and winning runs now and their
// longest, and the latest draws with their picks.
function trackSummary(tracker, latest = 20) {
    const t = cleanTracker(tracker), out = {};
    RULE_KEYS.forEach((key, k) => {
        let bets = 0, losses = 0, run = 0, longest = 0, winRun = 0, longestWin = 0;
        for (const r of t.picks) {
            const x = r[3]?.[k];
            if (x !== 'W' && x !== 'L') continue;
            bets++;
            if (x === 'L') { losses++; run++; longest = Math.max(longest, run); winRun = 0; }
            else { run = 0; winRun++; longestWin = Math.max(longestWin, winRun); }
        }
        out[key] = { bets, losses, run, longest, winRun, longestWin };
    });
    const settled = t.picks.filter(r => r[3] !== null);
    return { ...out, since: settled[0]?.[0] ?? null,
        recent: t.picks.slice(-latest).reverse().map(([drawId, fast, slow, result]) => ({ drawId, fast, slow, result })) };
}

// The 4 numbers a rule picked for a draw, from the tracker; null when it had none.
function trackedPick(tracker, drawId, rule) {
    const row = cleanTracker(tracker).picks.find(r => r[0] === Number(drawId));
    return row ? (rule === 'FAST_STAY' ? row[1] : rule === 'SLOW_STAY' ? row[2] : null) : null;
}
module.exports = { trackedPick, track, trackSummary, cleanTracker, WINDOW, MIN_DRAWS, MIN_STAYS, merge, stays, fastest: s => order(s, true), slowest: s => order(s, false) };

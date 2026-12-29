'use strict';
// How many balls of each colour came out in a draw, counted over the last 100 draws and over today, for the
// Rainbow analysis tab. Today starts over at Nigeria midnight with the public history; the last 100 draws do
// not, so the reset keeps the latest ones aside.
const COLORS = ['red', 'blue', 'green'];
const LAST = 100;

const colorOf = n => n === 49 ? 'yellow' : COLORS[(n - 1) % 3];
const valid = b => Array.isArray(b) && b.length === 6 && new Set(b).size === 6 && b.every(n => Number.isInteger(n) && n >= 1 && n <= 49);

// [drawId, balls] of every finished draw in the given lists, newest first, each draw once.
function finished(...lists) {
    const rows = new Map();
    for (const item of lists.flat()) {
        const [id, balls] = Array.isArray(item) ? item : [item?.drawId, item?.result?.balls];
        const drawId = Number(id), numbers = Array.isArray(balls) ? balls.map(Number) : null;
        if (Number.isSafeInteger(drawId) && drawId > 0 && valid(numbers) && !rows.has(drawId)) rows.set(drawId, numbers);
    }
    return [...rows].sort((a, b) => b[0] - a[0]);
}

// { draws, red: [draws with 0 red balls, with 1, ... with 6], blue, green }
function tally(rows) {
    const out = { draws: rows.length, ...Object.fromEntries(COLORS.map(c => [c, Array(7).fill(0)])) };
    for (const [, balls] of rows) for (const c of COLORS) out[c][balls.filter(n => colorOf(n) === c).length]++;
    return out;
}

function read(today, kept) {
    const all = finished(today, kept);
    return { latest: all.length ? { drawId: String(all[0][0]), balls: all[0][1] } : null,
        last100: tally(all.slice(0, LAST)), today: tally(finished(today)) };
}
// What the midnight reset keeps, so the last 100 draws carry on into the new day.
const keep = (today, kept) => finished(today, kept).slice(0, LAST);

module.exports = { read, keep, tally, finished, COLORS };

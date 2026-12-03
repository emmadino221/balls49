'use strict';
// The chance that a published pick wins if Balls49 draws are random: six distinct balls from 1-49,
// every set equally likely. Comparing a game's real win rate with the average of these chances
// shows whether its picks do better than luck. All values are exact, not simulated.
const { getTotalColorOutcome, getTotalColorTargets } = require('./total-color');
const { bet49Numbers } = require('./bet49');
const betzeroSingle = require('./betzero-single');

function choose(n, k) {
    if (k < 0 || k > n) return 0;
    let value = 1;
    for (let i = 1; i <= k; i++) value = value * (n - k + i) / i;
    return value;
}
const ALL_DRAWS = choose(49, 6);
const noneDrawn = count => choose(43, count) / choose(49, count);   // none of `count` picked numbers appear

// Colour split of the 49 balls (as on the site: n % 3 → red/blue/green, 49 is yellow).
const COLOR_BALLS = { red: 16, blue: 16, green: 16, yellow: 1 };
// Every way to draw r red, b blue, g green and y yellow balls, with how many draws give it.
const COLOR_SPLITS = [];
for (let r = 0; r <= 6; r++) for (let b = 0; b <= 6 - r; b++) for (let y = 0; y <= Math.min(1, 6 - r - b); y++) {
    const g = 6 - r - b - y;
    COLOR_SPLITS.push({ counts: { red: r, blue: b, green: g, yellow: y },
        weight: choose(16, r) * choose(16, b) * choose(16, g) * choose(1, y) / ALL_DRAWS });
}
function totalColorOutcome({ red, blue, green }) {
    const max = Math.max(red, blue, green), winners = ['red', 'blue', 'green'].filter(c => ({ red, blue, green })[c] === max);
    return winners.length === 1 ? winners[0] : 'black';
}
const OUTCOME_CHANCE = { red: 0, blue: 0, green: 0, black: 0 };
for (const split of COLOR_SPLITS) OUTCOME_CHANCE[totalColorOutcome(split.counts)] += split.weight;
// Rainbow wins when at least two drawn balls have the picked colour.
const rainbowChance = color => COLOR_SPLITS.reduce((sum, s) => sum + (s.counts[color] >= 2 ? s.weight : 0), 0);

// Hi/Lo: the share of draws whose six-ball total is LOW (<=148), MID (149-151) or HIGH (>=152).
const RANGE_CHANCE = (() => {
    const max = 49 + 48 + 47 + 46 + 45 + 44;
    let ways = Array.from({ length: 7 }, () => new Float64Array(max + 1));
    ways[0][0] = 1;
    for (let ball = 1; ball <= 49; ball++) for (let k = Math.min(6, ball); k >= 1; k--)
        for (let s = max; s >= ball; s--) ways[k][s] += ways[k - 1][s - ball];
    const share = { LOW: 0, MID: 0, HIGH: 0 };
    ways[6].forEach((count, total) => { share[total <= 148 ? 'LOW' : total <= 151 ? 'MID' : 'HIGH'] += count / ALL_DRAWS; });
    return share;
})();

// record.predicted as saved in the prediction history. Returns { market: chance } for each active pick.
function luckChances(record) {
    const p = record?.predicted || {}, out = {};
    const bz = Array.isArray(p.betzero) ? p.betzero.filter(n => Number.isInteger(n) && n >= 1 && n <= 49) : [];
    if (bz.length && new Set(bz).size === bz.length && bz.length <= 6) out.betzero = noneDrawn(bz.length);
    if (betzeroSingle.recordPick(record) !== 'SKIP') out.betzeroSingle = noneDrawn(1);
    const b49 = bet49Numbers(p.bet49);
    if (b49.length) out.bet49 = 1 - noneDrawn(b49.length);
    const color = String(p.rainbow || '').toLowerCase();
    if (COLOR_BALLS[color]) out.rainbow = rainbowChance(color);
    const targets = getTotalColorTargets(p.totalColor);
    if (targets.length) out.totalColor = targets.reduce((sum, t) => sum + OUTCOME_CHANCE[t], 0);
    const single = p.totalColor1;
    if (single?.status === 'ACTIVE' && single.top1?.length === 1 && OUTCOME_CHANCE[single.top1[0]] !== undefined)
        out.totalColor1 = OUTCOME_CHANCE[single.top1[0]];
    const range = String(p.hilo || '').toUpperCase();
    if (RANGE_CHANCE[range] !== undefined) out.hilo = RANGE_CHANCE[range];
    return out;
}

module.exports = { luckChances, RANGE_CHANCE, OUTCOME_CHANCE, rainbowChance, noneDrawn, getTotalColorOutcome };

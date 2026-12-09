'use strict';
// AI Optimize: one PLAY / WAIT call per market per draw, made when the prediction is issued and
// saved with it, so its record can be checked against luck afterwards.
//
// It combines four signals the project already measures. Each adds +1, 0 or -1:
//   summary  - the Summary model's label for this draw (ENTER +1, HOLD -1)
//   form     - the market's last 50 settled results against luck (z >= 1 / <= -1)
//   hour     - this Nigeria hour's results over the last 30 days against luck (z >= 1.96 / <= -1.96)
//   run      - the current losing run has reached the market's average losing run (+1)
// PLAY needs a total of 1 or more (owner's choice, 4 Dec 2026); 0 or less is WAIT. No active pick is SKIP.
//
// Balls49 draws are random. Whether these signals help is an open question: the scoreboard
// below compares PLAY draws, WAIT draws and luck, and is shown to members.
const { luckChances } = require('./luck-baseline');

const MARKETS = ['betzero', 'bet49', 'betzeroSingle', 'rainbow', 'totalColor', 'totalColor1', 'hilo'];
const CALLS = ['PLAY', 'WAIT', 'SKIP'];
const FORM_DRAWS = 50, FORM_MIN = 20, FORM_Z = 1;
const HOUR_DAYS = 30, HOUR_MIN = 30, HOUR_Z = 1.96;
const RUN_HISTORY = 500, PLAY_SCORE = 1;
const DAY = 86400000;

const nigeriaHour = time => new Date(time + 3600000).getUTCHours();
const recordTime = record => Date.parse(record?.timestamp || '') || NaN;

// Settled WIN/LOSS results for one market, newest first: [{ win, chance, time }].
function settled(history, market) {
    const rows = [];
    for (const record of history || []) {
        const outcome = record?.result?.[market];
        if (outcome !== 'WIN' && outcome !== 'LOSS') continue;
        const chance = luckChances(record)[market];
        if (!(chance > 0 && chance < 1)) continue;
        rows.push({ win: outcome === 'WIN', chance, time: recordTime(record) });
    }
    return rows;
}

// How far the wins are above (+) or below (-) what luck gives, in standard deviations.
function zScore(rows) {
    let wins = 0, expected = 0, variance = 0;
    for (const r of rows) { wins += r.win ? 1 : 0; expected += r.chance; variance += r.chance * (1 - r.chance); }
    return { n: rows.length, wins, expected, z: variance > 0 ? (wins - expected) / Math.sqrt(variance) : 0 };
}

const pct = n => `${Math.round(n * 100)}%`;

function marketCall(market, record, rows, now) {
    const reasons = [];
    let score = 0;
    const label = record?.summaryModel?.[market];
    if (label === 'ENTER') { score += 1; reasons.push('Summary model says ENTER'); }
    else if (label === 'HOLD') { score -= 1; reasons.push('Summary model says HOLD'); }

    const form = zScore(rows.slice(0, FORM_DRAWS));
    if (form.n >= FORM_MIN) {
        const text = `won ${form.wins} of its last ${form.n}; luck gives about ${Math.round(form.expected)}`;
        if (form.z >= FORM_Z) { score += 1; reasons.push(`In form: ${text}`); }
        else if (form.z <= -FORM_Z) { score -= 1; reasons.push(`Out of form: ${text}`); }
    }

    const hour = nigeriaHour(now);
    const hourRows = rows.filter(r => r.time >= now - HOUR_DAYS * DAY && nigeriaHour(r.time) === hour);
    const h = zScore(hourRows);
    if (h.n >= HOUR_MIN) {
        const text = `${String(hour).padStart(2, '0')}:00 hour won ${pct(h.wins / h.n)} over 30 days; luck gives ${pct(h.expected / h.n)}`;
        if (h.z >= HOUR_Z) { score += 1; reasons.push(`Strong hour: ${text}`); }
        else if (h.z <= -HOUR_Z) { score -= 1; reasons.push(`Weak hour: ${text}`); }
    }

    const recent = rows.slice(0, RUN_HISTORY);
    let current = 0;
    while (current < recent.length && !recent[current].win) current++;
    const runs = [];
    for (let i = 0, run = 0; i <= recent.length; i++) {
        if (i < recent.length && !recent[i].win) run++;
        else { if (run > 0) runs.push(run); run = 0; }
    }
    if (runs.length >= 5) {
        const average = runs.reduce((a, b) => a + b, 0) / runs.length;
        if (current >= 2 && current >= Math.round(average)) {
            score += 1;
            reasons.push(`Lost ${current} in a row; its losing runs average ${average.toFixed(1)}`);
        }
    }
    return { call: score >= PLAY_SCORE ? 'PLAY' : 'WAIT', score, reasons };
}

// record: the new prediction (predicted, summaryModel). history: earlier records, newest first.
function optimize(record, history, now = Date.now()) {
    const chances = luckChances(record);
    const earlier = (history || []).filter(r => String(r?.drawId) !== String(record?.drawId));
    return Object.fromEntries(MARKETS.map(market => [market, chances[market] === undefined
        ? { call: 'SKIP', score: 0, reasons: [] }
        : marketCall(market, record, settled(earlier, market), now)]));
}

// Keep only well-formed calls (for data arriving from another process).
function clean(value) {
    if (!value || typeof value !== 'object') return null;
    const out = {};
    for (const market of MARKETS) {
        const c = value[market];
        if (!c || !CALLS.includes(c.call)) continue;
        out[market] = {
            call: c.call,
            score: Number.isInteger(c.score) && Math.abs(c.score) <= 4 ? c.score : 0,
            reasons: Array.isArray(c.reasons) ? c.reasons.slice(0, 4).map(r => String(r).slice(0, 140)) : []
        };
    }
    return Object.keys(out).length ? out : null;
}

// The public record: for each market, how PLAY and WAIT draws did against luck.
function scoreboard(history, now = Date.now(), days = 30) {
    const since = now - days * DAY;
    const board = Object.fromEntries(MARKETS.map(m => [m, { PLAY: [], WAIT: [] }]));
    for (const record of history || []) {
        if (!record?.optimizer || !(recordTime(record) >= since)) continue;
        const chances = luckChances(record);
        for (const market of MARKETS) {
            const call = record.optimizer[market]?.call, outcome = record.result?.[market];
            if ((call !== 'PLAY' && call !== 'WAIT') || (outcome !== 'WIN' && outcome !== 'LOSS') || !(chances[market] > 0)) continue;
            board[market][call].push({ win: outcome === 'WIN', chance: chances[market] });
        }
    }
    const sum = rows => { const s = zScore(rows); return { draws: s.n, wins: s.wins, winRate: s.n ? s.wins / s.n : null, luckRate: s.n ? s.expected / s.n : null, z: s.n ? Number(s.z.toFixed(2)) : null }; };
    const markets = {};
    for (const market of MARKETS) {
        const play = sum(board[market].PLAY), wait = sum(board[market].WAIT);
        const verdict = play.draws < 30 ? 'Not enough PLAY draws yet'
            : play.z >= 1.96 ? 'PLAY draws beat luck'
            : play.z <= -1.96 ? 'PLAY draws did worse than luck'
            : 'PLAY draws are about the same as luck';
        markets[market] = { play, wait, verdict };
    }
    return { days, markets };
}

// Automation gate: a member can let a market bet only on draws AI Optimize calls PLAY. Off by
// default for every market. Keys are the worker's automation keys.
const GATE_MARKETS = { u4: 'betzero', bet49: 'bet49', color: 'rainbow', sum: 'hilo', totalColor: 'totalColor', totalColor1: 'totalColor1' };
function normalizeGate(input) {
    return Object.fromEntries(Object.keys(GATE_MARKETS).map(key => [key, input?.[key] === true]));
}
// "Play after losses": per market, 0 = off. When the market's prediction has lost this many draws in a
// row, its draws are played even when AI Optimize says WAIT, until the prediction wins; after the win
// it waits again for a PLAY call or the same number of losses.
const MAX_LOSS_PLAY = 50;
function normalizeLossPlay(input) {
    return Object.fromEntries(Object.keys(GATE_MARKETS).map(key => {
        const n = Number(input?.[key]);
        return [key, Number.isSafeInteger(n) && n >= 0 ? Math.min(MAX_LOSS_PLAY, n) : 0];
    }));
}
// The prediction's current losing run for one market: settled LOSS results in a row before this draw,
// newest first, whether or not they were bet. A WIN ends it. SKIP draws and draws not settled yet are
// passed over.
function lossStreak(history, market, drawId) {
    let count = 0;
    for (const record of history || []) {
        if (!(Number(record?.drawId) < Number(drawId))) continue;
        const outcome = record?.result?.[market];
        if (outcome === 'WIN') break;
        if (outcome !== 'LOSS') continue;
        if (++count >= MAX_LOSS_PLAY) break;
    }
    return count;
}
// record: the issued prediction record for this draw (or undefined). No saved call means WAIT.
// history: the prediction log, newest first (needed only for "play after losses").
function gateAllows(config, key, record, history, drawId = record?.drawId) {
    if (config?.optimizerGate?.[key] !== true) return true;
    if (record?.optimizer?.[GATE_MARKETS[key]]?.call === 'PLAY') return true;
    const after = Number(config?.optimizerLossPlay?.[key]) || 0;
    return after > 0 && drawId != null && lossStreak(history, GATE_MARKETS[key], drawId) >= after;
}

module.exports = { MARKETS, GATE_MARKETS, optimize, clean, scoreboard, zScore, nigeriaHour, normalizeGate, gateAllows, normalizeLossPlay, lossStreak, MAX_LOSS_PLAY };

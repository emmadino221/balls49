'use strict';
// Facts the AI assistant reasons from: for each market, the numbers the History, Gap Analysis,
// Time Analysis and AI Optimize pages show, worked out from the prediction log on the server.
// Read-only and descriptive. Balls49 draws are random, so every figure is compared with luck
// (what random picks of the same kind would win) and comes with its sample size.
const { luckChances } = require('./luck-baseline');
const { MARKETS, zScore, scoreboard, nigeriaHour } = require('./prediction-optimizer');

const MARKET_NAMES = {
    betzero: 'BetZero', bet49: 'Bet49', betzeroSingle: 'BetZero Single', rainbow: 'Rainbow',
    totalColor: 'Total Color 3-way', totalColor1: 'Winning Color', hilo: 'High / Low'
};
const HISTORY_LIMIT = 5000;          // newest prediction records read
const RUN_LIMIT = 2000;              // newest settled results used for losing-run statistics
const RECENT = 50;                   // "recent form" window, as AI Optimize uses
const HOUR_DAYS = 30, HOUR_MIN = 30; // Time Analysis window and the smallest hour worth naming
const GAP_LEVELS = [2, 3, 4, 5, 6, 8, 10, 12, 15];
const DAY = 86400000;

const round = (value, places = 3) => value === null || !Number.isFinite(value) ? null : Number(value.toFixed(places));
const rate = (part, whole) => whole ? round(part / whole) : null;
const lagosMidnight = now => { const d = new Date(now + 3600000); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 3600000; };
const verdict = (z, n, limit) => n < 20 ? 'too few results to judge' : z >= limit ? 'above luck' : z <= -limit ? 'below luck' : 'about the same as luck';

function formOf(rows, limit = 1) {
    const s = zScore(rows.filter(r => r.chance !== null));
    return { results: rows.length, wins: rows.filter(r => r.win).length,
        winRate: rate(rows.filter(r => r.win).length, rows.length),
        luckRate: s.n ? round(s.expected / s.n) : null, z: round(s.z, 2), vsLuck: verdict(s.z, s.n, limit) };
}

// Losing runs, oldest first. A completed run is the number of losses before a win (0 = a win right
// after a win). As on the Gap Analysis page, missing draws break the history into separate blocks:
// a run is never counted across them, and the first run of each block is dropped because its start
// is unknown. segmentOf(drawId) names the block a draw is in.
function runStats(rowsNewestFirst, segmentOf = () => 0) {
    const rows = rowsNewestFirst.slice(0, RUN_LIMIT).reverse();
    const completed = [], reached = new Map();
    let run = 0, seenWin = false, longest = 0, segment = null;
    for (const row of rows) {
        const block = segmentOf(row.id);
        if (block !== segment) { segment = block; run = 0; seenWin = false; }
        if (row.win) {
            if (seenWin) completed.push(run);
            seenWin = true; run = 0;
        } else {
            run++; longest = Math.max(longest, run);
            if (seenWin) {
                if (!reached.has(run)) reached.set(run, []);
                reached.get(run).push({ id: row.id, block });
            }
        }
    }
    const latestBlock = rowsNewestFirst.length ? segmentOf(rowsNewestFirst[0].id) : null;
    let current = 0, currentWins = 0;
    for (const row of rowsNewestFirst) { if (row.win || segmentOf(row.id) !== latestBlock) break; current++; }
    for (const row of rowsNewestFirst) { if (!row.win || segmentOf(row.id) !== latestBlock) break; currentWins++; }
    const losingRuns = completed.filter(n => n > 0);
    const chances = rowsNewestFirst.slice(0, 200).map(r => r.chance).filter(c => c !== null);
    const p = chances.length ? chances.reduce((a, b) => a + b, 0) / chances.length : null;
    // After `current` losses in a row: how often did past runs that got this long end with a win
    // on the next result, or within the next two results?
    const longEnough = completed.filter(n => n >= current);
    const continuation = {
        afterLosses: current, pastRuns: longEnough.length,
        winNext: rate(longEnough.filter(n => n === current).length, longEnough.length),
        winWithinTwo: rate(longEnough.filter(n => n <= current + 1).length, longEnough.length),
        luckNext: round(p), luckWithinTwo: p === null ? null : round(1 - (1 - p) ** 2)
    };
    // Gap analysis ("levels" view): how many draws apart the runs reached each length, and how
    // many draws ago one last did.
    const latest = rowsNewestFirst[0]?.id ?? null;
    const gaps = [];
    for (const level of GAP_LEVELS) {
        const events = reached.get(level) || [];
        const spacing = events.slice(1).flatMap((e, i) => e.block === events[i].block ? [e.id - events[i].id] : []).slice(-50);
        if (spacing.length < 2) continue;
        const average = spacing.reduce((a, b) => a + b, 0) / spacing.length;
        const last = events[events.length - 1];
        // Unknown when the last one is before missing draws: the gap since then cannot be counted.
        const since = latest === null || last.block !== latestBlock ? null : latest - last.id;
        gaps.push({ level, times: events.length, averageGap: Math.round(average), drawsSince: since });
    }
    return { currentLosses: current, currentWins, longestLosses: longest,
        averageLosingRun: losingRuns.length ? round(losingRuns.reduce((a, b) => a + b, 0) / losingRuns.length, 1) : null,
        // 9 in 10 past losing runs ended by this length: the streak to be ready for.
        badLosingRun: losingRuns.length >= 10 ? [...losingRuns].sort((a, b) => a - b)[Math.ceil(losingRuns.length * 0.9) - 1] : null,
        completedRuns: completed.length, continuation, gaps };
}

// Time Analysis: the market's results by Nigeria hour over the last 30 days. Each hour is judged with
// the strict 3.09 limit the Time Analysis page uses (24 hours compared at once).
function hourStats(rows, now) {
    const since = now - HOUR_DAYS * DAY, bins = Array.from({ length: 24 }, () => []);
    for (const row of rows) if (row.time >= since && row.chance !== null) bins[nigeriaHour(row.time)].push(row);
    const hours = bins.map((list, hour) => {
        const s = zScore(list);
        return { hour, results: s.n, winRate: rate(s.wins, s.n), luckRate: s.n ? round(s.expected / s.n) : null, z: round(s.z, 2), vsLuck: verdict(s.z, s.n, 3.09) };
    });
    const judged = hours.filter(h => h.results >= HOUR_MIN).sort((a, b) => b.z - a.z);
    const label = h => h && { hour: h.hour, results: h.results, winRate: h.winRate, luckRate: h.luckRate, z: h.z, vsLuck: h.vsLuck };
    return { currentHour: label(hours[nigeriaHour(now)]), bestHour: label(judged[0]), worstHour: label(judged[judged.length - 1]) };
}

// Typical seconds between draws: the middle value of the newest gaps between consecutive draws.
function drawSeconds(history) {
    const gaps = [];
    for (let i = 1; i < Math.min(history.length, 60); i++) {
        const a = history[i - 1], b = history[i];
        if (Number(a?.drawId) - Number(b?.drawId) !== 1) continue;
        const seconds = (Date.parse(a.timestamp || '') - Date.parse(b.timestamp || '')) / 1000;
        if (seconds > 0 && seconds < 900) gaps.push(seconds);
    }
    if (!gaps.length) return null;
    gaps.sort((x, y) => x - y);
    return Math.round(gaps[gaps.length >> 1]);
}

// The assistant's own PLAY / WAIT call for a market, from the history figures above. Each signal adds
// +1 (better than luck) or -1 (worse than luck) when it has enough results behind it:
//   form     - the last 50 results (z of 1 or more either way, at least 20 results)
//   today    - today's results (z of 1 or more, at least 15 results)
//   hour     - this Nigeria hour over 30 days (z of 1.5 or more, at least 30 results)
//   run      - after this many losses in a row, how often the next result won, against luck
//              (5 points or more apart, at least 20 past runs)
// PLAY needs a total of 2, or 1 with no signal against it. Anything else is WAIT. It does not use
// AI Optimize or the Summary labels. Draws are random: this ranks markets by their record, it does
// not know the next result.
const pct = value => `${Math.round(value * 100)}%`;
// A market's usual losses in a row: its average losing run, rounded. Shown in the chat and used by
// "Pause at the usual losses" (tip-follow.js), so both always say the same number.
const usualLosses = m => m?.completedRuns && Number.isFinite(m.averageLosingRun) ? Math.max(1, Math.round(m.averageLosingRun)) : null;
function ownCall(m) {
    const reasons = [], against = [];
    let score = 0;
    const add = (points, text) => { score += points; (points > 0 ? reasons : against).push(text); };
    if (m.recent.results >= 20 && Math.abs(m.recent.z) >= 1) add(Math.sign(m.recent.z), `won ${pct(m.recent.winRate)} of the last ${m.recent.results} (luck ${pct(m.recent.luckRate)})`);
    if (m.today.results >= 15 && Math.abs(m.today.z) >= 1) add(Math.sign(m.today.z), `today ${m.today.wins} wins from ${m.today.results} (${pct(m.today.winRate)}, luck ${pct(m.today.luckRate)})`);
    const hour = m.time.currentHour;
    if (hour && hour.results >= 30 && Math.abs(hour.z) >= 1.5) add(Math.sign(hour.z), `this hour wins ${pct(hour.winRate)} over 30 days (luck ${pct(hour.luckRate)})`);
    const c = m.continuation;
    if (c.pastRuns >= 20 && c.winNext !== null && c.luckNext !== null && Math.abs(c.winNext - c.luckNext) >= 0.05) {
        add(c.winNext > c.luckNext ? 1 : -1, c.afterLosses
            ? `after ${c.afterLosses} ${c.afterLosses === 1 ? 'loss' : 'losses'} in a row, the next one won ${pct(c.winNext)} of the time (luck ${pct(c.luckNext)})`
            : `after a win, the next one won ${pct(c.winNext)} of the time (luck ${pct(c.luckNext)})`);
    }
    const call = score >= 2 || (score === 1 && !against.length) ? 'PLAY' : 'WAIT';
    if (!reasons.length && !against.length) against.push('no clear edge over luck in the numbers right now');
    return { call, score, reasons, against };
}

function marketInsights(historyNewestFirst, now = Date.now()) {
    const history = (historyNewestFirst || []).slice(0, HISTORY_LIMIT);
    const rows = Object.fromEntries(MARKETS.map(m => [m, []]));
    const seen = new Set();
    let latestDrawId = null;
    for (const record of history) {
        const id = Number(record?.drawId);
        if (!Number.isSafeInteger(id) || seen.has(id) || !record.result || typeof record.result !== 'object') continue;
        seen.add(id);
        latestDrawId = latestDrawId === null ? id : Math.max(latestDrawId, id);
        let chances = null;
        for (const market of MARKETS) {
            const outcome = record.result[market];
            if (outcome !== 'WIN' && outcome !== 'LOSS') continue;
            chances = chances || luckChances(record);
            const chance = chances[market];
            rows[market].push({ id, win: outcome === 'WIN', chance: chance > 0 && chance < 1 ? chance : null, time: Date.parse(record.timestamp || '') || NaN });
        }
    }
    // Blocks of continuous draw numbers. A jump of more than 3 means draws are missing from the log.
    const ids = [...seen].sort((a, b) => a - b), starts = [];
    for (let i = 1; i < ids.length; i++) if (ids[i] - ids[i - 1] > 3) starts.push(ids[i]);
    const segmentOf = id => { let lo = 0, hi = starts.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (starts[mid] <= id) lo = mid + 1; else hi = mid; } return lo; };
    const today = lagosMidnight(now);
    const board = scoreboard(history, now);
    const markets = {};
    for (const market of MARKETS) {
        const list = rows[market];
        markets[market] = {
            name: MARKET_NAMES[market],
            settledResults: list.length,
            recent: formOf(list.slice(0, RECENT)),
            last200: formOf(list.slice(0, 200), 1.96),
            today: formOf(list.filter(r => r.time >= today)),
            ...runStats(list, segmentOf),
            time: hourStats(list, now),
            aiOptimizeRecord: board.markets[market]
        };
        markets[market].ownCall = ownCall(markets[market]);
    }
    return { generatedAt: new Date(now).toISOString(), latestSettledDraw: latestDrawId, nigeriaHour: nigeriaHour(now), drawSeconds: drawSeconds(history), markets };
}

let cache = null;
// The log only changes when a draw settles, so the same figures serve every member for 30 seconds.
function cachedInsights(history, now = Date.now()) {
    const key = `${history?.length}|${history?.[0]?.drawId}|${history?.find(r => r?.result)?.drawId}`;
    if (!cache || cache.key !== key || now - cache.at > 30000) cache = { key, at: now, value: marketInsights(history, now) };
    return cache.value;
}

module.exports = { MARKET_NAMES, marketInsights, cachedInsights, runStats, ownCall, usualLosses };

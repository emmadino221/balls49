'use strict';
// Every logic (rule) of every market makes its own pick for each draw and keeps its own record,
// whether or not the live prediction uses it. The owner page shows them apart from the live
// predictions, and a member can play any of them in the extension (logic-play.js).
// The worker saves the last 2,000 draws in logic_tracker.json, kept through Nigeria midnight:
//   { keys: ['betzero:COLDEST', ...], draws: [[drawId, 'pick|pick|...', 'WL-...' or null], ...] }
// with one pick and one result per key, in order. '' and '-' mean the logic had no pick, which
// neither counts nor ends a run. Balls49 draws are random: a record is past results, not an edge.
const { RULES, MARKETS, STAY_RULES, tag, pick: rulePick, judge } = require('./adaptive-rules');
const stay = require('./stay-statistics');
const { fromDraws } = require('./own-draw-statistics');
const { noneDrawn, rainbowChance, OUTCOME_CHANCE, RANGE_CHANCE } = require('./luck-baseline');

const WINDOW = 2000;        // draws kept
const FILL = 100;           // draws looked back on for ones that were missed
// Bet49 on BetZero Fast's 4 numbers, as 4 single bets: wins when at least one comes out.
const FOUR = 'FAST_FOUR';
const FOUR_TAG = { rule: FOUR, short: '4 numbers', long: "Fast's 4 numbers, 4 single bets", tone: 'fast' };
const rulesOf = market => [...(RULES[market] || []), ...(market === 'bet49' ? [FOUR] : [])];
const tagOf = rule => rule === FOUR ? { ...FOUR_TAG } : tag(rule);
const LOGICS = MARKETS.flatMap(market => rulesOf(market).map(rule => ({ market, rule, key: `${market}:${rule}` })));
const KEYS = LOGICS.map(l => l.key);
const NUMBERS = ['betzero', 'betzeroSingle', 'bet49'];

// How often a pick of this kind wins by luck alone.
function luck(market, rule) {
    if (rule === FOUR) return 1 - noneDrawn(4);
    return { betzero: noneDrawn(4), betzeroSingle: noneDrawn(1), bet49: 1 - noneDrawn(1), rainbow: rainbowChance('red'),
        totalColor1: OUTCOME_CHANCE.red, totalColor: 2 * OUTCOME_CHANCE.red + OUTCOME_CHANCE.black, hilo: RANGE_CHANCE.HIGH }[market];
}

// What a logic picks for a draw, from our statistics (s.stays holds the stay statistics), or null.
// Fast and Slow need only the stay statistics, so they also pick when today's own ones are not ready.
function pickFor({ market, rule }, s, drawId) {
    if (rule === FOUR || STAY_RULES.includes(rule)) {
        const order = rule === 'SLOW_STAY' ? stay.slowest(s?.stays) : stay.fastest(s?.stays);
        return order.length >= 4 ? order.slice(0, 4) : null;
    }
    return rulePick(market, rule, s, drawId);
}
const encode = pick => pick === null || pick === undefined ? '' : Array.isArray(pick) ? pick.join(',') : String(pick);
function decode(market, text) {
    if (!text) return null;
    return NUMBERS.includes(market) ? text.split(',').map(Number) : market === 'totalColor' ? text.split(',') : text;
}

function clean(value) {
    const keys = Array.isArray(value?.keys) ? value.keys : [], at = KEYS.map(key => keys.indexOf(key));
    const rows = (Array.isArray(value?.draws) ? value.draws : []).filter(r => Array.isArray(r) && Number.isSafeInteger(r[0]) && r[0] > 0
        && typeof r[1] === 'string' && r[1].split('|').length === keys.length
        && (r[2] === null || (typeof r[2] === 'string' && r[2].length === keys.length && /^[WL-]*$/.test(r[2]))));
    // Logics added or moved since the file was saved: line the columns up again.
    const draws = rows.map(([id, picks, results]) => {
        const p = picks.split('|');
        return [id, at.map(i => i < 0 ? '' : p[i]).join('|'), results === null ? null : at.map(i => i < 0 ? '-' : results[i]).join('')];
    });
    return { keys: [...KEYS], draws: draws.sort((a, b) => a[0] - b[0]).slice(-WINDOW) };
}

// Adds this draw's picks and settles every tracked draw the archive has. Draws of the last 100 that
// were missed (a restart, or the first run) are worked out from the draws before each of them, the
// same way as a live pick. stays: the saved Fast / Slow tracker, carried over on the first run.
function track(state, drawId, stats, archive, draws = [], stays = null) {
    const first = !state?.draws?.length;
    const rows = first ? [] : [...state.draws], known = new Set(rows.map(r => r[0]));
    const id = Number(drawId), balls = new Map(Array.isArray(archive) ? archive : []);
    const add = (n, s) => { rows.push([n, LOGICS.map(l => encode(pickFor(l, s, n))).join('|'), null]); known.add(n); };
    if (Number.isSafeInteger(id) && id > 0) {
        const collected = new Set((Array.isArray(draws) ? draws : []).map(d => Number(d?.id)));
        for (let n = id - FILL; n < id; n++) {
            if (known.has(n) || !balls.has(n) || !collected.has(n)) continue;
            add(n, { ...fromDraws(draws, n), stays: stay.stays(archive, n) });
        }
        if (!known.has(id)) add(id, stats);
    }
    if (first) for (const [n, fast, slow, result] of stay.cleanTracker(stays).picks) {
        if (known.has(n)) continue;
        const flip = { W: 'L', L: 'W' };
        const from = l => l.rule === 'FAST_STAY' ? [fast, result?.[0]] : l.rule === 'SLOW_STAY' ? [slow, result?.[1]]
            : l.rule === FOUR ? [fast, flip[result?.[0]]] : [null, null];
        rows.push([n, LOGICS.map(l => encode(from(l)[0])).join('|'), result === null ? null : LOGICS.map(l => from(l)[1] || '-').join('')]);
    }
    rows.sort((a, b) => a[0] - b[0]);
    const settled = rows.map(row => {
        if (row[2] !== null || !balls.has(row[0])) return row;
        const drawn = balls.get(row[0]), picks = row[1].split('|');
        return [row[0], row[1], LOGICS.map((l, i) => picks[i] ? judge(l.market, decode(l.market, picks[i]), drawn) : '-').join('')];
    });
    return { keys: [...KEYS], draws: settled.slice(-WINDOW) };
}

// A logic's pick for a draw, or null.
function pickOf(state, drawId, market, rule) {
    const i = KEYS.indexOf(`${market}:${rule}`), id = Number(drawId);
    const row = i < 0 ? null : state?.draws?.findLast(r => r[0] === id);
    return row ? decode(market, row[1].split('|')[i]) : null;
}

// The owner's board: each market's logics with their pick for drawId, their record and their latest
// results (oldest first, matching `draws`). live: { market: rule } of the live predictions.
function summary(state, drawId, live = null, latest = 20) {
    const rows = state?.draws || [], settled = rows.filter(r => r[2] !== null), recent = settled.slice(-latest);
    const markets = Object.fromEntries(MARKETS.map(m => [m, []]));
    LOGICS.forEach(({ market, rule }, i) => {
        const r = { bets: 0, losses: 0, run: 0, longest: 0, winRun: 0, longestWin: 0 };
        for (const row of settled) {
            const x = row[2][i];
            if (x === 'L') { r.bets++; r.losses++; r.run++; r.winRun = 0; r.longest = Math.max(r.longest, r.run); }
            else if (x === 'W') { r.bets++; r.winRun++; r.run = 0; r.longestWin = Math.max(r.longestWin, r.winRun); }
        }
        const t = tagOf(rule);
        markets[market].push({ rule, short: t.short, long: t.long, tone: t.tone, live: live?.[market] === rule,
            luck: Math.round(luck(market, rule) * 1000) / 1000, pick: pickOf(state, drawId, market, rule), ...r, recent: recent.map(row => row[2][i]).join('') });
    });
    return { drawId: Number(drawId) || null, ready: rows.some(r => r[0] === Number(drawId)), since: settled[0]?.[0] ?? null,
        settled: settled.length, draws: recent.map(r => r[0]), markets };
}

module.exports = { WINDOW, FILL, FOUR, LOGICS, KEYS, rulesOf, tagOf, luck, clean, track, pickOf, summary };

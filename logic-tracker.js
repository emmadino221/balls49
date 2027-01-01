'use strict';
// Every logic (rule) of every market makes its own pick for each draw and keeps its own record,
// whether or not the live prediction uses it. The owner page shows them apart from the live
// predictions, and a member can play any of them in the extension (logic-play.js).
// The counts never start over: not at Nigeria midnight, a restart, or after any number of draws.
// The worker saves logic_tracker.json:
//   { keys: ['betzero:COLDEST', ...], draws: [[drawId, 'pick|pick|...', 'WL-...' or null], ...], past }
// with one pick and one result per key, in order. The last 2,000 draws are kept one by one; older ones
// are added into `past`, { since, settled, totals: { key: [bets, losses, run, longest, winRun, longestWin] } }. '' and '-' mean the logic had no pick, which
// neither counts nor ends a run. Balls49 draws are random: a record is past results, not an edge.
const { RULES, MARKETS, STAY_RULES, tag, pick: rulePick, judge, skips49 } = require('./adaptive-rules');
const { LEARNED } = require('./learned-picks');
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
// Counts one result into a logic's totals: [bets, losses, losing run, longest, winning run, longest].
function count(t, x) {
    if (x === 'L') { t[0]++; t[1]++; t[2]++; t[4] = 0; t[3] = Math.max(t[3], t[2]); }
    else if (x === 'W') { t[0]++; t[4]++; t[2] = 0; t[5] = Math.max(t[5], t[4]); }
    return t;
}
function cleanPast(p) {
    const ok = t => Array.isArray(t) && t.length === 6 && t.every(n => Number.isSafeInteger(n) && n >= 0);
    return { since: Number.isSafeInteger(p?.since) ? p.since : null, settled: Number.isSafeInteger(p?.settled) ? p.settled : 0,
        totals: Object.fromEntries(KEYS.map(key => [key, ok(p?.totals?.[key]) ? [...p.totals[key]] : [0, 0, 0, 0, 0, 0]])) };
}
// The state from sorted rows: draws beyond the last WINDOW move into the past totals.
function pack(rows, before) {
    const past = cleanPast(before), old = rows.slice(0, -WINDOW).filter(r => r[2] !== null);
    for (const r of old) KEYS.forEach((key, i) => count(past.totals[key], r[2][i]));
    past.settled += old.length; past.since ??= old[0]?.[0] ?? null;
    return { keys: [...KEYS], draws: rows.slice(-WINDOW), past };
}
const NUMBERS = ['betzero', 'betzeroSingle', 'bet49'];

// How often a pick of this kind wins by luck alone.
function luck(market, rule) {
    if (rule === FOUR) return 1 - noneDrawn(4);
    return { betzero: noneDrawn(4), betzeroSingle: noneDrawn(1), bet49: 1 - noneDrawn(1), rainbow: rainbowChance('red'),
        totalColor1: OUTCOME_CHANCE.red, totalColor: 2 * OUTCOME_CHANCE.red + OUTCOME_CHANCE.black, hilo: RANGE_CHANCE.HIGH }[market];
}

// Total Color's Learning leaves out a colour or no winning colour, so its luck is that of the picks it really made.
function learnedLuck(rows, i) {
    const made = rows.map(r => r[1].split('|')[i]).filter(Boolean);
    return made.length ? made.reduce((sum, p) => sum + (p.split(',').length === 3 ? 1 - OUTCOME_CHANCE.black : luck('totalColor')), 0) / made.length : luck('totalColor');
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
    return pack(draws.sort((a, b) => a[0] - b[0]), value?.past);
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
    return pack(settled, state?.past);
}

// A logic's pick for a draw, or null.
function pickOf(state, drawId, market, rule) {
    const i = KEYS.indexOf(`${market}:${rule}`), id = Number(drawId);
    const row = i < 0 ? null : state?.draws?.findLast(r => r[0] === id);
    return row ? decode(market, row[1].split('|')[i]) : null;
}

// A logic's picks for every draw still kept one by one: Map of drawId -> pick or null.
function picksOf(state, market, rule) {
    const i = KEYS.indexOf(`${market}:${rule}`);
    return new Map(i < 0 ? [] : (state?.draws || []).map(r => [r[0], decode(market, r[1].split('|')[i])]));
}

// Every logic's totals since counting began: { key: { bets, losses, run, longest, winRun, longestWin } }.
function totals(state) {
    const past = cleanPast(state?.past), settled = (state?.draws || []).filter(r => r[2] !== null);
    return Object.fromEntries(KEYS.map((key, i) => {
        const t = past.totals[key];
        for (const r of settled) count(t, r[2][i]);
        return [key, { bets: t[0], losses: t[1], run: t[2], longest: t[3], winRun: t[4], longestWin: t[5] }];
    }));
}

// The owner's board: each market's logics with their pick for drawId, their record and their latest
// results (oldest first, matching `draws`). live: { market: rule } of the live predictions.
// had49: whether ball 49 came out in the last draw, so a logic that skips because of it says so.
function summary(state, drawId, live = null, latest = 20, had49 = false) {
    const rows = state?.draws || [], settled = rows.filter(r => r[2] !== null), recent = settled.slice(-latest);
    const markets = Object.fromEntries(MARKETS.map(m => [m, []]));
    const all = totals(state);
    LOGICS.forEach(({ market, rule, key }, i) => {
        const t = tagOf(rule);
        markets[market].push({ rule, short: t.short, long: t.long, tone: t.tone, live: live?.[market] === rule, ...(skips49(market, rule, had49) && { skip: '49' }),
            luck: Math.round((market === 'totalColor' && rule === LEARNED ? learnedLuck(rows, i) : luck(market, rule)) * 1000) / 1000, pick: pickOf(state, drawId, market, rule), ...all[key], recent: recent.map(row => row[2][i]).join('') });
    });
    return { drawId: Number(drawId) || null, ready: rows.some(r => r[0] === Number(drawId)), since: state?.past?.since ?? settled[0]?.[0] ?? null,
        settled: (state?.past?.settled || 0) + settled.length, draws: recent.map(r => r[0]), markets };
}

module.exports = { WINDOW, FILL, FOUR, LOGICS, KEYS, rulesOf, tagOf, luck, pickFor, clean, track, pickOf, picksOf, totals, summary };

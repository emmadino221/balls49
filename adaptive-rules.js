'use strict';
// Rules that change after a bad losing run. Each market keeps using one rule until its losing run
// (consecutive losses, skips ignored) becomes longer than the longest losing run that ended in the
// last 100 draws. Then it switches: every other rule the market can use is replayed on the 100
// draws before the next draw, with our own statistics as they were before each of those draws, and
// the one that lost least (by loss rate) takes over. The run that caused the switch becomes the new
// longest, so the next switch needs a still longer run until that run is more than 100 draws old.
// With fewer than 30 replayed results for every other rule (for example soon after midnight, when
// our statistics restart), the next rule in the list is used. A switch needs at least 2 losses in a row.
// The losing runs are kept by the worker in adaptive_rules.json, so restarts and midnight keep them.
//
// This does not make draws predictable: Balls49 draws are random, and switching rules does not
// beat luck. It is a consistent way to react to what just happened, as the owner asked.
const ownPicks = require('./own-picks');
const { fromDraws, winningColour, highLowSide } = require('./own-draw-statistics');
const stayStatistics = require('./stay-statistics');

const WINDOW = 100;         // draws looked back on: for the longest losing run and for the replay
const REPLAY = WINDOW;
const MIN_JUDGED = 30;      // replayed results a rule needs before it can be chosen
const MIN_RECORD = 2;       // a switch needs a losing run of at least 2
const STAY_RULES = ['FAST_STAY', 'SLOW_STAY'];
const { LEARNED, HIGHEST, isLearned, gameOf } = require('./learned-picks');
const COLOURS = ['red', 'blue', 'green'];
// Learning and Highest (learned-picks.js) are only used when chosen: automatic never switches to them.
// The first rule of each market is its default: the rule used before rules started changing.
const RULES = {
    // Fast and Slow use the average stay on 1 over the last 2,000 draws (stay-statistics.js).
    betzero: ['COLDEST', 'HOTTEST', 'LAST_DRAW', 'FAST_STAY', 'SLOW_STAY', LEARNED, HIGHEST],
    betzeroSingle: ['COLDEST', 'HOTTEST', 'LAST_DRAW', LEARNED],
    bet49: ['HOTTEST', 'COLDEST', 'LAST_DRAW', LEARNED],
    rainbow: ['FEWEST_WINS', 'MOST_WINS', 'LAST_WINNER', LEARNED],
    totalColor1: ['FEWEST_WINS', 'MOST_WINS', 'LAST_WINNER', LEARNED],
    totalColor: ['FEWEST_PAIR', 'MOST_PAIR', LEARNED],
    hilo: ['MAJORITY', 'MINORITY', 'LAST_SIDE', LEARNED],
};
const MARKETS = Object.keys(RULES);
const DEFAULT = Object.fromEntries(MARKETS.map(m => [m, RULES[m][0]]));
const LABELS = {
    COLDEST: 'Numbers that came out least', HOTTEST: 'Numbers that came out most', LAST_DRAW: "The last draw's numbers",
    FAST_STAY: 'Numbers that come out twice in a row soonest', SLOW_STAY: 'Numbers that stay on 1 longest',
    FEWEST_WINS: 'Colour with the fewest wins', MOST_WINS: 'Colour with the most wins', LAST_WINNER: 'Colour that won the last draw',
    FEWEST_PAIR: 'Two colours with the fewest wins', MOST_PAIR: 'Two colours with the most wins',
    MAJORITY: 'Side that came up more often', MINORITY: 'Side that came up less often', LAST_SIDE: 'Side of the last draw',
    [LEARNED]: 'Learned from past draws', [HIGHEST]: "The last draw's four highest percentages",
};

// Short public tags for each rule: [tag, longer name shown on hover or tap, tone]. Tone groups the
// rules by idea: 'least' (cold, fewest, minority), 'most' (hot, most, majority), 'last' (follows the
// last draw), plus 'fast' and 'slow' for BetZero's stay rules and 'learn' for the learning picks. Shown with every prediction on the predictions page and the extension overlay.
const TAGS = {
    COLDEST: ['Cold', 'Least drawn', 'least'], HOTTEST: ['Hot', 'Most drawn', 'most'], LAST_DRAW: ['Repeat', "Last draw's numbers", 'last'],
    FAST_STAY: ['Fast', 'Shortest stay on 1', 'fast'], SLOW_STAY: ['Slow', 'Longest stay on 1', 'slow'],
    FEWEST_WINS: ['Fewest', 'Fewest wins', 'least'], MOST_WINS: ['Most', 'Most wins', 'most'], LAST_WINNER: ['Last win', 'Last winning colour', 'last'],
    FEWEST_PAIR: ['Fewest 2', 'Fewest wins, 2 colours', 'least'], MOST_PAIR: ['Most 2', 'Most wins, 2 colours', 'most'],
    MAJORITY: ['Majority', 'More frequent side', 'most'], MINORITY: ['Minority', 'Less frequent side', 'least'], LAST_SIDE: ['Last side', "Last draw's side", 'last'],
    [LEARNED]: ['Learning', 'Learned from past draws', 'learn'], [HIGHEST]: ['Highest', "Last draw's four highest", 'learn'],
};
// A rule's tag, or null for an unknown rule.
function tag(rule) {
    const t = TAGS[rule];
    return t ? { rule, short: t[0], long: t[1], tone: t[2] } : null;
}
// Each market's tag from a { market: rule } map; markets without a known rule are left out.
// worst: optional { market: { rule: longest losing streak } }; adds `worst` to a tag when known.
function tags(rules, worst = null) {
    const out = {};
    for (const market of MARKETS) {
        const t = RULES[market].includes(rules?.[market]) ? tag(rules[market]) : null;
        if (!t) continue;
        const w = worst?.[market]?.[t.rule];
        if (Number.isSafeInteger(w) && w >= 0 && w <= 100000) t.worst = w;
        out[market] = t;
    }
    return out;
}

// The last draw's numbers (seen 0 draws ago), in the given order.
const lastDraw = (order, s) => order.filter(n => s.numberGaps[n - 1] === 0);
function lastBalls(s) { return s.numberGaps.map((gap, i) => gap === 0 ? i + 1 : null).filter(Boolean); }

// Whether ball 49 came out in the last draw. Rainbow's Last win skips the next draw then, whatever
// colour won (the owner's rule).
const after49 = (s, targetDrawId) => !ownPicks.usable(s, targetDrawId) && lastBalls(s).includes(49);
const skips49 = (market, rule, had49) => market === 'rainbow' && rule === 'LAST_WINNER' && had49 === true;

// What a rule picks from our statistics, or null when it cannot pick (unusable statistics or a tie).
// Numbers: an array (4 for BetZero, 1 otherwise). Colours: a colour, or two for 3-way (three when Learning leaves out a tie). Hi/Lo: 'HIGH' | 'LOW'.
function pick(market, rule, s, targetDrawId) {
    if (isLearned(rule)) return s?.learned?.drawId === Number(targetDrawId) ? s.learned[gameOf(market, rule)] ?? null : null;
    if (ownPicks.usable(s, targetDrawId)) return null;
    if (market === 'betzero' || market === 'betzeroSingle' || market === 'bet49') {
        const size = market === 'betzero' ? 4 : 1;
        const order = rule === 'COLDEST' ? ownPicks.coldest(s) : rule === 'HOTTEST' ? ownPicks.hottest(s)
            : rule === 'LAST_DRAW' ? lastDraw(market === 'bet49' ? ownPicks.hottest(s) : ownPicks.coldest(s), s)
            : rule === 'FAST_STAY' ? stayStatistics.fastest(s.stays) : rule === 'SLOW_STAY' ? stayStatistics.slowest(s.stays) : [];
        return order.length >= size ? order.slice(0, size) : null;
    }
    if (market === 'rainbow' || market === 'totalColor1' || market === 'totalColor') {
        const t = s.colourTotals;
        if (!t) return null;
        const up = [...COLOURS].sort((a, b) => t[a] - t[b]);        // fewest wins first
        if (rule === 'FEWEST_WINS') return t[up[0]] !== t[up[1]] ? up[0] : null;
        if (rule === 'MOST_WINS') return t[up[2]] !== t[up[1]] ? up[2] : null;
        if (skips49(market, rule, lastBalls(s).includes(49))) return null;
        if (rule === 'LAST_WINNER') { const w = winningColour(lastBalls(s)); return COLOURS.includes(w) ? w : null; }
        if (rule === 'FEWEST_PAIR') return t[up[1]] !== t[up[2]] ? [up[0], up[1]] : null;
        if (rule === 'MOST_PAIR') return t[up[0]] !== t[up[1]] ? [up[1], up[2]] : null;
        return null;
    }
    if (market === 'hilo') {
        const c = s.highLowCounts;
        if (rule === 'LAST_SIDE') { const side = highLowSide(lastBalls(s)); return side === 'h' ? 'HIGH' : side === 'l' ? 'LOW' : null; }
        if (!c || c.h === c.l) return null;
        const majority = c.h > c.l ? 'HIGH' : 'LOW';
        return rule === 'MAJORITY' ? majority : rule === 'MINORITY' ? (majority === 'HIGH' ? 'LOW' : 'HIGH') : null;
    }
    return null;
}

// Whether a pick won on the drawn balls: 'W' or 'L'.
function judge(market, chosen, balls) {
    if (market === 'betzero' || market === 'betzeroSingle') return chosen.some(n => balls.includes(n)) ? 'L' : 'W';
    if (market === 'bet49') return chosen.some(n => balls.includes(n)) ? 'W' : 'L';
    if (market === 'rainbow') return balls.filter(n => n !== 49 && COLOURS[(n - 1) % 3] === chosen).length >= 2 ? 'W' : 'L';
    if (market === 'totalColor1') return winningColour(balls) === chosen ? 'W' : 'L';
    if (market === 'totalColor') { const w = winningColour(balls); return (w === 'black' ? chosen.length < 3 : chosen.includes(w)) ? 'W' : 'L'; }
    if (market === 'hilo') { const side = highLowSide(balls); return (side === 'h' ? 'HIGH' : side === 'l' ? 'LOW' : 'MID') === chosen ? 'W' : 'L'; }
    return 'L';
}

function ballsOf(draw) {
    const balls = typeof draw?.dr === 'string' ? draw.dr.split(',').map(Number) : draw?.balls;
    return Array.isArray(balls) && balls.length === 6 && balls.every(n => Number.isInteger(n) && n >= 1 && n <= 49) ? balls : null;
}

// How every rule of a market did on the REPLAY draws before targetDrawId: { rule: [losses, judged] }.
// cache: a Map of drawId -> statistics, shared by the markets replayed for the same draw.
// history: the draw archive (stay-statistics.js) for Fast and Slow; without it they pick nothing.
function replay(draws, targetDrawId, market, cache = new Map(), history = null) {
    const target = Number(targetDrawId), rules = RULES[market].filter(r => !isLearned(r)), tally = Object.fromEntries(rules.map(r => [r, [0, 0]]));
    const byId = new Map((Array.isArray(draws) ? draws : []).map(d => [Number(d?.id), d]));
    for (let id = target - REPLAY; id < target; id++) {
        const balls = ballsOf(byId.get(id));
        if (!balls) continue;
        if (!cache.has(id)) cache.set(id, fromDraws(draws, id));
        const stats = cache.get(id);
        if (!stats.available) continue;
        if (history && !stats.stays && RULES[market].some(r => STAY_RULES.includes(r))) stats.stays = stayStatistics.stays(history, id);
        for (const rule of rules) {
            const chosen = pick(market, rule, stats, id);
            if (chosen === null) continue;
            tally[rule][1]++; if (judge(market, chosen, balls) === 'L') tally[rule][0]++;
        }
    }
    return tally;
}

// The rule to switch to: the other rule with the lowest loss rate (30+ results; list order breaks
// ties), else the next rule in the list that could pick in the replay (Fast and Slow cannot pick
// until the archive has 500 draws), else the next of the first rules.
function nextRule(market, current, tally) {
    const others = RULES[market].filter(r => r !== current && !isLearned(r));
    let best = null, bestRate = Infinity;
    for (const rule of others) {
        const [losses, judged] = tally?.[rule] || [0, 0];
        if (judged >= MIN_JUDGED && losses / judged < bestRate - 1e-12) { best = rule; bestRate = losses / judged; }
    }
    if (best) return best;
    const list = RULES[market].filter(r => !isLearned(r)), i = list.indexOf(current);
    const after = [...list.slice(i + 1), ...list.slice(0, Math.max(i, 0))].filter(r => r !== current);
    return after.find(r => (tally?.[r]?.[1] || 0) > 0) || after.find(r => !STAY_RULES.includes(r)) || after[0];
}

function freshState() {
    return { lastDrawId: 0, markets: Object.fromEntries(MARKETS.map(m => [m, { rule: DEFAULT[m], run: 0, runs: [] }])), switches: [] };
}
// The longest losing run that ended within the last 100 draws up to drawId (and at least MIN_RECORD - 1).
// runs: [[drawId the run ended on, length]].
const record = (m, drawId) => Math.max(MIN_RECORD - 1, ...m.runs.filter(([end]) => end > drawId - WINDOW).map(([, length]) => length));

// Brings the state up to date with settled results and returns { state, switched }.
// results: [{ drawId, outcomes: { market: 'WIN' | 'LOSS' | other } }], any order; only
// results after state.lastDrawId are used, up to the first one that is not settled yet.
// draws: the collector's draws, for replays; targetDrawId: the draw about to be predicted.
// seed: true on the first run without a saved state: today's runs are counted, nothing switches.
// history: the draw archive, so Fast and Slow can be replayed.
// locks: { market: rule } the owner chose (live-logic.js). Such a market takes that rule and never switches;
// its losing run is still counted, so it carries on from there once it is automatic again.
// Only Learning and Highest go back to the first rule then: automatic never plays them.
function update(saved, results, draws, targetDrawId, { seed = false, history = null, locks = {} } = {}) {
    const state = clean(saved) ? JSON.parse(JSON.stringify(clean(saved))) : freshState();
    const switched = [];
    const ordered = (Array.isArray(results) ? results : []).filter(r => Number(r?.drawId) > state.lastDrawId)
        .sort((a, b) => a.drawId - b.drawId);
    const replays = {}, cache = new Map();
    for (const r of ordered) {
        if (!r.outcomes) break;
        const id = Number(r.drawId);
        for (const market of MARKETS) {
            const m = state.markets[market], outcome = r.outcomes[market];
            if (outcome === 'WIN') { if (m.run) m.runs.push([id, m.run]); m.run = 0; }
            if (outcome !== 'LOSS') continue;
            m.run++;
            const longest = record(m, id);
            if (seed || locks[market] || m.run <= longest) continue;
            const tally = replays[market] ||= replay(draws, targetDrawId, market, cache, history);
            const to = nextRule(market, m.rule, tally);
            switched.push({ market, drawId: Number(targetDrawId), afterDrawId: id, from: m.rule, to, run: m.run, longest, tally });
            m.runs.push([id, m.run]); m.run = 0; m.rule = to;
        }
        state.lastDrawId = id;
    }
    for (const market of MARKETS) {
        const m = state.markets[market], rule = locks[market] || (isLearned(m.rule) ? DEFAULT[market] : null);
        if (!RULES[market].includes(rule) || m.rule === rule) continue;
        if (m.run) m.runs.push([state.lastDrawId, m.run]);
        m.run = 0; m.rule = rule;
    }
    for (const market of MARKETS) state.markets[market].runs = state.markets[market].runs.filter(([end]) => end > state.lastDrawId - WINDOW).slice(-500);
    state.switches = [...state.switches, ...switched].slice(-50);
    return { state, switched };
}

// The live picks for one draw under the chosen rules, in the shapes computePredictions uses.
function picks(ownStats, targetDrawId, rules = DEFAULT) {
    const get = market => pick(market, RULES[market].includes(rules?.[market]) ? rules[market] : DEFAULT[market], ownStats, targetDrawId);
    return { betzero: get('betzero'), betzeroSingle: get('betzeroSingle')?.[0] ?? null, bet49: get('bet49'),
        rainbow: get('rainbow'), totalColor1: get('totalColor1'), totalColor: get('totalColor'), hilo: get('hilo') };
}

const tallyOf = (market, t) => t && typeof t === 'object' ? Object.fromEntries(RULES[market]
    .filter(r => Array.isArray(t[r]) && t[r].length === 2 && t[r].every(x => Number.isSafeInteger(x) && x >= 0 && x <= REPLAY))
    .map(r => [r, [t[r][0], t[r][1]]])) : {};
const count = v => Number.isSafeInteger(v) && v >= 0 && v <= 100000 ? v : null;     // runs and lengths
const drawNumber = v => Number.isSafeInteger(v) && v >= 0 ? v : null;               // draw ids are in the millions
function cleanSwitch(x) {
    if (!x || !MARKETS.includes(x.market) || !RULES[x.market].includes(x.from) || !RULES[x.market].includes(x.to)) return null;
    const drawId = drawNumber(x.drawId), run = count(x.run), longest = count(x.longest);
    if (drawId === null || run === null || longest === null) return null;
    return { market: x.market, drawId, afterDrawId: drawNumber(x.afterDrawId), from: x.from, to: x.to, run, longest, tally: tallyOf(x.market, x.tally) };
}

// The worker's saved state, checked; null if unusable.
function clean(value) {
    if (!value || typeof value !== 'object' || !value.markets) return null;
    const lastDrawId = drawNumber(value.lastDrawId);
    if (lastDrawId === null) return null;
    const markets = {};
    for (const market of MARKETS) {
        const m = value.markets[market] || {};
        markets[market] = { rule: RULES[market].includes(m.rule) ? m.rule : DEFAULT[market], run: count(m.run) ?? 0,
            runs: Array.isArray(m.runs) ? m.runs.filter(x => Array.isArray(x) && drawNumber(x[0]) !== null && count(x[1])).map(x => [x[0], x[1]]).slice(-500) : [] };
    }
    return { lastDrawId, markets, switches: (Array.isArray(value.switches) ? value.switches : []).map(cleanSwitch).filter(Boolean).slice(-50) };
}

// Markets the owner keeps on one rule; left out of a record when there are none.
function lockedOf(test) { const locked = MARKETS.filter(test); return locked.length ? { locked } : {}; }

// What a prediction record keeps: each market's rule, its losing run and the run it must beat,
// and the switches made just before this prediction. Safe to copy into public records.
function forRecord(state, switched = [], locks = {}) {
    const s = clean(state);
    if (!s) return null;
    return { rules: Object.fromEntries(MARKETS.map(m => [m, s.markets[m].rule])),
        runs: Object.fromEntries(MARKETS.map(m => [m, [s.markets[m].run, record(s.markets[m], s.lastDrawId)]])),
        switched: (switched || []).map(cleanSwitch).filter(Boolean), ...lockedOf(m => locks[m] && locks[m] === s.markets[m].rule) };
}
function cleanRecord(value) {
    if (!value || typeof value !== 'object') return null;
    const rules = {}, runs = {};
    for (const market of MARKETS) {
        if (RULES[market].includes(value.rules?.[market])) rules[market] = value.rules[market];
        const r = value.runs?.[market];
        if (Array.isArray(r) && r.length === 2 && count(r[0]) !== null && count(r[1]) !== null) runs[market] = [r[0], r[1]];
    }
    return { rules, runs, ...lockedOf(m => Array.isArray(value.locked) && value.locked.includes(m)), switched: (Array.isArray(value.switched) ? value.switched : []).slice(0, MARKETS.length).map(cleanSwitch).filter(Boolean) };
}

module.exports = { after49, skips49, STAY_RULES, WINDOW, REPLAY, MIN_JUDGED, RULES, DEFAULT, LABELS, TAGS, tag, tags, MARKETS, pick, judge, replay, nextRule, update, picks, clean, cleanRecord, forRecord };

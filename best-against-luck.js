'use strict';
// "Follow best against luck": member automation plays one market per draw, the one the Statistics
// Analysis page shows as best against luck (win rate minus the luck rate of the same kind of pick),
// and recovers a single shared shortfall whichever market lost.
//
// The ranking uses the page's own code (web/src/market-dashboard.js) on the website's own history
// (/public-time-history and /public-loss-review), over the page's default range: since rule
// switching started, or since the fixed rules (15 December 2026, 14:35 Nigeria time) before it.
// The prediction worker runs member automation, so it fetches that history from the website.

const https = require('https');
const { marketSummary, parseTimeHistory, rankAgainstLuck, MARKETS } = require('./web/src/market-dashboard.js');

const OWN_STATISTICS_SINCE = Date.UTC(2026, 11, 15, 13, 35); // as StatisticsAnalysisPage.jsx
const REFRESH_MS = 20000;          // ask the website again at most this often
const STALE_MS = 10 * 60000;       // older than this, the ranking is not used: the draw is skipped
const DAY = 86400000;
const MAX_DAYS = 31;

// Page market -> automation key. BetZero Single cannot be played on its own, so it is never chosen.
const KEY = { betzero: 'u4', bet49: 'bet49', rainbow: 'color', totalColor: 'totalColor', totalColor1: 'totalColor1', hilo: 'sum' };
const NAME = { u4: 'BetZero', bet49: 'Bet49', color: 'Rainbow', totalColor: 'Total Color 3-way', totalColor1: 'Winning Color', sum: 'High / Low' };
const KEYS = Object.values(KEY);

// Ranking from parsed history records: playable markets with enough results, best first.
function rank(records, { since, fromDraw = null, now = Date.now() }) {
    const markets = MARKETS.map(([id]) => marketSummary(records, id, { since, fromDraw, now }));
    return rankAgainstLuck(markets).filter(m => KEY[m.market]).map(m => ({
        key: KEY[m.market], name: NAME[KEY[m.market]], gap: m.winRate - m.luckRate,
        winRate: m.winRate, luckRate: m.luckRate, settled: m.settled,
    }));
}

// The best-ranked market among the ones this draw could play (enabled, staked, with a pick).
function choose(ranking, candidates) {
    if (!Array.isArray(ranking)) return null;
    const allowed = new Set(candidates);
    return ranking.find(r => allowed.has(r.key)) || null;
}

// Money one winning selection returns above what the bet cost, per naira on each selection.
// Total Color 3-way stakes the same amount on its three selections and one of them wins.
function gainPerUnit(key, odds) { return key === 'totalColor' ? odds - 3 : odds - 1; }

// Stake per selection: the base stake, or after losses, enough that one win covers the shortfall
// plus this market's normal profit (what its base stake wins).
function nextStake(key, { base, odds, deficit }) {
    const g = gainPerUnit(key, Number(odds));
    if (!(base > 0) || !(g > 0)) return 0;
    if (!(deficit > 0)) return Math.round(base);
    // Rounded to 6 places first, so float noise (3.8 - 3 = 0.7999...) does not add a naira.
    return Math.ceil(Math.round(((deficit + base * g) / g) * 1e6) / 1e6);
}

function fresh() { return { deficit: 0, step: 1, lastKey: null, lastStake: 0, lastDrawId: null }; }

function clean(state) {
    const s = state && typeof state === 'object' ? state : {};
    const n = (v, min, max, d) => Number.isFinite(Number(v)) && Number(v) >= min && Number(v) <= max ? Number(v) : d;
    return {
        deficit: n(s.deficit, 0, 1e9, 0), step: Math.round(n(s.step, 1, 100000, 1)),
        lastKey: KEYS.includes(s.lastKey) ? s.lastKey : null, lastStake: n(s.lastStake, 0, 1e9, 0),
        lastDrawId: s.lastDrawId == null ? null : String(s.lastDrawId),
        // A bet placed but not yet settled, so a restart still settles it against the shortfall.
        ...(s.pending && KEYS.includes(s.pending.key) && /^\d+$/.test(String(s.pending.drawId)) && n(s.pending.stake, 1, 1e9, 0) > 0
            ? { pending: { drawId: String(s.pending.drawId), key: s.pending.key, stake: Number(s.pending.stake), gap: n(s.pending.gap, -1, 1, 0) } } : {}),
    };
}

// One settled bet. unit: stake on each selection; count: selections staked (3 for Total Color
// 3-way, the numbers for Bet49, else 1). Returns { spent, returned }.
function settle(state, { unit, count = 1, odds, won }) {
    const spent = unit * count, returned = won ? unit * odds : 0;
    state.deficit = Math.max(0, Math.round((state.deficit + spent - returned) * 100) / 100);
    if (!won) state.step += 1;
    else if (state.deficit === 0) state.step = 1;
    return { spent, returned };
}

function getJson(origin, path) {
    const url = new URL(path, origin);
    return new Promise((resolve, reject) => {
        const request = https.get(url, { headers: { Accept: 'application/json' } }, response => {
            let body = '';
            response.setEncoding('utf8');
            response.on('data', chunk => { body += chunk; if (body.length > 32 * 1024 * 1024) request.destroy(new Error('Response too large')); });
            response.on('end', () => {
                if (response.statusCode !== 200) return reject(new Error(`HTTP ${response.statusCode} for ${url.pathname}`));
                try { resolve(JSON.parse(body)); } catch { reject(new Error(`Invalid JSON from ${url.pathname}`)); }
            });
        });
        request.setTimeout(15000, () => request.destroy(new Error(`Timed out fetching ${url.pathname}`)));
        request.on('error', reject);
    });
}

// The website's history, kept up to date in the background. fetchJson(path) is for tests.
function createFeed({ origin, fetchJson = path => getJson(origin, path), now = () => Date.now(), log = () => {} } = {}) {
    let start = null, rows = new Map(), lastId = 0, ranking = null, updatedAt = 0, lastTry = 0, inFlight = null;

    async function refresh() {
        const review = await fetchJson('/public-loss-review?days=31');
        const since = Number.isFinite(review?.rulesSince) ? review.rulesSince : OWN_STATISTICS_SINCE;
        const fromDraw = Number.isSafeInteger(review?.rulesFromDraw) ? review.rulesFromDraw : null;
        if (!start || start.since !== since || start.fromDraw !== fromDraw) { start = { since, fromDraw }; rows = new Map(); lastId = 0; }
        const days = Math.min(MAX_DAYS, Math.max(1, Math.ceil((now() - since) / DAY) + 1));
        const after = Math.max(lastId, fromDraw ? fromDraw - 1 : 0);
        for (const r of parseTimeHistory(await fetchJson(`/public-time-history?days=${days}&after=${after}`))) {
            if (r.drawId > 0) { rows.set(r.drawId, r); lastId = Math.max(lastId, r.drawId); }
        }
        ranking = rank([...rows.values()], { since, fromDraw, now: now() });
        updatedAt = now();
        return ranking;
    }

    // Starts a refresh when one is due; never waits for it.
    function poll() {
        if (inFlight || now() - lastTry < REFRESH_MS) return;
        lastTry = now();
        inFlight = refresh().catch(error => log(`[BestLuck] Could not update the ranking: ${error.message}`)).finally(() => { inFlight = null; });
    }

    // The latest ranking, or null when there is none or it is too old to bet on.
    function current() { return ranking && now() - updatedAt <= STALE_MS ? ranking : null; }

    return { poll, refresh, current, updatedAt: () => updatedAt, start: () => start };
}

module.exports = { createFeed, getJson, rank, choose, nextStake, gainPerUnit, settle, fresh, clean, KEY, NAME, KEYS, OWN_STATISTICS_SINCE, STALE_MS };

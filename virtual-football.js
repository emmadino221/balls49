'use strict';
const crypto = require('crypto');
function createVirtualFootball(db) {
    db.exec(`CREATE TABLE IF NOT EXISTS site_virtual_matches (
        id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, payload TEXT NOT NULL
    ); CREATE TABLE IF NOT EXISTS site_virtual_feed (id INTEGER PRIMARY KEY CHECK(id=1), accepted_at INTEGER NOT NULL, source_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS site_virtual_history_epoch (id INTEGER PRIMARY KEY CHECK(id=1), started_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS site_virtual_rates (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS site_virtual_matches_created ON site_virtual_matches (created_at DESC, id DESC);`);
    const error = (message, status = 400) => Object.assign(new Error(message), { status });
    // Every match of the newest rounds is kept for the live page. Older rows are kept only
    // when they carry a published pick, so the results archive can reach back this far.
    const RECENT_MATCHES = 5000;
    const HISTORY_RETENTION_MS = 14 * 24 * 60 * 60 * 1000;
    const HISTORY_ROUNDS_SHOWN = 200;
    const HISTORY_MARKETS = ['over', 'over25', 'under', 'gg', 'ng', 'win'];
    const PRICED = ['over', 'over25', 'under', 'gg', 'ng'];   // the Win price is the picked team's own: winOdds
    // Over 2.5 is one match per round, published only at this model confidence or higher.
    const OVER25_MIN_CONFIDENCE = 50;
    // How often each price has won, counted by the collector over every finished match: { market: [[from, to, matches, won]] }.
    // An extra beside the picks, so anything unexpected is left out instead of refusing the feed.
    function cleanRates(raw) {
        const rates = {};
        for (const market of HISTORY_MARKETS) {
            const bands = raw?.[market];
            if (!Array.isArray(bands) || bands.length > 50) continue;
            rates[market] = bands.filter(b => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite) && b[0] >= 1 && b[1] > b[0]
                && Number.isSafeInteger(b[2]) && Number.isSafeInteger(b[3]) && b[2] > 0 && b[3] >= 0 && b[3] <= b[2]);
        }
        return Object.values(rates).some(bands => bands.length) ? rates : null;
    }
    // Under 1.5 has no model of its own: it is the round's lowest Over 1.5 confidence, and
    // only when that confidence is at most this.
    const SELECTED = "COALESCE(json_array_length(payload, '$.selectedMarkets'), 0) > 0";
    const historyCache = new Map();
    function ingest(raw, headers) {
        const secret = process.env.VIRTUAL_FEED_SECRET || '';
        if (secret.length < 32) throw error('Virtual football feed is not configured.', 503);
        const timestamp = String(headers['x-virtual-timestamp'] || ''), signature = String(headers['x-virtual-signature'] || '');
        if (!/^\d{13}$/.test(timestamp) || Math.abs(Date.now() - Number(timestamp)) > 60000 || !/^[a-f0-9]{64}$/.test(signature)) throw error('Invalid feed authentication.', 401);
        const expected = crypto.createHmac('sha256', secret).update(`${timestamp}.${raw}`).digest();
        if (!crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'))) throw error('Invalid feed authentication.', 401);
        const previous = db.prepare('SELECT accepted_at FROM site_virtual_feed WHERE id=1').get();
        if (previous && previous.accepted_at >= Number(timestamp)) throw error('Snapshot already received or out of order.', 409);
        const input = JSON.parse(raw);
        if (input.version !== 1 || !/^[a-zA-Z0-9_-]{8,64}$/.test(input.sourceId || '') || !Array.isArray(input.matches) || input.matches.length > 400 || !Number.isSafeInteger(input.sourceAt) || input.sourceAt > Date.now() + 60000 || input.sourceAt < 0) throw error('Invalid snapshot.');
        const seen = new Set();
        const rows = input.matches.map(m => {
            const id = `${input.sourceId}:${m.id}`;
            if (!Number.isSafeInteger(m.id) || m.id < 1 || seen.has(id)) throw error('Invalid match ID.');
            seen.add(id);
            for (const key of ['home', 'away', 'week']) if (typeof m[key] !== 'string' || !m[key].trim() || m[key].length > 100) throw error('Invalid match label.');
            if (!Number.isSafeInteger(m.createdAt) || m.createdAt < 0 || m.createdAt > Date.now() + 60000) throw error('Invalid match time.');
            if (!['HOME', 'DRAW', 'AWAY', null].includes(m.pick) || !['GG', 'NG', null].includes(m.btts)) throw error('Invalid pick.');
            if (m.goals15 !== undefined && !['OVER', 'UNDER', null].includes(m.goals15)) throw error('Invalid Over/Under 1.5 pick.');
            if (!['UPCOMING', 'REPORTED'].includes(m.status)) throw error('Invalid status.');
            const score = typeof m.score === 'string' && /^\d{1,2}\s*-\s*\d{1,2}$/.test(m.score) ? m.score.replace(/\s/g, '') : null;
            const confidence = typeof m.confidence === 'number' && Number.isFinite(m.confidence) && m.confidence >= 0 && m.confidence <= 100 ? m.confidence : null;
            const selectedMarkets = m.selectedMarkets == null ? null : m.selectedMarkets;
            const roundId = m.roundId == null ? null : m.roundId;
            const bttsConfidence = m.bttsConfidence == null ? null : m.bttsConfidence;
            const over15Confidence = m.over15Confidence == null ? null : m.over15Confidence;
            const over25Confidence = m.over25Confidence == null ? null : m.over25Confidence;
            if (over25Confidence !== null && (typeof over25Confidence !== 'number' || !Number.isFinite(over25Confidence) || over25Confidence < 0 || over25Confidence > 100)) throw error('Invalid Over 2.5 confidence.');
            if (over15Confidence !== null && (typeof over15Confidence !== "number" || !Number.isFinite(over15Confidence) || over15Confidence < 0 || over15Confidence > 100)) throw error("Invalid Over 1.5 confidence.");
            const winOdds = m.winOdds == null ? null : m.winOdds;
            // 'odds': the Win pick was chosen from the match odds; older picks came from the trained model.
            const winRule = m.winRule == null ? null : m.winRule;
            if (winRule !== null && winRule !== 'odds') throw error('Invalid winner rule.');
            if (bttsConfidence !== null && (typeof bttsConfidence !== 'number' || !Number.isFinite(bttsConfidence) || bttsConfidence < 0 || bttsConfidence > 100)) throw error('Invalid BTTS confidence.');
            if (winOdds !== null && (typeof winOdds !== 'number' || !Number.isFinite(winOdds) || winOdds <= 1 || winOdds > 10000)) throw error('Invalid winner odds.');
            // The bookmaker's prices when the round was read. A missing or odd price is left out, never a reason to refuse the feed.
            const prices = {};
            for (const key of PRICED) {
                const value = m.prices?.[key];
                if (typeof value === 'number' && Number.isFinite(value) && value > 1 && value <= 10000) prices[key] = value;
            }
            if (selectedMarkets !== null) {
                if (!Array.isArray(selectedMarkets) || selectedMarkets.length > HISTORY_MARKETS.length || new Set(selectedMarkets).size !== selectedMarkets.length || selectedMarkets.some(k => !HISTORY_MARKETS.includes(k)) || !/^[a-f0-9]{32}$/.test(roundId || '')) throw error('Invalid market shortlist.');
                if (selectedMarkets.includes('win') && (!(winOdds > 1.70) || confidence === null || !['HOME', 'AWAY'].includes(m.pick))) throw error('Winner shortlist requires a team winner, odds above 1.70 and model confidence.');
                if (selectedMarkets.includes('gg') && (m.btts !== 'GG' || bttsConfidence === null)) throw error('Invalid GG selection.');
                if (selectedMarkets.includes('ng') && (m.btts !== 'NG' || bttsConfidence === null)) throw error('Invalid NG selection.');
                if (selectedMarkets.includes('over')) {
                    const dedicated = over15Confidence !== null && over15Confidence >= 60 && m.goals15 === 'OVER';
                    const legacy = over15Confidence === null && m.goals15 == null && m.btts === 'GG' && bttsConfidence !== null && bttsConfidence >= 60;
                    if (!dedicated && !legacy) throw error('Over shortlist requires qualifying market confidence.');
                }
                if (selectedMarkets.includes('over25') && !(over25Confidence !== null && over25Confidence >= OVER25_MIN_CONFIDENCE)) throw error('Over 2.5 shortlist requires model confidence of at least 50%.');
                if (selectedMarkets.includes('under') && (m.goals15 !== 'UNDER' || over15Confidence === null)) throw error('Under shortlist requires an UNDER call with a market confidence.');
            }
            return { id, home: m.home.trim(), away: m.away.trim(), week: m.week.trim(), createdAt: m.createdAt, pick: m.pick, goals15: m.goals15 ?? null, btts: m.btts, confidence, bttsConfidence, over15Confidence, over25Confidence, winOdds, winRule, ...(Object.keys(prices).length ? { prices } : {}), selectedMarkets, roundId, status: m.status, score: m.status === 'REPORTED' ? score : null };
        });
        db.exec('BEGIN IMMEDIATE');
        try {
            const historyStart = db.prepare('SELECT started_at FROM site_virtual_history_epoch WHERE id=1').get()?.started_at || 0;
            for (const row of rows) {
                if (row.createdAt < historyStart) continue;
                const old = db.prepare('SELECT payload FROM site_virtual_matches WHERE id=?').get(row.id);
                if (old) {
                    const saved = JSON.parse(old.payload);
                    if (saved.home !== row.home || saved.away !== row.away || saved.createdAt !== row.createdAt) throw error('Match identity changed. Use a new source ID after replacing the source database.', 409);
                    // Picks are immutable once published; later snapshots can update scores only.
                    // Prices are filled in once for matches saved before the feed carried them.
                    if (!saved.prices && row.prices) saved.prices = row.prices;
                    if (row.status === 'REPORTED') { saved.status = row.status; saved.score = row.score; }
                    db.prepare('UPDATE site_virtual_matches SET payload=? WHERE id=?').run(JSON.stringify(saved), row.id);
                } else db.prepare('INSERT INTO site_virtual_matches VALUES (?,?,?)').run(row.id, row.createdAt, JSON.stringify(row));
            }
            // Validate against saved selections too, preventing extra picks in later snapshots.
            // Only the rounds this snapshot can touch are checked; older rounds are settled history.
            const counts = new Map();
            const checkFrom = rows.reduce((earliest, row) => Math.min(earliest, row.createdAt), Date.now()) - 6 * 60 * 60 * 1000;
            for (const entry of db.prepare('SELECT payload FROM site_virtual_matches WHERE created_at >= ?').all(checkFrom)) {
                const match = JSON.parse(entry.payload);
                if (!match.selectedMarkets) continue;
                const source = match.id.split(':')[0];
                for (const market of match.selectedMarkets) {
                    const key = `${source}:${match.roundId}:${market}`;
                    const count = (counts.get(key) || 0) + 1;
                    if (count > (market === 'over' ? 2 : 1)) throw error('Too many selected picks for this round.');
                    counts.set(key, count);
                }
            }
            db.prepare('INSERT INTO site_virtual_feed VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET accepted_at=excluded.accepted_at, source_at=excluded.source_at').run(Number(timestamp), input.sourceAt);
            const rates = cleanRates(input.rates);
            if (rates) db.prepare('INSERT INTO site_virtual_rates VALUES (1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').run(JSON.stringify(rates));
            db.prepare('DELETE FROM site_virtual_matches WHERE created_at < ?').run(Date.now() - HISTORY_RETENTION_MS);
            const boundary = db.prepare('SELECT created_at FROM site_virtual_matches ORDER BY created_at DESC, id DESC LIMIT 1 OFFSET ?').get(RECENT_MATCHES);
            if (boundary) db.prepare(`DELETE FROM site_virtual_matches WHERE created_at < ? AND NOT (${SELECTED})`).run(boundary.created_at);
            historyCache.clear();
            db.exec('COMMIT');
        } catch (e) { db.exec('ROLLBACK'); throw e; }
        return { ok: true, received: rows.length };
    }
    function view() {
        const historyStart = db.prepare('SELECT started_at FROM site_virtual_history_epoch WHERE id=1').get()?.started_at || 0;
        const feed = db.prepare('SELECT * FROM site_virtual_feed WHERE id=1').get();
        const stale = !feed || Date.now() - feed.accepted_at > 120000 || Date.now() - feed.source_at > 180000;
        const matches = db.prepare('SELECT payload FROM site_virtual_matches WHERE created_at >= ? ORDER BY created_at DESC, id DESC LIMIT 200').all(historyStart).map(row => {
            const m = JSON.parse(row.payload);
            const expired = m.status === 'UPCOMING' && (stale || Date.now() - m.createdAt > 180000);
            return { ...m, status: expired ? 'EXPIRED' : m.status };
        });
        return { updatedAt: feed?.accepted_at || null, sourceAt: feed?.source_at || null, historyStart: historyStart || null, stale, rates: JSON.parse(db.prepare('SELECT payload FROM site_virtual_rates WHERE id=1').get()?.payload || 'null'), matches };
    }
    function settle(match, market) {
        const score = typeof match.score === 'string' ? match.score.match(/^(\d{1,2})-(\d{1,2})$/) : null;
        if (!score) return 'NO SCORE';
        const home = Number(score[1]), away = Number(score[2]);
        if (market === 'win') return match.pick === (home > away ? 'HOME' : home < away ? 'AWAY' : 'DRAW') ? 'WIN' : 'LOSS';
        if (market === 'over') return home + away >= 2 ? 'WIN' : 'LOSS';
        if (market === 'over25') return home + away >= 3 ? 'WIN' : 'LOSS';
        if (market === 'under') return home + away <= 1 ? 'WIN' : 'LOSS';
        return match.btts === (home > 0 && away > 0 ? 'GG' : 'NG') ? 'WIN' : 'LOSS';
    }
    // The bookmaker's odds for this pick, or null when no price was saved.
    const oddsOf = (match, market) => (market === 'win' ? match.winOdds : match.prices?.[market]) ?? null;
    function pickText(match, market) {
        if (market === 'win') return match.pick === 'HOME' ? `Home · ${match.home}` : match.pick === 'AWAY' ? `Away · ${match.away}` : null;
        if (market === 'over') return match.goals15 === 'OVER' ? 'Over 1.5 goals' : match.goals15 == null && match.btts === 'GG' ? 'Over 1.5 goals · GG signal' : null;
        if (market === 'over25') return 'Over 2.5 goals';
        if (market === 'under') return match.goals15 === 'UNDER' ? 'Under 1.5 goals' : null;
        if (market === 'gg') return match.btts === 'GG' ? 'Yes · GG' : null;
        return match.btts === 'NG' ? 'No · NG' : null;
    }
    // Results archive: every published pick with a reported score inside the requested
    // window. Totals and streaks cover the whole window; only the round list is capped.
    function history(query = {}) {
        const historyStart = db.prepare('SELECT started_at FROM site_virtual_history_epoch WHERE id=1').get()?.started_at || 0;
        const number = value => /^\d{1,15}$/.test(String(value ?? '')) ? Number(value) : null;
        const from = Math.max(number(query.from) ?? 0, historyStart);
        const to = number(query.to) ?? Number.MAX_SAFE_INTEGER;
        const week = typeof query.week === 'string' && query.week.length <= 100 ? query.week : '';
        const outcome = ['WIN', 'LOSS', 'INCOMPLETE'].includes(query.outcome) ? query.outcome : '';
        const cacheKey = JSON.stringify([from, to, week, outcome]);
        const cached = historyCache.get(cacheKey);
        if (cached && Date.now() - cached.at < 30000) return cached.value;

        const markets = Object.fromEntries(HISTORY_MARKETS.map(market => [market, new Map()]));
        const weeks = new Set();
        let oldest = null;
        const stored = db.prepare(`SELECT payload FROM site_virtual_matches WHERE created_at >= ? AND created_at <= ? AND ${SELECTED} ORDER BY created_at DESC, id DESC`).all(from, to);
        for (const entry of stored) {
            const match = JSON.parse(entry.payload);
            if (match.status !== 'REPORTED' || !match.roundId) continue;
            weeks.add(match.week);
            if (week && match.week !== week) continue;
            oldest = match.createdAt;
            for (const market of match.selectedMarkets) {
                const prediction = markets[market] && pickText(match, market);
                if (!prediction) continue;
                const key = `${match.id.split(':')[0]}:${match.roundId}`;
                if (!markets[market].has(key)) markets[market].set(key, { key, week: match.week, createdAt: match.createdAt, rows: [] });
                markets[market].get(key).rows.push({ id: match.id, home: match.home, away: match.away, createdAt: match.createdAt, prediction, odds: oddsOf(match, market), score: match.score, result: settle(match, market) });
            }
        }
        const summary = {};
        for (const market of HISTORY_MARKETS) {
            const rounds = [...markets[market].values()];
            let current = 0, worst = 0, wins = 0, losses = 0;
            for (const round of rounds) {
                const results = round.rows.map(row => row.result);
                round.outcome = results.length !== (market === 'over' ? 2 : 1) || results.includes('NO SCORE')
                    ? 'INCOMPLETE' : results.every(result => result === 'WIN') ? 'WIN' : 'LOSS';
            }
            for (let index = rounds.length - 1; index >= 0; index--) {
                if (rounds[index].outcome === 'LOSS') { current += 1; losses += 1; worst = Math.max(worst, current); }
                else { current = 0; if (rounds[index].outcome === 'WIN') wins += 1; }
            }
            const matching = outcome ? rounds.filter(round => round.outcome === outcome) : rounds;
            summary[market] = {
                wins, losses, current, worst, rounds: matching.length,
                picks: matching.reduce((total, round) => total + round.rows.length, 0),
                groups: matching.slice(0, HISTORY_ROUNDS_SHOWN)
            };
        }
        const sortedWeeks = [...weeks].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        const value = { historyStart: historyStart || null, oldest, roundsShown: HISTORY_ROUNDS_SHOWN, weeks: sortedWeeks, markets: summary };
        if (historyCache.size > 100) historyCache.clear();
        historyCache.set(cacheKey, { at: Date.now(), value });
        return value;
    }
    // Home page: each market's longest losing streak on every finished Nigerian day, averaged over the days.
    // Same rounds and streaks as the results archive. Today and days cut short (a full day has about 720
    // rounds) are left out; 13 days, because results are kept for 14.
    const DAY = 24 * 60 * 60 * 1000, NIGERIA = 60 * 60 * 1000;
    let averagesCache = null;
    function dailyAverages({ now = Date.now(), days = 13, leastRounds = 540 } = {}) {
        const today = Math.floor((now + NIGERIA) / DAY), historyStart = db.prepare('SELECT started_at FROM site_virtual_history_epoch WHERE id=1').get()?.started_at || 0;
        const key = `${today}:${historyStart}:${days}:${leastRounds}`;
        if (averagesCache?.key === key && now - averagesCache.at < NIGERIA) return averagesCache.value;
        const full = [];
        for (let day = today - 1; day >= today - days; day--) {
            const from = day * DAY - NIGERIA;
            if (from + DAY <= historyStart) break;
            const { markets } = history({ from, to: from + DAY - 1 });
            if (Math.max(...HISTORY_MARKETS.map(market => markets[market].wins + markets[market].losses)) >= leastRounds) full.push({ day: new Date(day * DAY).toISOString().slice(0, 10), markets });
        }
        const markets = {};
        for (const market of HISTORY_MARKETS) {
            const worst = full.map(item => item.markets[market]).filter(m => m.wins + m.losses).map(m => m.worst);
            if (worst.length) markets[market] = { average: Math.round(worst.reduce((sum, value) => sum + value, 0) / worst.length * 10) / 10, days: worst.length };
        }
        const value = { days: full.length, from: full.at(-1)?.day || null, to: full[0]?.day || null, markets };
        averagesCache = { key, at: now, value };
        return value;
    }
    // For the AI assistant: the newest open round's published picks and each market's record over
    // the stored results (up to the last 14 days). Only published (frozen) picks; nothing is made up.
    const MARKET_NAMES = { win: 'Win', over: 'Over 1.5', over25: 'Over 2.5', under: 'Under 1.5', gg: 'GG', ng: 'NG' };
    function confidenceOf(match, market) {
        const value = market === 'win' ? match.confidence
            : market === 'over25' ? match.over25Confidence
            : market === 'under' ? (Number.isFinite(match.over15Confidence) ? 100 - match.over15Confidence : null)
            : market === 'over' && match.goals15 != null ? match.over15Confidence : match.bttsConfidence;
        return Number.isFinite(value) ? Math.round(value) : null;
    }
    // markets: the market keys the member picked (win, over, over25, under, gg, ng); empty = all.
    // PLAY / WAIT for football. Backtests on the saved picks (scripts/vf-pick-backtest.js, about 9,400
    // rounds a market):
    //  - 11 December 2026: higher confidence won more in both halves of the history: Win 54%+
    //    (52.7% vs 44.6%), Over 2.5 60%+ (62.9% vs 57.3%), GG 58%+ (58.5% vs 56.0%).
    //  - 13 December 2026, added at the owner's request although the test could not tell them from
    //    chance: Over 1.5 when both picks are at 79%+ (62.6% vs 61.1%, strength 1.44), and Under 1.5
    //    after an Under 1.5 round that won (30.0% vs about 27.9%; confidence made no difference).
    // NG has no call. A round is judged as a member bets it: Over 1.5 is two picks that must both win.
    //  - 25 December 2026: Win picks chosen from the match odds instead of the model (virtual repository,
    //    price_picks.py) won 52% against 48% on 5,388 unseen rounds, and play at 52%+ (55.1% vs 49.7%).
    //    Win figures use only those rounds once there are any, so the two kinds of pick never mix.
    const CALL_FROM = { win: 54, over: 79, over25: 60, gg: 58 };
    const WIN_ODDS_FROM = 52;
    const cutOff = (market, byOdds) => market === 'win' && byOdds ? WIN_ODDS_FROM : CALL_FROM[market];
    const AFTER_WIN = { under: true };
    const RULE_MARKETS = ['win', 'over', 'over25', 'under', 'gg'];
    const NO_CALL = { ng: "confidence doesn't change the results here" };
    const CALL_MIN_ROUNDS = 50;
    // Settled rounds of each rule market since `since`, oldest first, one entry per round.
    function ruleRounds(since) {
        const maps = Object.fromEntries(RULE_MARKETS.map(m => [m, new Map()]));
        for (const { payload } of db.prepare(`SELECT payload FROM site_virtual_matches WHERE created_at >= ? AND ${SELECTED} ORDER BY created_at, id`).all(since)) {
            const match = JSON.parse(payload);
            if (match.status !== 'REPORTED' || !match.roundId) continue;
            for (const market of match.selectedMarkets) {
                if (!maps[market] || !pickText(match, market)) continue;
                const key = `${match.id.split(':')[0]}:${match.roundId}`;
                if (!maps[market].has(key)) maps[market].set(key, { at: match.createdAt, picks: [] });
                maps[market].get(key).picks.push({ result: settle(match, market), conf: confidenceOf(match, market), odds: match.winOdds, byOdds: match.winRule === 'odds' });
            }
        }
        const settled = Object.fromEntries(RULE_MARKETS.map(market => [market, [...maps[market].values()]
            .filter(r => r.picks.length === (market === 'over' ? 2 : 1) && !r.picks.some(p => p.result === 'NO SCORE'))
            .map(r => ({ at: r.at, won: r.picks.every(p => p.result === 'WIN'),
                conf: r.picks.some(p => p.conf === null) ? null : Math.min(...r.picks.map(p => p.conf)), odds: r.picks[0].odds, byOdds: r.picks[0].byOdds }))
            .sort((a, b) => a.at - b.at)]));
        if (settled.win.some(r => r.byOdds)) settled.win = settled.win.filter(r => r.byOdds);
        return settled;
    }
    // Which side of its rule a round falls on, or null when the rule can't say.
    function sideOf(market, round, previous) {
        if (AFTER_WIN[market]) return previous ? (previous.won ? 'play' : 'wait') : null;
        return round.conf === null ? null : round.conf >= cutOff(market, round.byOdds) ? 'play' : 'wait';
    }
    function tally(market, list) {
        const sides = { play: { n: 0, w: 0, paid: 0, priced: 0, run: 0, worst: 0 }, wait: { n: 0, w: 0, paid: 0, priced: 0, run: 0, worst: 0 } };
        list.forEach((round, index) => {
            const name = sideOf(market, round, list[index - 1]);
            if (!name) return;
            const side = sides[name];
            side.n += 1; if (round.won) side.w += 1;
            side.run = round.won ? 0 : side.run + 1; side.worst = Math.max(side.worst, side.run);
            if (market === 'win' && round.odds > 1) { side.priced += 1; if (round.won) side.paid += round.odds; }
        });
        return sides;
    }
    const ruleOf = (market, byOdds) => AFTER_WIN[market] ? { rule: 'after a win' } : { playFrom: cutOff(market, byOdds) };
    // How the PLAY and WAIT sides of each rule did on the saved results, recalculated at most once a minute.
    let callCache = null;
    function callStats() {
        if (callCache && Date.now() - callCache.at < 60000) return callCache;
        const historyStart = db.prepare('SELECT started_at FROM site_virtual_history_epoch WHERE id=1').get()?.started_at || 0;
        const rounds = ruleRounds(historyStart), value = {};
        for (const market of RULE_MARKETS) {
            const { play, wait } = tally(market, rounds[market]);
            const summary = s => ({ rounds: s.n, winRate: s.n ? Math.round(s.w / s.n * 1000) / 1000 : null,
                ...(market === 'win' ? { returnPer100: s.priced ? Math.round(s.paid / s.priced * 100) : null } : {}) });
            value[market] = { ...ruleOf(market, rounds[market][0]?.byOdds), play: summary(play), wait: summary(wait) };
        }
        const last = rounds.under[rounds.under.length - 1];
        callCache = { at: Date.now(), value, winByOdds: Boolean(rounds.win[0]?.byOdds), lastUnderWon: last ? last.won : null };
        return callCache;
    }
    // For the public record page: each rule on rounds that settled after it was chosen (from 00:00
    // Lagos time the day after its backtest), apart from the backtest itself. Only the later rounds
    // test a rule; the backtest figures are fixed and shown for comparison.
    const DEC12 = Date.UTC(2026, 11, 11, 23, 0), DEC14 = Date.UTC(2026, 11, 13, 23, 0);
    const RULES_FROM = { win: DEC12, over25: DEC12, gg: DEC12, over: DEC14, under: DEC14 };
    const BACKTEST = {
        win: { date: '2026-12-11', play: 0.527, wait: 0.446 }, over25: { date: '2026-12-11', play: 0.629, wait: 0.573 }, gg: { date: '2026-12-11', play: 0.585, wait: 0.560 },
        over: { date: '2026-12-13', play: 0.626, wait: 0.611, couldBeChance: true }, under: { date: '2026-12-13', play: 0.300, wait: 0.279, couldBeChance: true }
    };
    const WIN_ODDS_BACKTEST = { date: '2026-12-25', play: 0.551, wait: 0.497 };
    let recordCache = null;
    function callRecord() {
        if (recordCache && Date.now() - recordCache.at < 60000) return recordCache.value;
        const earliest = Math.min(...Object.values(RULES_FROM));
        const all = ruleRounds(earliest);
        // After the history is cleared, a rule is counted from the fresh start, not from its first day.
        const historyStart = db.prepare('SELECT started_at FROM site_virtual_history_epoch WHERE id=1').get()?.started_at || 0;
        let first = null, last = null;
        const markets = RULE_MARKETS.map(market => {
            const list = all[market].filter(r => r.at >= RULES_FROM[market]);
            const { play, wait } = tally(market, list);
            const byOdds = market === 'win' && Boolean(list[0]?.byOdds);
            if (list.length) { first = first === null ? list[0].at : Math.min(first, list[0].at); last = last === null ? list.at(-1).at : Math.max(last, list.at(-1).at); }
            const sum = x => ({ rounds: x.n, wins: x.w, worstLosingRun: x.worst, losingRunNow: x.run, winRate: x.n ? Math.round(x.w / x.n * 1000) / 1000 : null,
                ...(market === 'win' ? { returnPer100: x.priced ? Math.round(x.paid / x.priced * 100) : null } : {}) });
            // Two-proportion test: is the PLAY side ahead of the WAIT side by more than chance would give?
            const pooled = (play.w + wait.w) / ((play.n + wait.n) || 1);
            const spread = Math.sqrt(pooled * (1 - pooled) * (1 / (play.n || 1) + 1 / (wait.n || 1)));
            const z = play.n && wait.n && spread > 0 ? (play.w / play.n - wait.w / wait.n) / spread : 0;
            const verdict = play.n < 30 || wait.n < 30 ? { key: 'few', text: 'Too few rounds since the rule started to judge yet' }
                : z >= 1.96 ? { key: 'above', text: 'PLAY picks are winning more than WAIT picks' }
                : z <= -1.96 ? { key: 'below', text: 'PLAY picks are winning less than WAIT picks' }
                : { key: 'same', text: 'PLAY and WAIT picks are about the same so far' };
            return { market, name: MARKET_NAMES[market], ...ruleOf(market, byOdds), rulesFrom: new Date(byOdds ? list[0].at : Math.max(RULES_FROM[market], historyStart)).toISOString(),
                play: sum(play), wait: sum(wait), z: Math.round(z * 100) / 100, verdict, backtest: byOdds ? WIN_ODDS_BACKTEST : BACKTEST[market] };
        });
        const value = { rulesFrom: new Date(earliest).toISOString(), from: first ? new Date(first).toISOString() : null, to: last ? new Date(last).toISOString() : null, markets };
        recordCache = { at: Date.now(), value };
        return value;
    }
    const p = r => `${(r * 100).toFixed(1)}%`;
    function callFor(market, conf, stats, byOdds = false) {
        if (NO_CALL[market]) return { call: null, why: NO_CALL[market] };
        if (market === 'win' && byOdds !== stats.winByOdds) return { call: null, why: 'not enough settled results yet for PLAY / WAIT' };
        const s = stats.value[market];
        if (!s) return { call: null, why: null };
        if (s.play.rounds < CALL_MIN_ROUNDS || s.wait.rounds < CALL_MIN_ROUNDS) return { call: null, why: 'not enough settled results yet for PLAY / WAIT' };
        if (AFTER_WIN[market]) {
            if (stats.lastUnderWon === null) return { call: null, why: 'no settled Under 1.5 round yet' };
            return { call: stats.lastUnderWon ? 'PLAY' : 'WAIT',
                why: `the last Under 1.5 round ${stats.lastUnderWon ? 'won' : 'lost'}; after a win the next round won ${p(s.play.winRate)} vs ${p(s.wait.winRate)} after a loss` };
        }
        if (conf === null) return { call: null, why: 'no confidence for this pick' };
        const money = market === 'win' && s.play.returnPer100 !== null ? `; ₦100 on each PLAY pick returned ₦${s.play.returnPer100}` : '';
        const both = market === 'over' ? ' (both picks)' : '';
        return { call: conf >= s.playFrom ? 'PLAY' : 'WAIT',
            why: `${Math.round(conf)}% confidence${both}; picks at ${s.playFrom}%+ won ${p(s.play.winRate)} vs ${p(s.wait.winRate)} below${money}` };
    }
    function assistantFacts(now = Date.now(), markets = []) {
        const wanted = HISTORY_MARKETS.filter(market => !markets.length || markets.includes(market));
        const live = view();
        const open = live.matches.filter(m => m.status === 'UPCOMING' && m.roundId && Array.isArray(m.selectedMarkets) && m.selectedMarkets.length);
        const newest = open[0];
        const round = newest ? open.filter(m => m.roundId === newest.roundId && m.id.split(':')[0] === newest.id.split(':')[0]) : [];
        const picks = [];
        const stats = callStats();
        // Over 1.5 is two picks bet together: its call follows the lower of the two confidences.
        const overConfs = round.filter(m => m.selectedMarkets.includes('over') && pickText(m, 'over')).map(m => confidenceOf(m, 'over'));
        const overRound = overConfs.length === 2 && !overConfs.includes(null) ? Math.min(...overConfs) : null;
        for (const match of round) for (const market of match.selectedMarkets) {
            const pick = wanted.includes(market) && pickText(match, market);
            const confidence = confidenceOf(match, market);
            const ruleConfidence = market === 'over' ? overRound : confidence;
            if (pick) picks.push({ market: MARKET_NAMES[market], match: `${match.home} v ${match.away}`, pick, confidence,
                ...(market === 'win' && Number.isFinite(match.winOdds) ? { odds: match.winOdds } : {}), ...callFor(market, ruleConfidence, stats, match.winRule === 'odds') });
        }
        const past = history();
        const record = {};
        for (const market of wanted) {
            const s = past.markets[market], settled = s.wins + s.losses;
            record[MARKET_NAMES[market]] = { rounds: settled, wins: s.wins, losses: s.losses, winRate: settled ? Math.round(s.wins / settled * 100) / 100 : null,
                currentLosingRun: s.current, worstLosingRun: s.worst,
                last10NewestFirst: s.groups.slice(0, 10).map(g => g.outcome === 'WIN' ? 'W' : g.outcome === 'LOSS' ? 'L' : '-').join('') };
        }
        return {
            feed: live.stale ? 'not updating right now' : 'live',
            round: newest ? { id: `${newest.id.split(':')[0]}:${newest.roundId}`, week: newest.week, publishedSecondsAgo: Math.max(0, Math.round((now - newest.createdAt) / 1000)) } : null,
            picks,
            record,
            playWaitRules: Object.fromEntries(Object.entries(stats.value).filter(([m]) => wanted.includes(m)).map(([m, v]) => [MARKET_NAMES[m], v])),
            recordFrom: past.oldest ? new Date(past.oldest + 3600000).toISOString().slice(0, 16).replace('T', ' ') : null
        };
    }
    return { ingest, view, history, dailyAverages, assistantFacts, callRecord, MARKETS: HISTORY_MARKETS };
}
module.exports = { createVirtualFootball };

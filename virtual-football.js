'use strict';
const crypto = require('crypto');
function createVirtualFootball(db) {
    db.exec(`CREATE TABLE IF NOT EXISTS site_virtual_matches (
        id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, payload TEXT NOT NULL
    ); CREATE TABLE IF NOT EXISTS site_virtual_feed (id INTEGER PRIMARY KEY CHECK(id=1), accepted_at INTEGER NOT NULL, source_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS site_virtual_history_epoch (id INTEGER PRIMARY KEY CHECK(id=1), started_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS site_virtual_matches_created ON site_virtual_matches (created_at DESC, id DESC);`);
    const error = (message, status = 400) => Object.assign(new Error(message), { status });
    // Every match of the newest rounds is kept for the live page. Older rows are kept only
    // when they carry a published pick, so the results archive can reach back this far.
    const RECENT_MATCHES = 5000;
    const HISTORY_RETENTION_MS = 14 * 24 * 60 * 60 * 1000;
    const HISTORY_ROUNDS_SHOWN = 200;
    const HISTORY_MARKETS = ['over', 'over25', 'under', 'gg', 'ng', 'win'];
    // Over 2.5 is one match per round, published only at this model confidence or higher.
    const OVER25_MIN_CONFIDENCE = 50;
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
            if (bttsConfidence !== null && (typeof bttsConfidence !== 'number' || !Number.isFinite(bttsConfidence) || bttsConfidence < 0 || bttsConfidence > 100)) throw error('Invalid BTTS confidence.');
            if (winOdds !== null && (typeof winOdds !== 'number' || !Number.isFinite(winOdds) || winOdds <= 1 || winOdds > 10000)) throw error('Invalid winner odds.');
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
            return { id, home: m.home.trim(), away: m.away.trim(), week: m.week.trim(), createdAt: m.createdAt, pick: m.pick, goals15: m.goals15 ?? null, btts: m.btts, confidence, bttsConfidence, over15Confidence, over25Confidence, winOdds, selectedMarkets, roundId, status: m.status, score: m.status === 'REPORTED' ? score : null };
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
        return { updatedAt: feed?.accepted_at || null, sourceAt: feed?.source_at || null, historyStart: historyStart || null, stale, matches };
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
                markets[market].get(key).rows.push({ id: match.id, home: match.home, away: match.away, createdAt: match.createdAt, prediction, score: match.score, result: settle(match, market) });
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
    // PLAY / WAIT for football, only where a backtest on the saved picks (scripts/vf-pick-backtest.js,
    // 11 December 2026, about 9,400 rounds a market) found that higher model confidence won more
    // often in both halves of the history: Win 54%+ (52.7% vs 44.6%), Over 2.5 60%+ (62.9% vs 57.3%),
    // GG 58%+ (58.5% vs 56.0%). Over 1.5, NG and Under 1.5 showed no reliable difference, so no call.
    const CALL_FROM = { win: 54, over25: 60, gg: 58 };
    const NO_CALL = { over: "confidence doesn't change the results here", ng: "confidence doesn't change the results here", under: 'no PLAY / WAIT: this market loses most rounds' };
    const CALL_MIN_ROUNDS = 50;
    // How the PLAY and WAIT sides of each rule did on the saved results, recalculated at most once a minute.
    let callCache = null;
    function callStats() {
        if (callCache && Date.now() - callCache.at < 60000) return callCache.value;
        const historyStart = db.prepare('SELECT started_at FROM site_virtual_history_epoch WHERE id=1').get()?.started_at || 0;
        const sides = Object.fromEntries(Object.keys(CALL_FROM).map(m => [m, { play: { n: 0, w: 0, paid: 0, priced: 0 }, wait: { n: 0, w: 0, paid: 0, priced: 0 } }]));
        for (const { payload } of db.prepare(`SELECT payload FROM site_virtual_matches WHERE created_at >= ? AND ${SELECTED}`).all(historyStart)) {
            const match = JSON.parse(payload);
            if (match.status !== 'REPORTED' || !match.roundId) continue;
            for (const market of match.selectedMarkets) {
                if (!sides[market] || !pickText(match, market)) continue;
                const conf = confidenceOf(match, market), result = settle(match, market);
                if (conf === null || result === 'NO SCORE') continue;
                const side = sides[market][conf >= CALL_FROM[market] ? 'play' : 'wait'];
                side.n += 1; if (result === 'WIN') side.w += 1;
                if (market === 'win' && match.winOdds > 1) { side.priced += 1; if (result === 'WIN') side.paid += match.winOdds; }
            }
        }
        const value = {};
        for (const [market, { play, wait }] of Object.entries(sides)) {
            const summary = s => ({ rounds: s.n, winRate: s.n ? Math.round(s.w / s.n * 1000) / 1000 : null,
                ...(market === 'win' ? { returnPer100: s.priced ? Math.round(s.paid / s.priced * 100) : null } : {}) });
            value[market] = { playFrom: CALL_FROM[market], play: summary(play), wait: summary(wait) };
        }
        callCache = { at: Date.now(), value };
        return value;
    }
    // For the public record page: the PLAY / WAIT rules on rounds that settled after the rules were
    // chosen (from 00:00 Lagos time, 12 December 2026), apart from the backtest they were chosen on.
    // Only the later rounds test the rules; the backtest figures are fixed and shown for comparison.
    const RULES_FROM = Date.UTC(2026, 11, 11, 23, 0);
    const BACKTEST = { date: "2026-12-11", win: { play: 0.527, wait: 0.446 }, over25: { play: 0.629, wait: 0.573 }, gg: { play: 0.585, wait: 0.560 } };
    let recordCache = null;
    function callRecord() {
        if (recordCache && Date.now() - recordCache.at < 60000) return recordCache.value;
        const sides = Object.fromEntries(Object.keys(CALL_FROM).map(m => [m, { play: { n: 0, w: 0, paid: 0, priced: 0, run: 0, worst: 0 }, wait: { n: 0, w: 0, paid: 0, priced: 0, run: 0, worst: 0 } }]));
        let first = null, last = null;
        for (const { payload, created_at: at } of db.prepare(`SELECT payload, created_at FROM site_virtual_matches WHERE created_at >= ? AND ${SELECTED} ORDER BY created_at, id`).all(RULES_FROM)) {
            const match = JSON.parse(payload);
            if (match.status !== "REPORTED" || !match.roundId) continue;
            for (const market of match.selectedMarkets) {
                if (!sides[market] || !pickText(match, market)) continue;
                const conf = confidenceOf(match, market), result = settle(match, market);
                if (conf === null || result === "NO SCORE") continue;
                const side = sides[market][conf >= CALL_FROM[market] ? "play" : "wait"];
                side.n += 1; if (result === "WIN") side.w += 1;
                side.run = result === "WIN" ? 0 : side.run + 1; side.worst = Math.max(side.worst, side.run);
                if (market === "win" && match.winOdds > 1) { side.priced += 1; if (result === "WIN") side.paid += match.winOdds; }
                first = first === null ? at : Math.min(first, at); last = last === null ? at : Math.max(last, at);
            }
        }
        const markets = Object.entries(sides).map(([market, { play, wait }]) => {
            const sum = x => ({ rounds: x.n, wins: x.w, worstLosingRun: x.worst, losingRunNow: x.run, winRate: x.n ? Math.round(x.w / x.n * 1000) / 1000 : null,
                ...(market === "win" ? { returnPer100: x.priced ? Math.round(x.paid / x.priced * 100) : null } : {}) });
            // Two-proportion test: is the PLAY side ahead of the WAIT side by more than chance would give?
            const pooled = (play.w + wait.w) / ((play.n + wait.n) || 1);
            const spread = Math.sqrt(pooled * (1 - pooled) * (1 / (play.n || 1) + 1 / (wait.n || 1)));
            const z = play.n && wait.n && spread > 0 ? (play.w / play.n - wait.w / wait.n) / spread : 0;
            const verdict = play.n < 30 || wait.n < 30 ? { key: "few", text: "Too few rounds since the rule started to judge yet" }
                : z >= 1.96 ? { key: "above", text: "PLAY picks are winning more than WAIT picks" }
                : z <= -1.96 ? { key: "below", text: "PLAY picks are winning less than WAIT picks" }
                : { key: "same", text: "PLAY and WAIT picks are about the same so far" };
            return { market, name: MARKET_NAMES[market], playFrom: CALL_FROM[market], play: sum(play), wait: sum(wait), z: Math.round(z * 100) / 100, verdict, backtest: BACKTEST[market] };
        });
        const value = { rulesFrom: new Date(RULES_FROM).toISOString(), backtestDate: BACKTEST.date, from: first ? new Date(first).toISOString() : null, to: last ? new Date(last).toISOString() : null, markets };
        recordCache = { at: Date.now(), value };
        return value;
    }
    function callFor(market, conf, stats) {
        if (!CALL_FROM[market]) return { call: null, why: NO_CALL[market] || null };
        const s = stats[market];
        if (conf === null) return { call: null, why: 'no confidence for this pick' };
        if (s.play.rounds < CALL_MIN_ROUNDS || s.wait.rounds < CALL_MIN_ROUNDS) return { call: null, why: 'not enough settled results yet for PLAY / WAIT' };
        const p = r => `${(r * 100).toFixed(1)}%`;
        const money = market === 'win' && s.play.returnPer100 !== null ? `; ₦100 on each PLAY pick returned ₦${s.play.returnPer100}` : '';
        return { call: conf >= s.playFrom ? 'PLAY' : 'WAIT',
            why: `${Math.round(conf)}% confidence; picks at ${s.playFrom}%+ won ${p(s.play.winRate)} vs ${p(s.wait.winRate)} below${money}` };
    }
    function assistantFacts(now = Date.now(), markets = []) {
        const wanted = HISTORY_MARKETS.filter(market => !markets.length || markets.includes(market));
        const live = view();
        const open = live.matches.filter(m => m.status === 'UPCOMING' && m.roundId && Array.isArray(m.selectedMarkets) && m.selectedMarkets.length);
        const newest = open[0];
        const round = newest ? open.filter(m => m.roundId === newest.roundId && m.id.split(':')[0] === newest.id.split(':')[0]) : [];
        const picks = [];
        const stats = callStats();
        for (const match of round) for (const market of match.selectedMarkets) {
            const pick = wanted.includes(market) && pickText(match, market);
            const confidence = confidenceOf(match, market);
            if (pick) picks.push({ market: MARKET_NAMES[market], match: `${match.home} v ${match.away}`, pick, confidence,
                ...(market === 'win' && Number.isFinite(match.winOdds) ? { odds: match.winOdds } : {}), ...callFor(market, confidence, stats) });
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
            playWaitRules: Object.fromEntries(Object.entries(stats).filter(([m]) => wanted.includes(m)).map(([m, v]) => [MARKET_NAMES[m], v])),
            recordFrom: past.oldest ? new Date(past.oldest + 3600000).toISOString().slice(0, 16).replace('T', ' ') : null
        };
    }
    return { ingest, view, history, assistantFacts, callRecord, MARKETS: HISTORY_MARKETS };
}
module.exports = { createVirtualFootball };

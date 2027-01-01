'use strict';
// Real basketball: games and scores from BALLDONTLIE, our own picks and combinations.
// Its free plan covers the NBA. EuroLeague games need its paid plan; until the key includes
// them the league stays hidden and is tried again once a day.
const { createFootballTickets } = require('./football-tickets');
const { fitRatings, estimateGame, pickWon } = require('./basketball-model');

const HOUR = 3600000, DAY = 24 * HOUR;
const LEAGUES = [
    { code: 'NBA', name: 'NBA', path: '/v1/games' },
    { code: 'EL', name: 'EuroLeague', path: '/euroleague/v1/games' }
];
const SIZES = [3, 5];
const CALL_SPACING = 15000;      // the free plan allows five calls a minute
const REFRESH = 30 * 60000;
const PICK_AHEAD = 36 * HOUR;    // picks are saved late enough to know the teams' latest results
const CUTOFF = 15 * 60000;       // and never in the last minutes before a game
const SHOWN_AHEAD = 3 * DAY;

// The year a season starts in; both leagues start in autumn.
const seasonOf = now => { const d = new Date(now); return d.getUTCMonth() >= 7 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; };

function normalise(code, g) {
    if (!Number.isSafeInteger(g?.id) || !g.home_team?.id || !g.visitor_team?.id) return null;
    if (code === 'NBA' && (g.home_team.id > 30 || g.visitor_team.id > 30)) return null; // all-star and old teams
    const given = code === 'NBA' ? g.status_state || (g.postponed ? 'postponed' : /^final/i.test(g.status || '') ? 'final' : 'unknown') : g.status;
    const homePoints = g.home_team_score, awayPoints = g.visitor_team_score;
    const scored = Number.isInteger(homePoints) && Number.isInteger(awayPoints) && homePoints > 0 && awayPoints > 0 && homePoints !== awayPoints;
    const status = given === 'final' ? (scored ? 'FINAL' : 'LIVE') : given === 'scheduled' ? 'SCHEDULED'
        : ['postponed', 'canceled', 'cancelled', 'abandoned'].includes(given) ? 'OFF' : 'LIVE';
    // Some old finished games have a date but no time; a game still to come needs its real start.
    const kickoff = Date.parse(g.datetime || (status === 'FINAL' && g.date ? `${String(g.date).slice(0, 10)}T23:30:00Z` : ''));
    if (!Number.isFinite(kickoff) && status !== 'OFF') return null;
    const team = t => ({ id: t.id, name: String(t.full_name || t.name || '').slice(0, 60), nick: String(t.name || t.full_name || '').slice(0, 40), short: String(t.abbreviation || '').slice(0, 4).toUpperCase() });
    const home = team(g.home_team), away = team(g.visitor_team);
    return { id: `${code}:${g.id}`, league: code, kickoff: Number.isFinite(kickoff) ? new Date(kickoff).toISOString() : null, status,
        homeId: home.id, awayId: away.id, home: home.name, away: away.name, homeShort: home.short, awayShort: away.short, homeNick: home.nick, awayNick: away.nick,
        homePoints: status === 'FINAL' ? homePoints : null, awayPoints: status === 'FINAL' ? awayPoints : null };
}

const pickLabel = (pick, p, line) => ({ HOME: `${p.home} to win`, AWAY: `${p.away} to win`, OVER: `Over ${line} points`, UNDER: `Under ${line} points` })[pick];

function legResult(leg, pick) {
    if (!pick || pick.outcome === 'PENDING') return 'PENDING';
    if (pick.outcome === 'VOID') return 'VOID';
    const [home, away] = String(pick.score || '').split(' - ').map(Number);
    const won = pickWon(leg.outcome, home, away, leg.line);
    return won === null || !Number.isFinite(home) || !Number.isFinite(away) ? 'PENDING' : won ? 'WIN' : 'LOSS';
}

// The surest pick of every game still to come, at most one per game.
function buildCombinations(picks, now) {
    const { createHash } = require('crypto');
    const ranked = picks.filter(p => p.outcome === 'PENDING' && Date.parse(p.kickoff) > now + CUTOFF && p.generatedAt < Date.parse(p.kickoff)).map(p => {
        const best = p.winner.probability >= p.total.probability ? { market: 'Straight win', ...p.winner } : { market: 'Total points', ...p.total };
        return { id: p.id, home: p.home, away: p.away, homeId: p.homeId, awayId: p.awayId, homeShort: p.homeShort, awayShort: p.awayShort, kickoff: p.kickoff,
            league: LEAGUES.find(l => l.code === p.league).name, leagueCode: p.league, generatedAt: p.generatedAt, market: best.market,
            outcome: best.pick, line: best.line ?? null, label: pickLabel(best.pick, p, best.line), probability: best.probability };
    }).sort((a, b) => b.probability - a.probability || Date.parse(a.kickoff) - Date.parse(b.kickoff) || a.id.localeCompare(b.id));
    return SIZES.filter(size => ranked.length >= size).map(size => {
        const selections = ranked.slice(0, size);
        return { size, selections, fingerprint: createHash('sha256').update(JSON.stringify([size, selections])).digest('hex') };
    });
}

function createBasketballService(db) {
    db.exec(`CREATE TABLE IF NOT EXISTS basketball_games (id TEXT PRIMARY KEY, league TEXT NOT NULL, kickoff INTEGER NOT NULL, data TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS basketball_games_time ON basketball_games (league, kickoff);
        CREATE TABLE IF NOT EXISTS basketball_picks (id TEXT PRIMARY KEY, league TEXT NOT NULL, data TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS basketball_state (code TEXT PRIMARY KEY, data TEXT NOT NULL)`);
    const getState = code => JSON.parse(db.prepare('SELECT data FROM basketball_state WHERE code=?').get(code)?.data || '{}');
    const saveState = (code, change) => db.prepare('INSERT OR REPLACE INTO basketball_state VALUES (?, ?)').run(code, JSON.stringify({ ...getState(code), ...change }));
    const allPicks = () => db.prepare('SELECT data FROM basketball_picks').all().map(row => JSON.parse(row.data));
    const leaguePicks = code => db.prepare('SELECT data FROM basketball_picks WHERE league=?').all(code).map(row => JSON.parse(row.data));
    const savePick = pick => db.prepare('INSERT OR REPLACE INTO basketball_picks VALUES (?, ?, ?)').run(pick.id, pick.league, JSON.stringify(pick));
    const gameById = id => { const row = db.prepare('SELECT data FROM basketball_games WHERE id=?').get(id); return row && JSON.parse(row.data); };
    const gamesBetween = (code, from, to) => db.prepare('SELECT data FROM basketball_games WHERE league=? AND kickoff>=? AND kickoff<=? ORDER BY kickoff').all(code, from, to).map(row => JSON.parse(row.data));
    const saveGame = game => {
        const kickoff = game.kickoff || gameById(game.id)?.kickoff; // a postponed game may have lost its time
        if (kickoff) db.prepare('INSERT OR REPLACE INTO basketball_games VALUES (?, ?, ?, ?)').run(game.id, game.league, Date.parse(kickoff), JSON.stringify({ ...game, kickoff }));
    };
    const tickets = createFootballTickets(db, allPicks, { table: 'basketball_tickets', result: legResult, sizes: SIZES });
    const apiKey = process.env.BALLDONTLIE_API_KEY;
    const jobs = {}; // per league: the page of a refresh or season being read
    let busy = false, lastCall = 0, pausedUntil = 0, cache = new Map();

    async function fetchPage(league, query) {
        const response = await fetch(`https://api.balldontlie.io${league.path}?${query}`, { headers: { Authorization: apiKey }, signal: AbortSignal.timeout(20000), redirect: 'error' });
        if (!response.ok) {
            const failure = new Error(`HTTP ${response.status}`); failure.status = response.status;
            failure.wait = Math.min(HOUR, Math.max(60000, (Number(response.headers.get('retry-after')) || 0) * 1000));
            throw failure;
        }
        const payload = await response.json();
        if (!Array.isArray(payload.data)) throw new Error('unexpected response');
        return { games: payload.data.map(g => normalise(league.code, g)).filter(Boolean), next: payload.meta?.next_cursor || null };
    }

    // The next thing to read for a league: today's games every half hour, otherwise a season not read yet.
    function nextJob(code, now) {
        const state = getState(code);
        if (now < (state.retryAt || 0)) return null;
        if (jobs[code]) return jobs[code];
        const day = time => new Date(time).toISOString().slice(0, 10);
        if (now - (state.updatedAt || 0) >= REFRESH) {
            // Far enough back to finish games still waiting for a score, or missed while the site was off.
            const waiting = leaguePicks(code).filter(p => p.outcome === 'PENDING').map(p => Date.parse(p.kickoff));
            const from = Math.max(now - 60 * DAY, Math.min(now - 3 * DAY, (state.updatedAt || now) - DAY, ...waiting.map(t => t - DAY)));
            return { type: 'recent', cursor: null, query: { start_date: day(from), end_date: day(now + 8 * DAY) } };
        }
        const season = [seasonOf(now), seasonOf(now) - 1].find(year => !(state.seasons || []).includes(year));
        return season ? { type: 'season', season, cursor: null, query: { 'seasons[]': season } } : null;
    }

    function settle(code, now) {
        for (const pick of leaguePicks(code)) {
            const game = pick.outcome === 'VOID' ? null : gameById(pick.id);
            if (!game) continue;
            const before = JSON.stringify(pick), start = Date.parse(game.kickoff);
            const outcome = value => { pick.outcome = value; pick.winner.outcome = pick.total.outcome = value; };
            // Called off, moved to another day, or moved to before our pick was saved: the pick does not count.
            if (game.status === 'OFF' || Math.abs(start - Date.parse(pick.firstKickoff)) > DAY || start <= pick.generatedAt) outcome('VOID');
            else {
                pick.kickoff = game.kickoff;
                if (game.status === 'FINAL') {
                    const grade = part => (pickWon(part.pick, game.homePoints, game.awayPoints, part.line) ? 'WIN' : 'LOSS');
                    pick.winner.outcome = grade(pick.winner); pick.total.outcome = grade(pick.total);
                    pick.outcome = 'SETTLED'; pick.score = `${game.homePoints} - ${game.awayPoints}`; pick.settledAt = pick.settledAt || now;
                }
            }
            if (JSON.stringify(pick) !== before) savePick(pick);
        }
    }

    function makePicks(code, now) {
        const state = getState(code), season = seasonOf(now);
        // Without the full seasons the ratings would be guesses, and a saved pick never changes.
        if (![season, season - 1].every(year => (state.seasons || []).includes(year))) return;
        const saved = new Set(db.prepare('SELECT id FROM basketball_picks WHERE league=?').all(code).map(row => row.id));
        const open = gamesBetween(code, now + CUTOFF, now + PICK_AHEAD).filter(g => g.status === 'SCHEDULED' && !saved.has(g.id));
        if (!open.length) return;
        const model = fitRatings(gamesBetween(code, 0, now).filter(g => g.status === 'FINAL'), now, code);
        for (const game of open) {
            const estimate = estimateGame(game, model);
            if (estimate) savePick({ ...game, ...estimate, firstKickoff: game.kickoff, generatedAt: now, outcome: 'PENDING', score: null });
        }
    }

    function publishCombinations(now) {
        // Wait until every league in use is up to date, and never mix in a feed that stopped.
        const used = LEAGUES.map(l => ({ code: l.code, state: getState(l.code) })).filter(l => l.state.updatedAt);
        const fresh = used.filter(l => now - l.state.updatedAt < 2 * HOUR).map(l => l.code);
        const picks = allPicks().filter(p => fresh.includes(p.league) && gameById(p.id)?.status === 'SCHEDULED');
        for (const list of buildCombinations(picks, now)) {
            if (tickets.open(list.size, now)) continue;
            tickets.save(list);
            console.log(`[Basketball] Published the ${list.size}-game combination.`);
        }
    }

    async function refresh() {
        const now = Date.now();
        if (!apiKey || busy || now < pausedUntil || now - lastCall < CALL_SPACING - 500) return;
        const found = LEAGUES.map(league => ({ league, job: nextJob(league.code, now) })).filter(x => x.job)
            .sort((a, b) => (a.job.type === 'season') - (b.job.type === 'season'))[0];
        if (!found) return;
        const { league, job } = found, code = league.code;
        busy = true; lastCall = now; jobs[code] = job;
        try {
            const query = new URLSearchParams({ per_page: '100', ...job.query, ...(job.cursor ? { cursor: job.cursor } : {}) });
            const page = await fetchPage(league, query);
            db.exec('BEGIN IMMEDIATE');
            try { page.games.forEach(saveGame); db.exec('COMMIT'); } catch (error) { db.exec('ROLLBACK'); throw error; }
            job.pages = (job.pages || 0) + 1;
            if (page.next && page.next !== job.cursor && job.pages < 40) { job.cursor = page.next; return; }
            delete jobs[code];
            const done = Date.now();
            if (job.type === 'recent') saveState(code, { updatedAt: done, error: null, accessDenied: false, retryAt: 0 });
            else {
                saveState(code, { seasons: [...(getState(code).seasons || []), job.season], error: null });
                console.log(`[Basketball] ${league.name} season ${job.season} loaded.`);
            }
            settle(code, done); makePicks(code, done);
            // The other league may still be loading after a restart; its games join the next lists.
            try { publishCombinations(done); } catch (error) { console.error('[Basketball] Could not publish combinations:', error.message); }
            cache.clear();
        } catch (error) {
            if (error.status === 429) { pausedUntil = Date.now() + error.wait; return; } // same page again later
            delete jobs[code];
            const denied = error.status === 401 || error.status === 403;
            if (!denied || !getState(code).accessDenied) console.log(`[Basketball] ${league.name}: ${denied ? 'this key does not include its games' : error.message}.`);
            saveState(code, { accessDenied: denied, error: denied ? 'denied' : 'failed', retryAt: Date.now() + (!denied ? 10 * 60000 : code === 'NBA' ? HOUR : DAY) });
            cache.clear();
        } finally { busy = false; }
    }

    const teamForm = (games, id) => games.filter(g => g.homeId === id || g.awayId === id).slice(0, 10).map(g => {
        const atHome = g.homeId === id, scored = atHome ? g.homePoints : g.awayPoints, conceded = atHome ? g.awayPoints : g.homePoints;
        return { kickoff: g.kickoff, atHome, opponent: atHome ? g.away : g.home, opponentShort: atHome ? g.awayShort : g.homeShort, scored, conceded, result: scored > conceded ? 'W' : 'L' };
    });

    function build(code, now) {
        const state = getState(code), picks = leaguePicks(code), byId = new Map(picks.map(p => [p.id, p]));
        const finished = gamesBetween(code, now - 90 * DAY, now).filter(g => g.status === 'FINAL').reverse();
        const count = key => ({ won: picks.filter(p => p[key].outcome === 'WIN').length, lost: picks.filter(p => p[key].outcome === 'LOSS').length });
        return {
            leagues: LEAGUES.filter(l => l.code === 'NBA' || getState(l.code).updatedAt).map(({ code: id, name }) => ({ code: id, name })), league: code,
            configured: !!apiKey, updatedAt: state.updatedAt || null, stale: !state.updatedAt || now - state.updatedAt > 2 * HOUR,
            preparing: !!apiKey && !picks.length && ![seasonOf(now), seasonOf(now) - 1].every(year => (state.seasons || []).includes(year)),
            error: state.error || null,
            combinations: SIZES.map(size => tickets.latest(size, now) || { size, selections: [] }),
            // Games in progress stay for a few hours, so a pick does not vanish at tip-off.
            upcoming: gamesBetween(code, now - 4 * HOUR, now + SHOWN_AHEAD).filter(g => ['SCHEDULED', 'LIVE'].includes(g.status))
                .map(g => ({ ...g, prediction: byId.get(g.id) || null, form: { home: teamForm(finished, g.homeId), away: teamForm(finished, g.awayId) } })),
            record: { winner: count('winner'), total: count('total') },
            history: picks.filter(p => p.outcome !== 'PENDING' || Date.parse(p.kickoff) <= now).sort((a, b) => Date.parse(b.kickoff) - Date.parse(a.kickoff)).slice(0, 100)
        };
    }

    return {
        refresh,
        combinationHistory(offset, result) { return tickets.history(offset, result); },
        deleteCombination(id) { cache.clear(); return tickets.hide(id); },
        start() { if (apiKey) { refresh(); setInterval(refresh, CALL_SPACING).unref(); } },
        read(requested = 'NBA') {
            const code = LEAGUES.some(l => l.code === requested) ? requested : 'NBA', now = Date.now(), kept = cache.get(code);
            if (kept && now - kept.at < 20000 && now >= kept.at) return kept.value;
            const value = build(code, now);
            cache.set(code, { at: now, value });
            return value;
        }
    };
}
module.exports = { createBasketballService, buildCombinations, normalise, legResult, SIZES };

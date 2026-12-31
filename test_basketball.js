'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { fitRatings, predictGame, estimateGame, pickWon } = require('./basketball-model');
const { normalise, legResult, createBasketballService } = require('./basketball-service');

const HOUR = 3600000, DAY = 24 * HOUR, NOW = Date.UTC(2026, 11, 22, 12);

test('better teams are expected to win and lines end in .5', () => {
    const games = [];
    // Team n beats every weaker (higher) number; games before `at` only.
    for (let round = 0; round < 20; round++) for (let a = 1; a <= 5; a++) for (let b = a + 1; b <= 6; b++) {
        const home = round % 2 ? a : b, away = round % 2 ? b : a, points = id => 118 - 3 * id;
        games.push({ time: NOW - (round * 3 + 2) * DAY, homeId: home, awayId: away, homePoints: points(home) + 2, awayPoints: points(away) });
    }
    games.push({ time: NOW + DAY, homeId: 6, awayId: 1, homePoints: 200, awayPoints: 1 }); // the future is never used
    const model = fitRatings(games, NOW, 'NBA');
    assert.equal(model.games, games.length - 1);
    const strong = predictGame(model, 1, 6, NOW), even = predictGame(model, 3, 4, NOW);
    assert.ok(strong.home > 0.75 && strong.margin > 8, `${strong.home}`);
    assert.ok(even.home > 0.5 && even.home < strong.home);
    assert.ok(predictGame(model, 6, 1, NOW).home < 0.35);
    const pick = estimateGame({ homeId: 6, awayId: 1, kickoff: new Date(NOW).toISOString() }, model);
    assert.equal(pick.winner.pick, 'AWAY');
    assert.ok(pick.winner.probability > 65 && Math.abs(pick.winner.probability + pick.homeWin - 100) < 0.11);
    assert.equal(pick.total.line % 1, 0.5);
    assert.ok(pick.total.probability > 70 && pick.total.probability < 78);
    assert.ok(pick.lines.every((l, i) => l.line % 1 === 0.5 && (!i || l.over < pick.lines[i - 1].over)));
    assert.equal(estimateGame({ homeId: 1, awayId: 99, kickoff: new Date(NOW).toISOString() }, model), null, 'a team without games gets no pick');
});

test('picks and combination legs settle on the final score', () => {
    assert.deepEqual([pickWon('HOME', 110, 101), pickWon('AWAY', 110, 101), pickWon('OVER', 110, 101, 210.5), pickWon('UNDER', 110, 101, 210.5), pickWon('?', 1, 2)], [true, false, true, false, null]);
    assert.equal(legResult({ outcome: 'UNDER', line: 215.5 }, { outcome: 'SETTLED', score: '110 - 101' }), 'WIN');
    assert.equal(legResult({ outcome: 'AWAY' }, { outcome: 'SETTLED', score: '110 - 101' }), 'LOSS');
    assert.equal(legResult({ outcome: 'AWAY' }, { outcome: 'VOID' }), 'VOID');
    assert.equal(legResult({ outcome: 'AWAY' }, { outcome: 'PENDING' }), 'PENDING');
    assert.equal(legResult({ outcome: 'AWAY' }, undefined), 'PENDING');
});

let nextId = 1;
const raw = (home, away, at, score, state) => ({ id: nextId++, datetime: new Date(at).toISOString(), date: new Date(at).toISOString().slice(0, 10), status_state: state || (score ? 'final' : 'scheduled'),
    home_team: { id: home, full_name: `Team ${home}`, abbreviation: `T${home}` }, visitor_team: { id: away, full_name: `Team ${away}`, abbreviation: `T${away}` },
    home_team_score: score ? score[0] : 0, visitor_team_score: score ? score[1] : 0 });

test('games are read safely in both formats', () => {
    assert.equal(normalise('NBA', raw(1, 2, NOW, [100, 90])).status, 'FINAL');
    assert.equal(normalise('NBA', { ...raw(1, 2, NOW, [100, 90]), status_state: 'final', home_team_score: 0 }).status, 'LIVE', 'final without a score waits');
    assert.equal(normalise('NBA', raw(1, 31, NOW)), null, 'all-star teams');
    assert.equal(normalise('NBA', { ...raw(1, 2, NOW), datetime: null }), null, 'no start time yet');
    assert.equal(normalise('NBA', raw(1, 2, NOW, null, 'postponed')).status, 'OFF');
    const el = normalise('EL', { id: 5, datetime: '2026-12-22T18:00:00.000Z', status: 'final', home_team: { id: 40, name: 'Paris', abbreviation: 'PAR' }, visitor_team: { id: 2, name: 'Lyon', abbreviation: 'LYO' }, home_team_score: 96, visitor_team_score: 98 });
    assert.deepEqual([el.id, el.status, el.home, el.awayPoints], ['EL:5', 'FINAL', 'Paris', 98]);
});

// The service with a pretend provider. `games` can be changed between refreshes.
function setup(t, games, { elOpen = false } = {}) {
    const db = new DatabaseSync(':memory:'), calls = [];
    const keep = { key: process.env.BALLDONTLIE_API_KEY, fetch: global.fetch, log: console.log };
    process.env.BALLDONTLIE_API_KEY = 'secret-test-key'; console.log = () => {};
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: NOW });
    const reply = { status: 0 };
    global.fetch = async (url, options) => {
        const u = new URL(url), league = u.pathname.includes('euroleague') ? 'EL' : 'NBA';
        calls.push({ at: Date.now(), url, auth: options.headers.Authorization });
        if (reply.status) return { ok: false, status: reply.status, headers: new Headers({ 'retry-after': '120' }) };
        if (league === 'EL' && !elOpen) return { ok: false, status: 401, headers: new Headers() };
        const season = u.searchParams.get('seasons[]'), from = u.searchParams.get('start_date'), to = u.searchParams.get('end_date');
        const rows = (league === 'EL' ? [] : games).filter(g => (season ? String(g.date >= '2026-08' ? 2026 : 2025) === season : g.date >= from && g.date <= to));
        const start = Number(u.searchParams.get('cursor') || 0);
        return { ok: true, json: async () => ({ data: rows.slice(start, start + 100), meta: rows.length > start + 100 ? { next_cursor: start + 100 } : {} }) };
    };
    t.after(() => { if (keep.key === undefined) delete process.env.BALLDONTLIE_API_KEY; else process.env.BALLDONTLIE_API_KEY = keep.key; global.fetch = keep.fetch; console.log = keep.log; db.close(); });
    const service = createBasketballService(db);
    service.start();
    const run = async ticks => { for (let i = 0; i < ticks; i++) { for (let j = 0; j < 4; j++) await new Promise(setImmediate); t.mock.timers.tick(15000); } for (let j = 0; j < 4; j++) await new Promise(setImmediate); };
    return { db, service, run, calls, reply };
}
function season() {
    const rows = [];
    for (let day = 3; day <= 60; day += 2) for (let n = 1; n <= 12; n += 2) {
        const away = (n + day) % 12 || 12; // odd teams at home, even teams away
        rows.push(raw(n, away, NOW - day * DAY, [115 - n, 110 - away]));
    }
    rows.push(raw(1, 2, Date.UTC(2026, 2, 1), [120, 101]));
    for (let n = 1; n <= 12; n += 2) rows.push(raw(n, n + 1, NOW + (6 + n) * HOUR));
    rows.push(raw(1, 4, NOW + 60 * HOUR));
    return rows;
}

test('picks wait for the full seasons, then are saved once and settled', async t => {
    const games = season(), { service, run, calls, db } = setup(t, games);
    await run(1);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM basketball_picks').get().n, 0, 'no pick from half the results');
    assert.equal(service.read().preparing, true);
    await run(8);
    let view = service.read();
    assert.equal(view.preparing, false);
    assert.equal(view.upcoming.length, 7);
    const picked = view.upcoming.filter(g => g.prediction);
    assert.equal(picked.length, 6, 'the game two and a half days away has no pick yet');
    assert.equal(view.upcoming[0].form.home.length, 10);
    assert.deepEqual(view.leagues.map(l => l.code), ['NBA'], 'a league the key does not include stays hidden');
    assert.ok(!JSON.stringify(view).includes('secret-test-key'));
    assert.deepEqual(view.combinations.map(c => c.selections.length), [3, 5, 0]);
    // Never more than five calls in any minute, and always with the key in the header only.
    for (const call of calls) { assert.ok(calls.filter(c => c.at >= call.at && c.at < call.at + 60000).length <= 5); assert.equal(call.auth, 'secret-test-key'); assert.ok(!call.url.includes('secret')); }
    assert.equal(calls.filter(c => c.url.includes('euroleague')).length, 1, 'a refused league is not asked again at once');

    const [first, second, third, fourth] = picked.map(g => games.find(r => `NBA:${r.id}` === g.id)), before = JSON.stringify(picked[1].prediction);
    Object.assign(first, { status_state: 'final', home_team_score: 130, visitor_team_score: 80 });
    Object.assign(second, { datetime: new Date(Date.parse(second.datetime) + 2 * HOUR).toISOString() }); // a little later: the pick stays
    Object.assign(third, { status_state: 'postponed', datetime: null });
    Object.assign(fourth, { datetime: new Date(Date.parse(fourth.datetime) + 5 * DAY).toISOString() });
    await run(130);
    view = service.read();
    const pick = raw => JSON.parse(db.prepare('SELECT data FROM basketball_picks WHERE id=?').get(`NBA:${raw.id}`).data);
    assert.equal(pick(first).winner.outcome, 'WIN');
    assert.equal(pick(first).total.outcome, pickWon(pick(first).total.pick, 130, 80, pick(first).total.line) ? 'WIN' : 'LOSS');
    assert.equal(pick(first).score, '130 - 80');
    assert.deepEqual([pick(second).outcome, pick(second).winner.probability], ['PENDING', JSON.parse(before).winner.probability]);
    assert.deepEqual([pick(third).outcome, pick(fourth).outcome], ['VOID', 'VOID']);
    assert.equal(view.record.winner.won, 1);
    // The published list is unchanged and carries the results.
    const list = service.combinationHistory(0).tickets.find(x => x.size === 5);
    assert.equal(list.selections.length, 5);
    assert.ok(list.selections.some(s => s.result === 'VOID'));
    assert.equal(service.deleteCombination(list.id), true);
    assert.ok(!service.combinationHistory(0).tickets.some(x => x.id === list.id));
});

test('a busy or failing provider is left alone and saved data stays', async t => {
    const { service, run, calls, reply } = setup(t, season(), { elOpen: true });
    await run(12);
    assert.deepEqual(service.read().leagues.map(l => l.code), ['NBA', 'EL']);
    const shown = service.read().upcoming.length;
    reply.status = 429;
    await run(125);
    const count = calls.length;
    await run(6); // 90 seconds of a two-minute pause
    assert.ok(calls.length - count <= 1);
    reply.status = 500;
    await run(20);
    const view = service.read();
    assert.equal(view.upcoming.length, shown);
    assert.equal(view.error, 'failed');
    reply.status = 0;
    await run(60);
    assert.equal(service.read().error, null);
});

test('without a key nothing is requested', t => {
    const db = new DatabaseSync(':memory:'), keep = process.env.BALLDONTLIE_API_KEY;
    delete process.env.BALLDONTLIE_API_KEY;
    t.after(() => { if (keep !== undefined) process.env.BALLDONTLIE_API_KEY = keep; db.close(); });
    const service = createBasketballService(db);
    service.start();
    const view = service.read('nope');
    assert.deepEqual([view.configured, view.league, view.upcoming.length, view.history.length], [false, 'NBA', 0, 0]);
});

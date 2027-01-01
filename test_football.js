'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { saferPicks, pickWon } = require('./football-model');
const { buildFootballCombinations } = require('./football-combinations');
const { createFootballTickets } = require('./football-tickets');

const HOUR = 3600000, CODES = ['PL', 'PD', 'BL1', 'SA', 'FL1', 'CL'];

test('a straight win becomes win or draw, 2.5 goals becomes 1.5 or 3.5', () => {
    const home = saferPicks({ HOME: 50, DRAW: 27, AWAY: 23 }, 'OVER', 1.9, 1.2);
    assert.deepEqual([home.result.pick, home.result.probability, home.goals.pick], ['1X', 77, 'OVER15']);
    const away = saferPicks({ HOME: 20, DRAW: 30, AWAY: 50 }, 'UNDER', 0.8, 1.2);
    assert.deepEqual([away.result.pick, away.result.probability, away.goals.pick], ['X2', 80, 'UNDER35']);
    assert.ok(home.goals.probability > 70 && home.goals.probability < 100);
    // A draw pick keeps the draw and adds the likelier team.
    assert.equal(saferPicks({ HOME: 30, DRAW: 36, AWAY: 34 }, 'UNDER', 1, 1.1).result.pick, 'X2');
});

test('picks settle on the final score', () => {
    const won = (pick, score) => pickWon(pick, ...score);
    assert.deepEqual(['1X', 'X2'].map(p => won(p, [1, 1])), [true, true]);
    assert.deepEqual(['1X', 'X2'].map(p => won(p, [0, 1])), [false, true]);
    assert.deepEqual([[1, 0], [1, 1]].map(s => won('OVER15', s)), [false, true]);
    assert.deepEqual([[2, 1], [2, 2]].map(s => won('UNDER35', s)), [true, false]);
    // Combinations saved before the change still settle on their own picks.
    assert.deepEqual([won('OVER', [2, 0]), won('HOME', [2, 0]), won('YES', [2, 0]), won('?', [2, 0])], [false, true, false, null]);
});

// The service with a pretend data provider. `matches` can be changed between refreshes.
function setup(t, matches, before) {
    const db = new DatabaseSync(':memory:');
    const keep = { key: process.env.FOOTBALL_DATA_API_KEY, fetch: global.fetch, log: console.log };
    process.env.FOOTBALL_DATA_API_KEY = 'test';
    console.log = () => {};
    t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.UTC(2026, 11, 22, 12) });
    global.fetch = async url => {
        const code = /competitions\/(\w+)\//.exec(url)[1];
        if (url.includes('season=')) return { ok: false, status: 403, headers: new Headers() };
        return { ok: true, json: async () => ({ matches: matches.filter(m => m.code === code) }) };
    };
    t.after(() => { process.env.FOOTBALL_DATA_API_KEY = keep.key; if (keep.key === undefined) delete process.env.FOOTBALL_DATA_API_KEY; global.fetch = keep.fetch; console.log = keep.log; db.close(); });
    const service = require('./football-service').createFootballService(db);
    if (before) before(db);
    service.start();
    const run = async ticks => { for (let i = 0; i < ticks; i++) { await new Promise(setImmediate); t.mock.timers.tick(10000); await new Promise(setImmediate); } };
    return { db, service, run };
}
let nextId = 1;
const raw = (code, homeId, awayId, at, score) => ({ code, id: nextId++, utcDate: new Date(at).toISOString(), status: score ? 'FINISHED' : 'TIMED',
    homeTeam: { id: homeId, name: `T${homeId}` }, awayTeam: { id: awayId, name: `T${awayId}` },
    score: { duration: 'REGULAR', fullTime: { home: score ? score[0] : null, away: score ? score[1] : null } } });
function season(now) {
    const rows = [];
    CODES.forEach((code, c) => {
        const team = n => c * 100 + n;
        for (let round = 1; round <= 8; round++) for (let n = 1; n <= 7; n += 2) rows.push(raw(code, team(n), team((n + round) % 8 + 1) === team(n) ? team(8) : team((n + round) % 8 + 1), now - round * 7 * 24 * HOUR, [2, round % 3]));
        for (let n = 1; n <= 7; n += 2) rows.push(raw(code, team(n), team(n + 1), now + (24 + n) * HOUR));
    });
    return rows;
}

test('combinations publish on their own, settle on their own and can be deleted by the owner', async t => {
    const start = Date.UTC(2026, 11, 22, 12), matches = season(start);
    const { service, run } = setup(t, matches);
    await run(2);
    assert.equal(service.combinationHistory(0).total, 0, 'waits until every league has answered');
    await run(8);
    const lists = service.read('PL').combinations;
    assert.deepEqual(lists.map(l => [l.size, l.selections.length]), [[3, 3], [5, 5]]);
    assert.ok(lists[1].selections.every(s => ['1X', 'X2', 'OVER15', 'UNDER35'].includes(s.outcome) && s.result === 'PENDING'));
    assert.equal(service.combinationHistory(0).total, 2);

    // Half an hour later the same lists are still open: nothing new is published.
    await run(200);
    assert.equal(service.combinationHistory(0).total, 2);

    // Every match finishes 1 - 1: win or draw wins, over 1.5 wins, under 3.5 wins.
    for (const match of matches) if (match.status === 'TIMED') { match.status = 'FINISHED'; match.score.fullTime = { home: 1, away: 1 }; }
    t.mock.timers.setTime(Date.now() + 40 * HOUR);
    await run(12);
    const history = service.combinationHistory(0);
    assert.deepEqual(history.tickets.map(ticket => ticket.result), ['WIN', 'WIN']);
    assert.equal(service.read('PL').history[0].safe.result.outcome, 'WIN');

    assert.equal(service.deleteCombination(history.tickets[0].id), true);
    assert.equal(service.deleteCombination(history.tickets[0].id), false);
    assert.equal(service.combinationHistory(0).total, 1);
});

test('a deleted open combination is not published again', async t => {
    const { service, run } = setup(t, season(Date.UTC(2026, 11, 22, 12)));
    await run(10);
    const three = service.read('PL').combinations[0];
    service.deleteCombination(three.id);
    await run(200);
    assert.equal(service.read('PL').combinations[0].selections.length, 0);
    assert.equal(service.combinationHistory(0).total, 1);
});

test('picks saved before the change get the safer version from their own expected goals', t => {
    const kickoff = new Date(Date.UTC(2026, 11, 24, 12)).toISOString();
    const old = { id: 900, league: 'PL', kickoff, outcome: 'PENDING', pick: 'HOME', probabilities: { HOME: 48, DRAW: 27, AWAY: 25 },
        markets: { goals25: { pick: 'UNDER', outcome: 'PENDING' } }, explanation: 'Team ratings. Expected goals: 1.48 to 1.02.' };
    const { db } = setup(t, [], database => {
        for (const pick of [old, { ...old, id: 901, outcome: 'LOSS' }]) database.prepare('INSERT INTO football_picks VALUES (?, ?)').run(pick.id, JSON.stringify(pick));
    });
    const read = id => JSON.parse(db.prepare('SELECT data FROM football_picks WHERE id=?').get(id).data);
    assert.deepEqual([read(900).safe.result.pick, read(900).safe.result.probability, read(900).safe.goals.pick, read(900).pick], ['1X', 75, 'UNDER35', 'HOME']);
    assert.equal(read(901).safe, undefined, 'finished picks are never rewritten');
});

test('an existing tickets table gains the hidden column and keeps its rows', () => {
    const db = new DatabaseSync(':memory:');
    db.exec("CREATE TABLE football_tickets (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, selections_json TEXT NOT NULL, size INTEGER NOT NULL)");
    const leg = { id: 1, market: 'Goals 2.5', outcome: 'OVER', label: 'Over 2.5', kickoff: '2026-11-01T12:00:00Z' };
    db.prepare('INSERT INTO football_tickets VALUES (?, ?, ?, ?)').run('a', 1, JSON.stringify([leg]), 3);
    const tickets = createFootballTickets(db, () => [{ id: 1, outcome: 'WIN', score: '2 - 0' }]);
    createFootballTickets(db, () => []);
    assert.equal(tickets.history(0).tickets[0].result, 'LOSS');
    db.close();
});

test('the combination history counts every result by size and can show one result only', () => {
    const db = new DatabaseSync(':memory:');
    const picks = [{ id: 1, outcome: 'WIN', score: '2 - 1' }, { id: 2, outcome: 'LOSS', score: '0 - 0' }, { id: 3, outcome: 'PENDING' }, { id: 4, outcome: 'VOID' }];
    const tickets = createFootballTickets(db, () => picks);
    const add = (id, created, size, legs) => db.prepare('INSERT INTO football_tickets (id, created_at, selections_json, size) VALUES (?, ?, ?, ?)')
        .run(id, created, JSON.stringify(legs.map(leg => ({ id: leg, outcome: 'OVER15', kickoff: '2026-11-01T12:00:00Z' }))), size);
    add('won', 1, 3, [1, 4]); add('lost', 2, 3, [1, 2, 3]); add('running', 3, 3, [1, 3]); add('void', 4, 5, [4]);
    for (let i = 0; i < 25; i++) add(`more${i}`, 10 + i, 10, [2]);
    const all = tickets.history(0);
    assert.deepEqual(all.summary, [{ size: 3, won: 1, lost: 1, pending: 1, void: 0 }, { size: 5, won: 0, lost: 0, pending: 0, void: 1 }, { size: 10, won: 0, lost: 25, pending: 0, void: 0 }]);
    assert.deepEqual([all.total, all.tickets.length], [29, 20]);
    assert.equal(tickets.history(20).tickets.at(-1).id, 'running', 'running lists come after the finished ones');
    const lost = tickets.history(20, 'LOSS');
    assert.deepEqual([lost.total, lost.tickets.length, lost.summary.length], [26, 6, 3]);
    assert.deepEqual(tickets.history(0, 'WIN').tickets.map(t => t.id), ['won']);
    const small = createFootballTickets(db, () => picks, { sizes: [3, 5] }).history(0);
    assert.deepEqual([small.total, small.summary.map(s => s.size)], [4, [3, 5]], 'sizes no longer offered are not shown');
    tickets.hide('won');
    assert.equal(tickets.history(0).summary[0].won, 0, 'deleted lists are not counted');
    db.close();
});

test('unusable matches never enter a combination', () => {
    const now = Date.UTC(2026, 11, 22, 12), kickoff = new Date(now + 24 * HOUR).toISOString();
    const pick = { id: 1, league: 'PL', kickoff, outcome: 'PENDING', generatedAt: now - 1, safe: saferPicks({ HOME: 60, DRAW: 22, AWAY: 18 }, 'OVER', 2, 1) };
    const count = (p, state = {}) => buildFootballCombinations([p], [{ code: 'PL', name: 'PL', state: { updatedAt: now, matches: [{ id: 1, kickoff, status: 'TIMED' }], ...state } }], now)[0].selections.length;
    assert.equal(count(pick), 1);
    assert.equal(count({ ...pick, safe: undefined }), 0);
    assert.equal(count({ ...pick, outcome: 'VOID' }), 0);
    assert.equal(count(pick, { updatedAt: now - 2 * HOUR }), 0);
    assert.equal(count(pick, { matches: [{ id: 1, kickoff, status: 'POSTPONED' }] }), 0);
});

test('badges are only fetched for known teams, and only once', async t => {
    const { service, run } = setup(t, season(Date.UTC(2026, 11, 22, 12)));
    await run(1);
    const asked = [];
    global.fetch = async url => { asked.push(url); return new Response(Buffer.from('png'), { headers: { 'content-type': 'image/png' } }); };
    assert.equal(await service.crest(987654), null);
    assert.equal(await service.crest(NaN), null);
    assert.equal(String(await service.crest(1)), 'png');
    await service.crest(1);
    assert.deepEqual(asked, ['https://crests.football-data.org/1.png']);
});

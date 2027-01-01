'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const tracker = require('./logic-tracker');
const { createColorMemory } = require('./color-memory');
const { createTimeHistory } = require('./time-history');
const learned = require('./learned-picks');
const { fromDraws } = require('./own-draw-statistics');
const stay = require('./stay-statistics');
const { dayOf, createDailyLogicStreaks } = require('./daily-logic-streaks');

// The same random draws on every run.
let seed = 7;
const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const draw = () => { const s = new Set(); while (s.size < 6) s.add(1 + Math.floor(random() * 49)); return [...s]; };
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const gameDate = time => { const d = new Date(time + 3600000); return `${String(d.getUTCDate()).padStart(2, '0')}-${MON[d.getUTCMonth()]}-${d.getUTCFullYear()} ${String(d.getUTCHours()).padStart(2, '0')}:00`; };
const NOW = Date.UTC(2026, 11, 31, 11);
// 900 draws up to now, 100 seconds apart: 30, 29 and part of 28... December.
const DRAWS = Array.from({ length: 900 }, (_, i) => { const time = NOW - (900 - i) * 100000; return { id: 5000 + i, balls: draw(), time, timestamp: new Date(time).toISOString() }; });
const records = DRAWS.map(d => ({ drawId: d.id, drawDate: gameDate(d.time), result: { balls: d.balls } }));

function setup(outcome = () => 'WIN') {
    const db = new DatabaseSync(':memory:'), memory = createColorMemory(db), history = createTimeHistory(db, () => NOW);
    memory.remember(records);
    for (const r of records) history.remember(r, { betzero: outcome(r.drawId), rainbow: 'SKIP' });
    return { db, memory, history, daily: createDailyLogicStreaks(db, history, { now: () => NOW, later: setImmediate }) };
}
// The highest losing streak of a list of results.
const worst = list => { let run = 0, top = 0; for (const x of list) { if (x === 'L') top = Math.max(top, ++run); else if (x === 'W') run = 0; } return top; };

test('the day is the Nigeria day, in both date styles', () => {
    assert.equal(dayOf('29-DEC-2026 23:00'), '2026-12-29');
    assert.equal(dayOf('2026-12-31T23:30:00Z'), '2027-01-01');
    assert.equal(dayOf(null), null);
});

test('live predictions: counted inside each day, skips do not break a streak', () => {
    const last29 = DRAWS.findLast(d => dayOf(d.timestamp) === '2026-12-30').id;
    // Three losses up to midnight, then two after it, with a skip between.
    const lost = new Set([last29 - 2, last29 - 1, last29, last29 + 1, last29 + 3]);
    const { daily } = setup(id => id === last29 + 2 ? 'SKIP' : lost.has(id) ? 'LOSS' : 'WIN');
    const r = daily.read(7), at = day => r.markets.betzero[0].days[r.days.findIndex(d => d.day === day)];
    assert.equal(r.today, '2026-12-31');
    assert.equal(r.days[0].day, '2026-12-31');
    assert.deepEqual(daily.read(7), r, 'remembered days give the same answer');
    assert.equal(at('2026-12-30')[2], 3);
    assert.equal(at('2026-12-31')[2], 2, 'midnight starts a new streak');
    assert.equal(r.markets.rainbow[0].days[0], null, 'only skips: nothing counted');
    assert.equal(r.markets.betzero[0].short, 'Live prediction');
});

test('worked-out days give what the bot\'s own logic records would have', async () => {
    const { db, memory, daily } = setup();
    assert.equal(await daily.fill(), DRAWS.length);
    assert.equal(await daily.fill(), 0, 'nothing is worked out twice');
    // The bot: the same draws, each pick made from the draws before it.
    const from = 700, archive = DRAWS.map(d => [d.id, d.balls]);
    const results = Object.fromEntries(tracker.KEYS.map(k => [k, []]));
    for (const d of DRAWS.slice(from)) {
        const before = DRAWS.filter(x => x.id < d.id), stats = { ...fromDraws(before, d.id), stays: stay.stays(archive.filter(a => a[0] < d.id), d.id) };
        const state = tracker.track({ draws: [[1, '', null]] }, d.id, stats, archive.filter(a => a[0] === d.id), []);
        const row = state.draws.find(r => r[0] === d.id);
        tracker.KEYS.forEach((k, i) => results[k].push(row[2][i]));
    }
    const rows = db.prepare('SELECT results FROM logic_daily_results WHERE draw_id >= ? ORDER BY draw_id').all(DRAWS[from].id);
    tracker.LOGICS.forEach((l, i) => { if (!learned.isLearned(l.rule)) assert.equal(rows.map(r => r.results[i]).join(''), results[l.key].join(''), l.key); });
    // Learning: its saved practice picks.
    const i = tracker.KEYS.indexOf('betzero:LEARNED'), practice = new Map(db.prepare('SELECT draw_id AS id, outcome FROM betzero_practice WHERE outcome IS NOT NULL').all().map(r => [r.id, r.outcome]));
    assert.ok(practice.size > 0 && memory);
    assert.equal(rows.map(r => r.results[i]).join(''), DRAWS.slice(from).map(d => practice.get(d.id) || '-').join(''));
    // And the page's number is the highest streak of that day's results.
    const board = daily.read(7), day = board.days.findIndex(d => d.day === '2026-12-30'), all = db.prepare("SELECT results FROM logic_daily_results WHERE day = '2026-12-30' ORDER BY draw_id").all();
    tracker.LOGICS.forEach((l, k) => { const cell = board.markets[l.market].find(x => x.rule === l.rule).days[day]; assert.equal(cell?.[2] ?? 0, worst(all.map(r => r.results[k])), l.key); });
});

test('the bot\'s own results replace worked-out ones and are never replaced by them', async () => {
    const { db, daily } = setup();
    await daily.fill();
    const ids = DRAWS.slice(-20).map(d => d.id);
    const board = text => ({ draws: ids, markets: Object.fromEntries(Object.entries(Object.groupBy(tracker.LOGICS, l => l.market)).map(([m, list]) => [m, list.map(l => ({ rule: l.rule, recent: text }))])) });
    assert.equal(daily.remember(board('L'.repeat(20))), 20);
    assert.equal(daily.remember(board('L'.repeat(20))), 0, 'the same board changes nothing');
    assert.ok(daily.read(7).markets.hilo[1].days[0][2] >= 20);
    await daily.fill();
    assert.equal(db.prepare('SELECT results FROM logic_daily_results WHERE draw_id = ?').get(ids[0]).results, 'L'.repeat(tracker.KEYS.length));
    assert.equal(daily.remember({ ...board('W'.repeat(20)), draws: ids.map(id => id + 1000) }), 0, 'a draw whose day is not known yet waits');
    assert.equal(daily.remember(null), 0);
});

test('the owner page marks the highest and lowest of each day', async () => {
    const source = require('node:fs').readFileSync(require('node:path').join(__dirname, 'web/src/components/DailyLosingStreaks.jsx'), 'utf8');
    const cut = name => { const at = source.indexOf(`export function ${name}(`); return source.slice(at + 7, source.indexOf('\n}\n', at) + 3); };
    const { markDays, overDays } = new Function(`const PART = .75; ${cut('markDays')} ${cut('overDays')} return { markDays, overDays };`)();
    const days = [{ day: '2026-12-31' }, { day: '2026-12-30' }, { day: '2026-12-29' }];
    const rows = [{ days: [[100, 40, 5, 0], [1700, 700, 9, 0], [1700, 700, 7, 0]] }, { days: [[100, 40, 4, 0], [1700, 700, 6, 0], null] }, { days: [[20, 8, 1, 0], null, null] }];
    const marks = markDays(rows);
    assert.deepEqual(marks.map(m => [m.high, m.low]), [[5, 4], [9, 6], [null, null]], 'a part day is never the lowest, and one row alone is not marked');
    assert.deepEqual(overDays(rows[0], days, '2026-12-31', marks), { top: { value: 9, day: '2026-12-30', whole: true }, average: 8 });
    assert.equal(overDays(rows[2], days, '2026-12-31', marks).average, null);
});

test('only the owner can read it', () => {
    const source = require('node:fs').readFileSync(require('node:path').join(__dirname, 'bot.js'), 'utf8'), at = source.indexOf("parsedUrl.pathname === '/admin/daily-losing-streaks'");
    assert.ok(at > 0 && /siteSession\(req\)\?\.admin\) return sendJson\(res, 401/.test(source.slice(at, at + 220)));
});

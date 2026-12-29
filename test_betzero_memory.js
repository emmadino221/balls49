'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), { DatabaseSync } = require('node:sqlite');
const { createBetzeroLearner, awayGroup, won, WIN } = require('./betzero-memory');
const { createColorMemory } = require('./color-memory'), { luckChances } = require('./luck-baseline');
let seed = 7;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const draw = (from = 1, to = 49) => { const s = new Set(); while (s.size < 6) s.add(from + Math.floor(rnd() * (to - from + 1))); return [...s]; };
const record = (id, balls, day = '29-DEC-2026') => ({ drawId: String(id), drawDate: `${day} 14:00`, result: { balls } });

test('wins only when none of the four come out, and luck is the same as the live rule', () => {
    assert.ok(won([1, 2, 3, 4, 5, 6], '7,8,9,49') && !won([1, 2, 3, 4, 5, 49], '7,8,9,49'));
    assert.ok(Math.abs(WIN - luckChances({ predicted: { betzero: [1, 2, 3, 4] } }).betzero) < 1e-12);
    assert.deepEqual([1, 3, 4, 7, 8, 14, 15, 60].map(awayGroup), [0, 0, 1, 1, 2, 2, 3, 3]);
});
test('records what a number did after +1 and after staying away, and starts the day over', () => {
    const l = createBetzeroLearner(30), add = (id, balls, day = 'a') => l.add({ id, day, balls });
    add(1, [1, 2, 3, 4, 5, 6]); add(2, [1, 7, 8, 9, 10, 11]); add(3, [1, 2, 12, 13, 14, 15]);
    let m = l.read();
    assert.deepEqual([m.learned, m.again[0], m.again[1], m.again[6]], [2, [2, 2], [0, 1], [0, 1]]);
    assert.deepEqual(m.away[0], [1, 5], 'only 2 came back, of the five that had been away one draw');
    assert.deepEqual([m.now.drawId, m.now.out[0], m.now.out[6], m.now.out[48]], ['3', 0, 1, null]);
    assert.deepEqual([m.today.draws, m.today.counts[0], m.today.counts[1], m.today.counts[48]], [3, 3, 2, 0]);
    assert.deepEqual(l.why('2,7'), [{ number: 2, out: 0, followed: [1, 2] }, { number: 7, out: 1, followed: [2, 3] }]);
    add(5, [1, 2, 3, 4, 5, 6], 'b');
    m = l.read();
    assert.deepEqual([m.learned, m.today.draws, m.now.out[6]], [2, 1, null], 'draw 4 is missing, so nothing is compared');
    l.add({ id: 6, day: 'b', balls: null });
    assert.equal(l.lastId(), 5, 'a draw saved without numbers is passed over');
});
test('picks the four numbers that stay away, before the draw it is for', () => {
    const l = createBetzeroLearner(30);
    for (let i = 1; i <= 300; i++) l.add({ id: i, day: 'a', balls: draw(1, 45) });
    assert.equal(l.pick(), null, '299 learned is not enough');
    for (let i = 301; i <= 1500; i++) l.add({ id: i, day: 'a', balls: draw(1, 45) });
    const p = l.pick();
    assert.deepEqual([p.drawId, p.color], [1501, '46,47,48,49']);
});
test('practice picks are saved before the draw, settled once, with the highest losing streak', () => {
    const db = new DatabaseSync(':memory:');
    let memory = createColorMemory(db);
    memory.remember(Array.from({ length: 320 }, (_, i) => record(i + 1, draw())));
    let p = memory.practice('betzero');
    assert.deepEqual([p.next.drawId, p.record.real.played, p.record.back.played, p.next.why.length], [321, 0, 19, 4]);
    assert.ok(!('next' in p.record) && !JSON.stringify(memory.read('betzero')).includes('why'), 'the public record does not carry the pick');
    const lose = () => { const four = memory.practice('betzero').next.color.split(',').map(Number); return [four[0], ...Array.from({ length: 49 }, (_, i) => i + 1).filter(n => !four.includes(n)).slice(0, 5)]; };
    const win = () => { const four = memory.practice('betzero').next.color.split(',').map(Number); return Array.from({ length: 49 }, (_, i) => i + 1).filter(n => !four.includes(n)).slice(-6); };
    memory.remember([record(321, lose())]);
    memory = createColorMemory(db);   // a restart keeps the record and the open pick
    memory.remember([record(322, lose())]);
    const last = record(323, win());
    memory.remember([last]); memory.remember([last]);
    p = memory.practice('betzero');
    assert.deepEqual(p.record.real, { played: 3, won: 1, losingNow: 0, longestLosing: 2 });
    assert.equal(p.record.luck, WIN);
    assert.equal(memory.practice().record.real.played, 3, 'Rainbow keeps its own');
});
test('the second pick: the four of the last six that came out again most often, with its own record', () => {
    const l = createBetzeroLearner(30);
    for (let i = 1; i <= 400; i++) l.add({ id: i, day: 'a', balls: draw() });
    const { again, now } = l.read(), share = n => again[n - 1][0] / again[n - 1][1], p = l.repeat(), four = p.color.split(',').map(Number);
    assert.equal(p.drawId, 401);
    assert.ok(four.length === 4 && four.every(n => now.balls.includes(n)));
    for (const out of now.balls.filter(n => !four.includes(n))) assert.ok(four.every(n => share(n) >= share(out)));
    const why = l.whyRepeat(p.color);
    assert.deepEqual(why.map(w => share(w.number)), why.map(w => share(w.number)).sort((a, b) => b - a), 'highest first');
    const db = new DatabaseSync(':memory:'), rows = Array.from({ length: 330 }, (_, i) => record(i + 1, draw()));
    let memory = createColorMemory(db), run = 0, longest = 0, won4 = 0;
    memory.remember(rows);
    const first = JSON.stringify(memory.practice('betzero').record.real);
    for (let id = 331; id <= 360; id++) {
        const next = memory.practice('betzeroRepeat').next, balls = draw();
        assert.equal(next.drawId, id);
        if (won(balls, next.color)) { won4++; run = 0; } else longest = Math.max(longest, ++run);
        memory.remember([record(id, balls)]);
        if (id === 345) memory = createColorMemory(db);   // a restart
    }
    assert.deepEqual(memory.practice('betzeroRepeat').record.real, { played: 30, won: won4, losingNow: run, longestLosing: longest });
    assert.equal(first, JSON.stringify({ played: 0, won: 0, losingNow: 0, longestLosing: 0 }));
    db.exec('DELETE FROM betzero_repeat_practice');   // as on the website the day this is added
    memory = createColorMemory(db);
    assert.ok(memory.practice('betzeroRepeat').record.back.played > 50 && memory.practice('betzeroRepeat').next.drawId === 361, 'looks back over the saved draws');
    assert.equal(memory.practice('betzero').record.real.played, 30, 'the first prediction keeps its record');
});
test('a website that saved draws without their numbers keeps its records and learns again from today', () => {
    const db = new DatabaseSync(':memory:'), rows = Array.from({ length: 900 }, (_, i) => record(i + 1, draw()));
    db.exec('CREATE TABLE color_draws (draw_id INTEGER PRIMARY KEY, day TEXT, red INTEGER NOT NULL, blue INTEGER NOT NULL, green INTEGER NOT NULL)');
    const save = db.prepare('INSERT INTO color_draws VALUES (?, ?, ?, ?, ?)');
    rows.forEach((r, i) => save.run(i + 1, '29-DEC-2026', ...[0, 1, 2].map(k => r.result.balls.filter(n => n !== 49 && (n - 1) % 3 === k).length)));
    let memory = createColorMemory(db);
    const colours = JSON.stringify([memory.practice(), memory.practice('totalColor')]);
    assert.deepEqual([memory.read('betzero').learned, memory.practice('betzero').next], [0, null]);
    memory.remember(rows.slice(400));   // the first save after a start brings today's draws again
    for (let i = 0; i < 2; i++) {
        const p = memory.practice('betzero');
        assert.deepEqual([p.record.learned, p.record.real.played, p.record.back.played, p.next.drawId], [499, 0, 199, 901]);
        assert.equal(JSON.stringify([memory.practice(), memory.practice('totalColor')]), colours, 'the colour games are untouched');
        memory = createColorMemory(db);
    }
});
test('page: cards, standing, leaders and an honest summary', async () => {
    const v = await import(require('url').pathToFileURL(require('path').join(__dirname, 'web/src/betzero-next.js')).href);
    const l = createBetzeroLearner(30);
    for (let i = 1; i <= 3; i++) l.add({ id: i, day: 'a', balls: [1, 2, 3, 4, 5, 6] });
    const next = l.read();
    assert.deepEqual(v.lastCards(next)[0], { number: 1, came: 2, times: 2, verdict: 'learning' });
    assert.deepEqual([null, 0, 1, 5].map(v.standing), ['Not seen lately', 'Just came out', 'Away 1 draw', 'Away 5 draws']);
    assert.deepEqual([v.leaders([3, 1, 3, ...Array(46).fill(0)]), v.leaders(Array(49).fill(0)), v.leaders(Array(49).fill(2))], [[1, 3], [], []]);
    assert.match(v.betzeroSummary(next), /^Still learning/);
    const again = next.again.map(() => [122, 1000]);
    assert.match(v.betzeroSummary({ ...next, again }), /what luck gives/);
    again[6] = [200, 1000];
    assert.match(v.betzeroSummary({ ...next, again }), /^Different from luck so far: 7 coming out twice in a row \(above luck\)/);
});

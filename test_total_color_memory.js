'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), { DatabaseSync } = require('node:sqlite');
const { createTotalLearner, outcomeOf, luckOf, OUTCOMES, LUCK } = require('./total-color-memory');
const { createColorMemory } = require('./color-memory'), { getTotalColorOutcome } = require('./total-color');
const DRAW = { red: [1, 4, 7, 2, 3, 49], blue: [2, 5, 8, 1, 3, 49], green: [3, 6, 9, 1, 2, 49], black: [1, 2, 3, 4, 5, 6] };
const ROW = { red: [3, 1, 1], blue: [1, 3, 1], green: [1, 1, 3], black: [2, 2, 2] };
const row = (id, o) => ({ id, red: ROW[o][0], blue: ROW[o][1], green: ROW[o][2] });
const record = (id, o) => ({ drawId: String(id), drawDate: '29-DEC-2026 14:00', result: { balls: DRAW[o] } });

test('the result is the same as the live rule, and luck adds up', () => {
    const count = (b, k) => b.filter(n => n !== 49 && (n - 1) % 3 === k).length;
    let seed = 11;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 5000; i++) { const s = new Set(); while (s.size < 6) s.add(1 + Math.floor(rnd() * 49)); const b = [...s]; assert.equal(outcomeOf({ red: count(b, 0), blue: count(b, 1), green: count(b, 2) }), getTotalColorOutcome(b)); }
    assert.ok(Math.abs(OUTCOMES.reduce((n, o) => n + LUCK[o], 0) - 1) < 1e-12);
    assert.ok(Math.abs(luckOf('red') - 0.7467592537) < 1e-9 && luckOf('black') > luckOf('red'));
});
test('records what came next and how long each result stayed away', () => {
    const l = createTotalLearner(30);
    ['red', 'red', 'blue', 'red'].forEach((o, i) => l.add(row(i + 1, o)));
    let m = l.read();
    assert.equal(m.learned, 3);
    assert.deepEqual(m.after.red, { red: 1, blue: 1, green: 0, black: 0 });
    assert.deepEqual(m.after.blue, { red: 1, blue: 0, green: 0, black: 0 });
    assert.deepEqual(m.away.red[0], [1, 1], 'away for one draw, then it came');
    assert.deepEqual(m.now, { drawId: '4', result: 'red', out: { red: 0, blue: 1, green: null, black: null } });
    l.add(row(6, 'green'));
    m = l.read();
    assert.equal(m.learned, 3, 'draw 5 is missing, so nothing is compared');
    assert.deepEqual(m.now.out, { red: null, blue: null, green: 0, black: null });
});
test('the pick leaves out what is least likely, and never looks at the draw it is for', () => {
    const l = createTotalLearner(30), turn = ['red', 'blue', 'green', 'black'];
    for (let i = 1; i <= 300; i++) { l.add(row(i, turn[i % 4])); }
    assert.equal(l.pick(), null, '299 learned is not enough');
    l.add(row(301, turn[301 % 4]));   // blue; green always follows, so green is played
    const p = l.pick();
    assert.equal(p.drawId, 302);
    assert.notEqual(p.color, 'green');
    assert.ok(p.chance > 0.75 && p.chance < 1);
});
test('practice picks are saved before the draw, settled once, and kept apart from Rainbow', () => {
    const db = new DatabaseSync(':memory:'), turn = ['red', 'blue', 'green', 'black'];
    let memory = createColorMemory(db);
    memory.remember(Array.from({ length: 320 }, (_, i) => record(i + 1, turn[(i + 1) % 4])));
    let p = memory.practice('totalColor');
    assert.deepEqual([p.next.drawId, p.record.real.played, p.record.back.played], [321, 0, 19]);
    assert.ok(!('next' in p.record), 'the public record does not carry the pick');
    const left = p.next.color;
    memory = createColorMemory(db);   // a restart keeps the open pick
    memory.remember([record(321, left)]);
    p = memory.practice('totalColor');
    assert.deepEqual([p.record.real.played, p.record.real.won, p.record.recent.map(x => ({ ...x }))], [1, 0, [{ drawId: 321, color: left, outcome: 'L' }]], 'loses only when the one left out comes');
    assert.equal(p.record.luck, luckOf(left), 'luck of the picks really made');
    memory.remember([record(322, turn.find(o => o !== p.next.color))]);
    memory.remember([record(322, turn.find(o => o !== p.next.color))]);
    assert.deepEqual([memory.practice('totalColor').record.real.played, memory.practice('totalColor').record.real.won], [2, 1]);
    assert.equal(memory.practice().record.real.played, 2, 'Rainbow keeps its own');
});
test('a website that already saved draws goes over them once, and never counts them as real picks', () => {
    const db = new DatabaseSync(':memory:'), turn = ['red', 'blue', 'green', 'black'];
    createColorMemory(db).remember(Array.from({ length: 400 }, (_, i) => record(i + 1, turn[(i * 7) % 4])));
    const rainbow = JSON.stringify(createColorMemory(db).practice());
    db.exec('DROP TABLE total_color_practice');
    for (let i = 0; i < 2; i++) {
        const memory = createColorMemory(db), p = memory.practice('totalColor');
        assert.deepEqual([p.next.drawId, p.record.real.played, p.record.back.played, p.record.learned], [401, 0, 99, 399]);
        assert.equal(JSON.stringify(memory.practice()), rainbow, 'Rainbow is untouched');
    }
});

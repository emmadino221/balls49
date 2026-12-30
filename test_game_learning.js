'use strict';
// The practice predictions of BetZero Single, Bet49, Winning Color and High / Low.
const { test } = require('node:test'), assert = require('node:assert/strict'), { DatabaseSync } = require('node:sqlite');
const { createWinnerLearner, createSideLearner, sideOf } = require('./total-color-memory'), { createBetzeroLearner } = require('./betzero-memory');
const { createColorMemory } = require('./color-memory'), { luckChances } = require('./luck-baseline'), rules = require('./adaptive-rules');
let seed = 11;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const draw = (to = 49) => { const s = new Set(); while (s.size < 6) s.add(1 + Math.floor(rnd() * to)); return [...s]; };
const record = (id, balls) => ({ drawId: String(id), drawDate: '29-DEC-2026 14:00', result: { balls } });
const GAMES = ['betzeroSingle', 'bet49', 'totalColor1', 'hilo'];

test('Bet49 picks the number that comes most and BetZero Single the one that stays away', () => {
    const l = createBetzeroLearner(30);
    for (let i = 1; i <= 1500; i++) {
        const balls = draw(48).filter(n => n !== 20).slice(0, 5);   // 49 never comes, 20 always does
        while (balls.length < 5) { const n = 1 + Math.floor(rnd() * 48); if (n !== 20 && !balls.includes(n)) balls.push(n); }
        l.add({ id: i, day: 'a', balls: [...balls, 20] });
        if (i === 300) assert.deepEqual([l.most(), l.least()], [null, null], '299 learned is not enough');
    }
    assert.deepEqual([l.most().drawId, l.most().color, l.least().color], [1501, '20', '49']);
    assert.ok(l.most().chance > .5 && l.least().chance > .9);
});
test('Winning Color picks a colour and never the tie; High / Low never the middle', () => {
    const color = createWinnerLearner(30), side = createSideLearner(30);
    for (let i = 1; i <= 703; i++) {
        color.add({ id: i, red: 2, blue: i % 5 ? 2 : 3, green: i % 5 ? 2 : 1 });                     // mostly ties, else blue
        side.add({ id: i, balls: i % 4 ? [20, 21, 25, 26, 28, 30] : [1, 2, 3, 4, 5, 6] });           // mostly the middle, else low
    }
    assert.deepEqual([color.pick().color, side.pick().color], ['blue', 'LOW']);
    assert.deepEqual([[1, 2, 40, 41, 42, 22], [1, 2, 40, 41, 42, 23], [1, 2, 40, 41, 42, 25], [1, 2, 40, 41, 42, 26]].map(balls => sideOf({ balls })), ['LOW', 'MID', 'MID', 'HIGH']);
    assert.equal(sideOf({ balls: null }), null);
    const had = side.read().learned; side.add({ id: 704, balls: null });
    assert.deepEqual([side.read().learned, side.lastId()], [had, 703], 'a draw saved without its numbers is passed over');
});
test('each game saves its pick before the draw and settles it once, with its win rate and highest losing streak', () => {
    const db = new DatabaseSync(':memory:'), judged = Object.fromEntries(GAMES.map(g => [g, '']));
    let memory = createColorMemory(db);
    memory.remember(Array.from({ length: 330 }, (_, i) => record(i + 1, draw())));
    for (let id = 331; id <= 380; id++) {
        const balls = draw();
        for (const g of GAMES) {
            const pick = memory.practice(g).next;
            assert.equal(pick.drawId, id, g);
            judged[g] += rules.judge(g, ['bet49', 'betzeroSingle'].includes(g) ? [Number(pick.color)] : pick.color, balls);
        }
        if (id === 350) memory = createColorMemory(db);   // a restart keeps everything
        memory.remember([record(id, balls)]); memory.remember([record(id, balls)]);
    }
    for (const g of GAMES) {
        const { real, luck } = memory.practice(g).record;
        assert.deepEqual([real.played, real.won, real.longestLosing], [50, judged[g].split('L').join('').length, Math.max(...judged[g].split('W').map(x => x.length))], g);
        const picked = { betzeroSingle: { betzeroSingle: 7 }, bet49: { bet49: 7 }, totalColor1: { totalColor1: { status: 'ACTIVE', top1: ['red'] } }, hilo: { hilo: 'HIGH' } }[g];
        assert.ok(Math.abs(luck - luckChances({ predicted: picked })[g]) < 1e-9, `${g} luck`);
        assert.ok(!('next' in memory.practice(g).record), 'the public record does not carry the pick');
    }
});

'use strict';
// The home page's losing streak graphic: its chances are the exact ones, and its averages are right.
const test = require('node:test'), assert = require('node:assert/strict');
const luck = require('./luck-baseline');

test('each game uses its exact chance of winning', async () => {
    const { GAMES } = await import('./web/src/streak-odds.js');
    const p = (id, predicted) => luck.luckChances({ predicted })[id];
    const exact = {
        betzero: luck.noneDrawn(4), betzeroSingle: luck.noneDrawn(1), bet49: 1 - luck.noneDrawn(1), rainbow: luck.rainbowChance('red'),
        totalColor: p('totalColor', { totalColor: { status: 'ACTIVE', topColors: ['red', 'green', 'black'], noWinColor: 'blue' } }),
        totalColor1: luck.OUTCOME_CHANCE.red, hilo: luck.RANGE_CHANCE.HIGH };
    assert.deepEqual(GAMES.map(g => g.id).sort(), Object.keys(exact).sort());
    for (const g of GAMES) assert.ok(Math.abs(g.win - exact[g.id]) < 1e-9, `${g.id}: ${g.win} should be ${exact[g.id]}`);
});

test('streaks come as often in simulated draws as the graphic says', async () => {
    const { GAMES, DRAWS_A_DAY, daysBetween, expected, oneIn } = await import('./web/src/streak-odds.js');
    let seed = 20261225;
    const random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const draws = 2e6;
    for (const { id, win } of GAMES) {
        const losses = expected(win, 1);
        let run = 0, seen = 0;
        for (let i = 0; i < draws; i++) { if (random() < win) run = 0; else if (++run === losses) seen++; }
        const shouldBe = draws / DRAWS_A_DAY / daysBetween(win, losses);
        assert.ok(Math.abs(seen - shouldBe) < 5 * Math.sqrt(shouldBe), `${id}: ${seen} streaks of ${losses}, expected ${shouldBe}`);
        assert.ok(daysBetween(win, losses) <= 1 && daysBetween(win, losses + 1) > 1);
    }
    assert.ok(Math.abs(oneIn(0.5, 3) - 8) < 1e-12);
});

test('how often reads plainly', async () => {
    const { howOften } = await import('./web/src/streak-odds.js');
    const said = [[1 / 1000, 'almost every minute'], [1 / 144, 'about every 10 minutes'], [1 / 10, 'about 10 times a day'], [1 / 2.2, 'about twice a day'], [1, 'about once a day'],
        [6.2, 'about every 6 days'], [14, 'about every 2 weeks'], [35, 'about every 5 weeks'], [91, 'about every 3 months'], [496, 'about every 16 months'], [730, 'about every 2 years']];
    for (const [days, text] of said) assert.equal(howOften(days), text);
});

test('the longest real streak is found over every finished day', () => {
    const { DatabaseSync } = require('node:sqlite');
    const archive = require('./daily-streak-archive').createDailyStreakArchive(new DatabaseSync(':memory:'), ['betzero']);
    assert.deepEqual(archive.worst(), { from: null, markets: {} });
    const now = Date.now(), DAY = 86400000;
    const add = (ago, first, results) => archive.recordMany(results.split('').map((r, i) => ({ drawId: String(first + i),
        settledAt: new Date(now - ago * DAY).toISOString(), result: { betzero: r === 'W' ? 'WIN' : 'LOSS' } })));
    add(3, 100, 'LLWL'); add(2, 200, 'WLLLLW'); add(1, 300, 'LLLL'); add(0, 400, 'LLLLLLLL');   // today is not finished
    const day = ago => new Date(now - ago * DAY + 3600000).toISOString().slice(0, 10);
    assert.deepEqual(archive.worst(), { from: day(3), markets: { betzero: { losses: 4, day: day(1) } } });
});

'use strict';
// Luck baseline: exact random-draw chances per published pick, and their storage in the
// Time Analysis history (including tables created before the chances column existed).
const assert = require('assert');
const { DatabaseSync } = require('node:sqlite');
const { luckChances, RANGE_CHANCE, OUTCOME_CHANCE, rainbowChance, noneDrawn } = require('./luck-baseline');
const { createTimeHistory } = require('./time-history');
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) < tol, `${a} is not ${b}`);

// Probabilities that must add up, and simple closed forms.
near(RANGE_CHANCE.LOW + RANGE_CHANCE.MID + RANGE_CHANCE.HIGH, 1);
near(RANGE_CHANCE.LOW, RANGE_CHANCE.HIGH);                       // totals are symmetric around 150
near(Object.values(OUTCOME_CHANCE).reduce((a, b) => a + b, 0), 1);
near(noneDrawn(1), 43 / 49);
near(noneDrawn(4), (43 * 42 * 41 * 40) / (49 * 48 * 47 * 46));
assert.equal(rainbowChance('yellow'), 0);                        // only one yellow ball exists
// Brute force over every six-ball draw for the Hi/Lo MID share and the red outcome.
{
    let all = 0, mid = 0, red = 0;
    const color = n => n === 49 ? null : ['red', 'blue', 'green'][(n - 1) % 3];
    const pick = (start, left, sum, counts) => {
        if (!left) {
            all++; if (sum >= 149 && sum <= 151) mid++;
            const max = Math.max(counts.red, counts.blue, counts.green);
            if (counts.red === max && counts.blue < max && counts.green < max) red++;
            return;
        }
        for (let n = start; n <= 50 - left; n++) {
            const c = color(n); if (c) counts[c]++;
            pick(n + 1, left - 1, sum + n, counts);
            if (c) counts[c]--;
        }
    };
    pick(1, 6, 0, { red: 0, blue: 0, green: 0 });
    assert.equal(all, 13983816);
    near(RANGE_CHANCE.MID, mid / all);
    near(OUTCOME_CHANCE.red, red / all);
}

// Chances follow each saved pick.
const record = { drawId: 10, drawDate: '03-DEC-2026 10:05', predicted: {
    betzero: [30, 22, 42, 4], bet49: [4, 7], betzeroSingle: 12, rainbow: 'red',
    totalColor: { status: 'ACTIVE', topColors: ['red', 'green', 'black'], noWinColor: 'blue' },
    totalColor1: { status: 'ACTIVE', top1: ['red'] }, hilo: 'LOW' }, result: { balls: [1, 2, 3, 4, 5, 6] } };
const c = luckChances(record);
near(c.betzero, noneDrawn(4)); near(c.bet49, 1 - noneDrawn(2)); near(c.betzeroSingle, noneDrawn(1));
near(c.rainbow, rainbowChance('red')); near(c.hilo, RANGE_CHANCE.LOW); near(c.totalColor1, OUTCOME_CHANCE.red);
near(c.totalColor, OUTCOME_CHANCE.red + OUTCOME_CHANCE.green + OUTCOME_CHANCE.black);
const skipped = luckChances({ predicted: { betzero: [], bet49: [], betzeroSingle: 'SKIP', rainbow: 'SKIP', totalColor: { status: 'SKIP' }, totalColor1: { status: 'SKIP' }, hilo: 'SKIP' } });
assert.deepEqual(skipped, {});

// A table made before the chances column gets it added, and old rows keep working.
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE time_analysis_history (draw_id INTEGER PRIMARY KEY, draw_date TEXT NOT NULL, outcomes TEXT NOT NULL, saved_at INTEGER NOT NULL)`);
db.prepare('INSERT INTO time_analysis_history VALUES (9, ?, ?, ?)').run('03-DEC-2026 10:00', 'WSSSSSS', Date.now());
const history = createTimeHistory(db);
history.remember(record, { betzero: 'WIN', hilo: 'LOSS' }, c);
let rows = history.read({ days: 1 }).rows;
assert.deepEqual(rows[0], [9, '03-DEC-2026 10:00', 'WSSSSSS']);
assert.equal(rows[1][3].split(',').length, 7);
near(Number(rows[1][3].split(',')[0]), c.betzero, 1e-4);
// Saving again without chances keeps the stored ones.
history.remember(record, { betzero: 'WIN', hilo: 'WIN' });
rows = history.read({ days: 1 }).rows;
assert.equal(rows[1][2][4], 'W');
assert.ok(rows[1][3]);
console.log('luck baseline tests passed');

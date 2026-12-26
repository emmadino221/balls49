'use strict';
// Free trial: sign in, one market per draw, five picks every three hours.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { createTrialMarkets, hasPick } = require('./trial-market');
const HOUR = 3600000;
function create(db = new DatabaseSync(':memory:')) {
    const time = { now: 1_800_000_000_000 };
    return { db, time, trial: createTrialMarkets(db, () => time.now) };
}

test('guests are asked to sign in', () => {
    const { trial } = create();
    assert.deepEqual(trial.status(null), { signIn: true });
    assert.deepEqual(trial.claim(null, 100, 'betzero', true), { signIn: true });
});

test('five picks, then none until three hours after the first one', () => {
    const { trial, time } = create(), start = time.now;
    assert.deepEqual(trial.status('a@x.com'), { limit: 5, hours: 3, left: 5, resetsAt: null });
    for (let i = 1; i <= 5; i++) {
        assert.deepEqual(trial.claim('a@x.com', i, 'hilo', true), { limit: 5, hours: 3, left: 5 - i, resetsAt: start + 3 * HOUR, show: true });
        assert.equal(trial.claim('A@x.com', i, 'hilo', true).left, 5 - i, 'asking again for the same draw is free');
        time.now += 60000;
    }
    assert.deepEqual(trial.claim('a@x.com', 6, 'hilo', true), { limit: 5, hours: 3, left: 0, resetsAt: start + 3 * HOUR, show: false });
    assert.equal(trial.claim('a@x.com', 5, 'hilo', true).show, true, 'the fifth pick stays open for its own draw');
    assert.equal(trial.claim('b@x.com', 6, 'hilo', true).left, 4, 'each account separately');
    time.now = start + 3 * HOUR - 1;
    assert.equal(trial.claim('a@x.com', 200, 'hilo', true).show, false);
    time.now = start + 3 * HOUR;
    assert.equal(trial.status('a@x.com').left, 5);
    assert.deepEqual(trial.claim('a@x.com', 201, 'hilo', true), { limit: 5, hours: 3, left: 4, resetsAt: time.now + 3 * HOUR, show: true });
});

test('one market for each draw', () => {
    const { trial } = create();
    trial.claim('a@x.com', 100, 'hilo', true);
    const other = trial.claim('a@x.com', 100, 'betzero', true);
    assert.deepEqual([other.show, other.market, other.left], [false, 'hilo', 4]);
    assert.equal(trial.claim('a@x.com', 101, 'betzero', true).show, true);
});

test('a draw without a pick costs nothing, unless the pick arrives after all', () => {
    const { trial, time } = create();
    for (let i = 1; i <= 9; i++) assert.deepEqual([trial.claim('a@x.com', i, 'rainbow', false).show, trial.status('a@x.com').left, trial.status('a@x.com').resetsAt], [true, 5, null]);
    time.now += HOUR;
    const arrived = trial.claim('a@x.com', 9, 'rainbow', true);
    assert.deepEqual([arrived.left, arrived.resetsAt], [4, time.now + 3 * HOUR], 'the three hours start with the first real pick');
});

test('a restart does not give picks back', () => {
    const { trial, db, time } = create();
    for (let i = 1; i <= 5; i++) trial.claim('a@x.com', i, 'hilo', true);
    assert.equal(createTrialMarkets(db, () => time.now).claim('a@x.com', 6, 'hilo', true).show, false);
});

test('what counts as a pick in every market', () => {
    assert.deepEqual([hasPick({ betzero: [1, 2, 3, 4] }, 'betzero'), hasPick({ bet49: [7] }, 'bet49'), hasPick({ betzeroSingle: 48 }, 'betzeroSingle'), hasPick({ hilo: 'LOW' }, 'hilo'), hasPick({ totalColor: { status: 'ACTIVE' } }, 'totalColor')], Array(5).fill(true));
    assert.deepEqual([hasPick({ betzero: [] }, 'betzero'), hasPick({ bet49: null }, 'bet49'), hasPick({ rainbow: 'SKIP' }, 'rainbow'), hasPick({ totalColor1: { status: 'SKIP' } }, 'totalColor1'), hasPick({}, 'hilo')], Array(5).fill(false));
});

test('the live prediction route applies it to everyone without full access, except the owner', () => {
    const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8');
    assert.ok(source.includes('const onTrial = !fullAccess && !session?.admin;'));
    assert.ok(source.includes('if (onTrial && !trial.show) {'));
});

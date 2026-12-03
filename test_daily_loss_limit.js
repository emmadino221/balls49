'use strict';
// Daily loss limit: from the real balance, per Nigeria day, owner-set share, cannot be cleared by members.
const test = require('node:test'), assert = require('node:assert/strict');
const limit = require('./daily-loss-limit');

const NOON = Date.UTC(2026, 11, 3, 11, 0);                 // 12:00 Nigeria time, 3 Dec
const session = balance => ({ stats: { liveAccountBalance: balance } });

test('the share comes from the owner setting, 1-100, default 30', () => {
    assert.equal(limit.configuredPercent(undefined), 30);
    assert.equal(limit.configuredPercent('20'), 20);
    assert.equal(limit.configuredPercent('0'), 30);          // cannot be switched off
    assert.equal(limit.configuredPercent('150'), 30);
    assert.equal(limit.configuredPercent('nonsense'), 30);
});

test('the first balance of the Nigeria day is the starting balance', () => {
    const s = session(10000);
    assert.equal(limit.status(s, NOON, 30).startBalance, 10000);
    s.stats.liveAccountBalance = 9000;
    assert.deepEqual([limit.status(s, NOON + 60000, 30).loss, limit.status(s, NOON, 30).limit], [1000, 3000]);
    // 23:30 Nigeria time is still the same day; 00:30 is a new day with a new start.
    assert.equal(limit.status(s, Date.UTC(2026, 11, 3, 22, 30), 30).startBalance, 10000);
    assert.equal(limit.status(s, Date.UTC(2026, 11, 3, 23, 30), 30).startBalance, 9000);
});

test('no balance reported yet: no figures and nothing blocked', () => {
    const s = session(undefined);
    assert.equal(limit.status(s, NOON, 30), null);
    assert.equal(limit.blocks(s, 500, NOON, 30), null);
    s.stats.liveAccountBalance = 5000;                         // the first report of the day sets the start
    assert.equal(limit.status(s, NOON, 30).startBalance, 5000);
});

test('a bet that could pass the limit is blocked; one that fits is allowed', () => {
    const s = session(10000);
    limit.observe(s, NOON);
    s.stats.liveAccountBalance = 7600;                         // down 2,400 of a 3,000 limit
    assert.equal(limit.blocks(s, 600, NOON, 30), null);        // exactly reaches 3,000
    assert.match(limit.blocks(s, 601, NOON, 30), /could take today's loss past N3,000/);
    assert.equal(limit.reached(s, NOON, 30), null);
    s.stats.liveAccountBalance = 7000;
    assert.match(limit.reached(s, NOON, 30), /Daily loss limit reached: down N3,000 today/);
    assert.match(limit.blocks(s, 100, NOON, 30), /limit reached/);
});

test('resetting session statistics cannot clear it; winning back gives room again', () => {
    const s = session(10000);
    limit.observe(s, NOON);
    // The worker's statistics reset sets these fields one by one; the real balance is unchanged.
    Object.assign(s.stats, { liveAccountBalance: 6500, totalReturned: 0, wins: 0, losses: 0, betsPlaced: 0 });
    assert.ok(limit.reached(s, NOON, 30));
    s.stats.liveAccountBalance = 8000;                         // won some back
    assert.equal(limit.reached(s, NOON, 30), null);
    assert.equal(limit.status(s, NOON, 30).remaining, 1000);
    // The next day starts fresh from that day's balance.
    assert.equal(limit.reached(s, NOON + 86400000, 30), null);
    assert.equal(limit.status(s, NOON + 86400000, 30).startBalance, 8000);
});

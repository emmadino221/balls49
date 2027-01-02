'use strict';
// What each member's automation made or lost per Nigeria day, and the owner's date range.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const money = require('./member-money'), hold = require('./owner-hold'), { buildOverview } = require('./automation-overview');
const at = text => Date.parse(`${text}+01:00`);   // Nigeria time
const session = total => ({ stats: { totalReturned: total, isHalted: true }, config: {} });

test('each settled bet goes to the Nigeria day it settled on, and a wipe keeps the days', () => {
    const s = session(0);
    money.begin(s, at('2027-01-01T20:00'));
    s.stats.totalReturned = 500; money.count(s, at('2027-01-01T23:59'));
    s.stats.totalReturned = 200; money.count(s, at('2027-01-02T00:01'));
    assert.deepEqual(money.view(s).days, [['2027-01-01', 500], ['2027-01-02', -300]]);
    money.wiped(s, at('2027-01-02T01:00')); hold.startSession(s, 'wipe', at('2027-01-02T01:00')); s.stats.totalReturned = 0;
    s.stats.totalReturned = 1000; money.count(s, at('2027-01-02T02:00')); money.count(s, at('2027-01-02T02:01'));
    assert.deepEqual(money.view(s).days, [['2027-01-01', 500], ['2027-01-02', 700]]);
});

test('a stake still waiting is not counted until its bet settles', () => {
    const s = session(0);
    money.begin(s, at('2027-01-02T10:00'));
    s.stats.totalReturned = -100;
    assert.deepEqual(money.view(s).days, []);
    s.stats.totalReturned = 100; money.count(s, at('2027-01-02T10:05'));
    assert.deepEqual(money.view(s).days, [['2027-01-02', 100]]);
});

test('saved sessions fill in the days before the record began, without changing the session', () => {
    const s = { ...session(-50), monitorSession: { startedAt: at('2027-01-02T08:00'), startProfit: 0 }, pastSessions: [
        { startedAt: at('2026-12-30T12:00'), endedAt: at('2027-01-01T12:00'), profit: 400, profitBasis: 'bets' },
        { startedAt: at('2026-12-01T12:00'), endedAt: at('2026-12-01T13:00'), profit: 90000 }] };   // measured from the balance: left out
    const before = JSON.stringify(s), view = money.view(s, at('2027-01-02T09:00'));
    assert.equal(JSON.stringify(s), before);
    assert.deepEqual(view.days, [['2026-12-30', 100], ['2026-12-31', 200], ['2027-01-01', 100], ['2027-01-02', -50]]);
    assert.equal(view.since, '2027-01-02');
    const row = buildOverview({ live: { c1: s }, now: at('2027-01-02T09:00') });
    assert.equal(row.today, '2027-01-02'); assert.deepEqual(row.rows[0].money, view);
    assert.equal(JSON.stringify(s), before);
});

test('sharing over days always adds up, and very old days keep only their total', () => {
    const days = {}; money.spread(days, at('2026-12-01T05:13'), at('2026-12-08T17:41'), -1000.01);
    assert.equal(Math.round(Object.values(days).reduce((a, b) => a + b, 0) * 100) / 100, -1000.01);
    const s = session(0); money.begin(s, at('2027-01-01T12:00'));
    for (let i = 0; i < money.KEEP_DAYS + 5; i++) { s.stats.totalReturned += 10; money.count(s, at('2027-01-01T12:00') + i * 86400000); }
    const view = money.view(s);
    assert.equal(view.days.length, money.KEEP_DAYS); assert.equal(view.older, 50);
});

test('the bot counts after settling and before both wipes, and saves the record', () => {
    const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8').replace(/\r\n/g, '\n');
    assert.match(source, /memberMoney\.count\(session\);\n\n    session\.balanceVerification\.pendingWinSync = false/);
    for (const wipe of source.matchAll(/\n(.*)\n\s*ownerHold\.startSession\((\w+), 'wipe'\)/g)) assert.ok(wipe[1].includes(`memberMoney.wiped(${wipe[2]})`));
    assert.equal(source.split('memberMoney.wiped(').length, 3);
    assert.ok(source.includes('money: session.money || null') && source.includes('session.money = saved.money'));
});

test('the owner’s date range: ready choices, two presses on the calendar, totals and bars', async () => {
    const { bars, chooseDay, moneyIn, presetRange } = await import('./web/src/money-range.js');
    const record = { since: '2027-01-01', older: 1000, days: [['2026-12-20', -400], ['2026-12-31', 300], ['2027-01-02', 150]] };
    assert.deepEqual(presetRange('week', '2027-01-02'), { from: '2026-12-27', to: '2027-01-02' });
    assert.deepEqual(presetRange('yesterday', '2027-01-01'), { from: '2026-12-31', to: '2026-12-31' });
    const week = moneyIn(record, presetRange('week', '2027-01-02'));
    assert.deepEqual([week.total, week.up, week.down, week.estimated], [450, 2, 0, true]);
    assert.equal(moneyIn(record, presetRange('all', '2027-01-02', '2026-12-20')).total, 1050);
    assert.equal(moneyIn(record, { from: '2026-12-21', to: '2026-12-22' }), null);
    assert.equal(moneyIn(null, presetRange('all', '2027-01-02')), null);
    const open = chooseDay({ from: 'x', to: 'y' }, '2026-12-31');
    assert.deepEqual(chooseDay(open, '2026-12-20'), { from: '2026-12-20', to: '2026-12-31' });
    assert.equal(bars(week.days, '2026-12-27', '2027-01-02').length, 7);
    const long = bars(record.days, '2026-10-01', '2027-01-02');
    assert.equal(long.length, 14); assert.equal(long.reduce((sum, b) => sum + b.total, 0), 50); assert.equal(long.at(-1).to, '2027-01-02');
});

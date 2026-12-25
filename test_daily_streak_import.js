'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { createDailyStreakArchive } = require('./daily-streak-archive');

// The worker's daily summaries do not include markets the website derives (BetZero Single).
// Before this, one missing market rejected the whole prediction snapshot with a 500.
test('imported daily summaries may omit a derived market but not a worker market', () => {
    const archive = createDailyStreakArchive(new DatabaseSync(':memory:'), ['betzero', 'bet49', 'betzeroSingle'], ['betzeroSingle']);
    const stats = { wins: 3, losses: 2, worstLosses: 1 };
    archive.importSummaries([{ day: '2026-11-19', draws: 5, markets: { betzero: stats, bet49: stats } }]);
    assert.deepEqual(archive.read('2026-11-19').markets, { betzero: stats, bet49: stats });
    assert.throws(() => archive.importSummaries([{ day: '2026-11-18', draws: 5, markets: { betzero: stats } }]), /Invalid daily market/);
    assert.throws(() => archive.importSummaries([{ day: '2026-11-18', draws: 5, markets: { betzero: stats, bet49: stats, betzeroSingle: { wins: 9, losses: 0, worstLosses: 0 } } }]), /Invalid daily market/);
});

test('the average worst streak a day leaves out today, short days and markets without picks', () => {
    const archive = createDailyStreakArchive(new DatabaseSync(':memory:'), ['betzero', 'bet49'], ['bet49']);
    const market = worstLosses => ({ wins: 900, losses: 700, worstLosses });
    archive.importSummaries([
        { day: '2026-12-01', draws: 1700, markets: { betzero: market(20) } },
        { day: '2026-12-02', draws: 1700, markets: { betzero: market(7) } },
        { day: '2026-12-03', draws: 1720, markets: { betzero: market(8), bet49: market(40) } },
        { day: '2026-12-04', draws: 1295 + 400, markets: { betzero: market(8), bet49: { wins: 0, losses: 0, worstLosses: 0 } } },
        { day: '2026-12-05', draws: 1000, markets: { betzero: { wins: 500, losses: 400, worstLosses: 99 } } },
        { day: '2026-12-06', draws: 1700, markets: { betzero: market(99) } }]);
    // 00:30 on 6 December in Nigeria is still 5 December in UTC.
    assert.deepEqual(archive.averages({ days: 3, now: Date.parse('2026-12-05T23:30:00Z') }),
        { days: 3, from: '2026-12-02', to: '2026-12-04', markets: { betzero: { average: 7.7, days: 3 }, bet49: { average: 40, days: 1 } } });
    // The next day joins the average by itself.
    assert.equal(archive.averages({ days: 3, now: Date.parse('2026-12-06T23:30:00Z') }).to, '2026-12-06');
    assert.deepEqual(createDailyStreakArchive(new DatabaseSync(':memory:'), ['betzero']).averages(), { days: 0, from: null, to: null, markets: {} });
});

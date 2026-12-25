'use strict';
// Automation runs added to the member's betting journal: a run opens on start, counts the settled
// bets of the automation, closes when automation stops or the session is wiped, and the website
// imports each finished run once.
const test = require('node:test'), assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const runs = require('./trading-runs');
const { createTradeJournal, entryFromRun } = require('./trade-journal');

const T = Date.UTC(2026, 11, 10, 9);
const MIN = 60000;
function member() {
    return { stats: { isHalted: true, haltReason: '', liveAccountBalance: 20000, balanceAt: T, totalReturned: 500 },
        config: { initialStakes: { sum: 200, color: 100 }, accumulatingProfit: { sum: true }, rollover: { enabled: false } },
        martingaleState: { sum: { localStep: 1 }, color: { localStep: 1 } }, masterState: { step: 1 },
        automationHistory: [{ drawId: '100', at: T - 10 * MIN, games: [{ game: 'hilo', result: 'WIN' }] }] };
}
const draw = (s, id, at, games) => s.automationHistory.unshift({ drawId: String(id), at, games });

test('a run counts only the bets settled after it started, and closes when automation stops', () => {
    const s = member();
    s.stats.isHalted = false;
    runs.open(s, T);
    assert.equal(s.tradingRun.startBalance, 20000);
    draw(s, 101, T + MIN, [{ game: 'hilo', result: 'LOSS' }]);
    s.martingaleState.sum.localStep = 2;
    draw(s, 102, T + 2 * MIN, [{ game: 'hilo', result: 'LOSS' }]);
    s.martingaleState.sum.localStep = 3;
    draw(s, 103, T + 3 * MIN, [{ game: 'hilo', result: 'WIN' }]);
    s.martingaleState.sum.localStep = 1;
    draw(s, 104, T + 4 * MIN, [{ game: 'hilo', result: 'PENDING' }]);   // not settled: not counted
    runs.check(s, T + 4 * MIN);
    runs.check(s, T + 4 * MIN);                                       // counting twice changes nothing
    assert.deepEqual([s.tradingRun.bets, s.tradingRun.wins, s.tradingRun.maxStep], [3, 1, 3]);
    // Take profit stops it: the run closes with the betting result of this run only.
    s.stats.totalReturned = 1300; s.stats.isHalted = true; s.stats.haltReason = '🎯 Take profit reached';
    s.stats.liveAccountBalance = 20800; s.stats.balanceAt = T + 5 * MIN;
    runs.check(s, T + 5 * MIN);
    assert.equal(s.tradingRun, null);
    const [run] = runs.pending(s);
    assert.deepEqual({ ...run, games: undefined }, { key: String(T), startedAt: T, endedAt: T + 5 * MIN, startBalance: 20000, endBalance: 20800, profit: 800,
        bets: 3, wins: 1, maxStep: 3, market: 'hilo', baseStake: 200, staking: 'accumulating', games: undefined, reason: 'Take profit reached' });
});

test('runs with no settled bet are dropped; several markets are "mixed"; a wipe closes the run', () => {
    const s = member();
    s.stats.isHalted = false;
    runs.open(s, T);
    s.stats.isHalted = true;
    runs.check(s, T + MIN);
    assert.deepEqual(runs.pending(s), []);                            // started and stopped without a bet
    s.stats.isHalted = false;
    runs.open(s, T + 2 * MIN);
    draw(s, 101, T + 3 * MIN, [{ game: 'hilo', result: 'WIN' }, { game: 'rainbow', result: 'LOSS' }]);
    runs.close(s, 'Session wiped', T + 4 * MIN);
    assert.deepEqual([runs.pending(s)[0].market, runs.pending(s)[0].baseStake, runs.pending(s)[0].staking, runs.pending(s)[0].bets], ['mixed', 100, 'martingale', 2]);
});

test('a session already running gets a run on the next check', () => {
    const s = member();
    s.stats.isHalted = false;
    runs.check(s, T);
    assert.equal(s.tradingRun.startedAt, T);
});

test('the website imports each finished run once, even after the member deletes it', () => {
    const db = new DatabaseSync(':memory:');
    const journal = createTradeJournal(db);
    const run = { key: String(T), startedAt: T, endedAt: T + 60 * MIN, startBalance: 20000, endBalance: 20800, profit: 800, bets: 3, wins: 1, maxStep: 3,
        market: 'hilo', baseStake: 200, staking: 'accumulating', games: { hilo: 3 }, reason: 'Take profit reached' };
    assert.equal(journal.importRuns('a@x.com', [run], T + 61 * MIN), 1);
    assert.equal(journal.importRuns('a@x.com', [run], T + 62 * MIN), 0);
    const [entry] = journal.list('a@x.com');
    assert.deepEqual([entry.market, entry.startCapital, entry.endCapital, entry.profit, entry.baseStake, entry.staking, entry.maxStep, entry.bets, entry.wins, entry.source],
        ['hilo', 20000, 20800, 800, 200, 'accumulating', 3, 3, 1, 'automation']);
    assert.match(entry.note, /3 bets settled, 1 won/);
    assert.match(entry.note, /Ended: Take profit reached\. Account balance at the end: ₦20,800\./);
    journal.remove('a@x.com', entry.id);
    assert.equal(journal.importRuns('a@x.com', [run], T + 63 * MIN), 0);        // deleted stays deleted
    assert.equal(journal.importRuns('b@x.com', [run], T + 63 * MIN), 1);        // per account
    // Unknown capital: never imported, never retried.
    assert.equal(entryFromRun({ ...run, startBalance: null, endBalance: null }), null);
    // Capital from the end balance when the start was not known; the base stake is never above it.
    assert.deepEqual([entryFromRun({ ...run, startBalance: null, endBalance: 150, profit: -50, baseStake: 500 }).startCapital, entryFromRun({ ...run, startBalance: null, endBalance: 150, profit: -50, baseStake: 500 }).baseStake], [200, 200]);
});

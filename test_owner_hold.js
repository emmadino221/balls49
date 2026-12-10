'use strict';
// Owner pause / resume of a member's automation, and the 24-hour balance history.
const test = require('node:test'), assert = require('node:assert/strict');
const hold = require('./owner-hold');
const control = require('./automation-control');
const { buildOverview } = require('./automation-overview');

const session = () => ({ stats: { isHalted: false, haltReason: '' }, config: { enabledGames: {}, initialStakes: {}, maxSteps: {} },
    martingaleState: {}, masterState: { step: 1 }, pendingBetPayload: { drawId: 9 }, betExecutionClaim: null, failedBetRecovery: { retries: 1 },
    automationControl: { controller: 'website', revision: 1, executorAt: Date.now(), executorToken: '' } });

test('pause stops automation, drops a queued bet and locks every start', () => {
    const s = session();
    hold.pause(s, '  Talk to me first  ', 1000);
    assert.equal(s.stats.isHalted, true);
    assert.match(s.stats.haltReason, /^Paused by the site owner\. .* Note: Talk to me first$/);
    assert.equal(s.pendingBetPayload, null);
    assert.equal(s.failedBetRecovery, null);
    assert.deepEqual(s.ownerHold, { at: 1000, note: 'Talk to me first' });
    assert.throws(() => hold.assertCanStart(s), err => err.status === 423 && /Paused by the site owner/.test(err.message));
    // The website Start command is refused too.
    assert.throws(() => control.command(s, { dashboardAction: 'start', revision: 1 }, false, []), err => err.status === 423);
    assert.equal(control.view(s).ownerPaused, true);
});

test('a bet already placed is kept so it can settle', () => {
    const s = session();
    s.betExecutionClaim = { drawId: 9 };
    hold.pause(s);
    assert.deepEqual(s.pendingBetPayload, { drawId: 9 });
});

test('resume lifts the lock but leaves automation stopped', () => {
    const s = session();
    hold.pause(s);
    assert.equal(hold.resume(s), true);
    assert.equal(s.ownerHold, undefined);
    assert.equal(s.stats.isHalted, true);
    assert.equal(s.stats.haltReason, hold.RESUMED_MESSAGE);
    assert.doesNotThrow(() => hold.assertCanStart(s));
    assert.equal(hold.resume(s), false);
});

test('balance history keeps one reading per 5 minutes for 24 hours', () => {
    const s = session(), start = Date.UTC(2026, 11, 9, 0, 0);
    hold.recordBalance(s, 1000, start);
    hold.recordBalance(s, 1100, start + 60000);              // same 5-minute slot: replaces
    hold.recordBalance(s, 1200.555, start + 6 * 60000);      // next slot
    hold.recordBalance(s, -5, start + 7 * 60000);            // ignored
    assert.deepEqual(s.balanceHistory, [[start + 60000, 1100], [start + 6 * 60000, 1200.56]]);
    hold.recordBalance(s, 900, start + 25 * 3600000);         // a day later: old points drop off
    assert.deepEqual(s.balanceHistory, [[start + 25 * 3600000, 900]]);
    assert.deepEqual(hold.balanceHistory(s, start + 50 * 3600000), []);
});

test('the overview shows paused members with their note and balance history', () => {
    const s = session();
    s.stats.balanceAt = 5; s.stats.liveAccountBalance = 700;
    hold.recordBalance(s, 700, Date.now() - 1000);
    hold.pause(s, 'check stakes');
    const view = buildOverview({ storeUsers: [{ clientId: 'user_ext_' + 'a'.repeat(32), accountEmail: 'p@x.com', revokedAt: null, expiresAt: Date.now() + 1e9 }],
        live: { ['user_ext_' + 'a'.repeat(32)]: s } });
    const row = view.rows[0];
    assert.deepEqual([row.status, row.paused, row.pauseNote, row.balanceHistory.length], ['paused', true, 'check stakes', 1]);
    assert.equal(view.totals.paused, 1);
});

test('the worker enforces the pause on every way to start', () => {
    const source = require('fs').readFileSync(require('path').join(__dirname, 'bot.js'), 'utf8').replace(/\r\n/g, '\n');
    assert.ok(source.includes("if ((cfg.running === true || cfg.dashboardAction === 'start') && ownerHold.isPaused(session)) {\n                    return sendJson(res, 423,"));
    assert.ok(source.includes('if (cfg.running === true && !ownerHold.isPaused(session)) {'));
    assert.ok(source.includes("else if (cmd === '/resume' && ownerHold.isPaused(targetSession)) {"));
    assert.ok(source.includes('if (session.stats.isHalted || ownerHold.isPaused(session)) continue;'));
    assert.ok(source.includes('ownerHold: session.ownerHold || null,'));
    assert.ok(source.includes("if (saved.ownerHold && typeof saved.ownerHold === 'object') session.ownerHold = saved.ownerHold;"));
    assert.ok(source.includes("'POST /admin/automation-pause'"));
    const route = source.slice(source.indexOf("if (parsedUrl.pathname === '/admin/automation-pause'"));
    assert.ok(route.split('\n')[1].includes("if (!siteSession(req)?.admin) return sendJson(res, 401"));
    // Only isHalted = false assignments are the two guarded ones.
    assert.equal((source.match(/isHalted = false/g) || []).length, 2);
});

test('monitor sessions: start or wipe begins a new balance line and keeps the last one as a summary', () => {
    const hold = require('./owner-hold');
    const T = 1_800_000_000_000, MIN = 60000;
    const s = { stats: { isHalted: true, liveAccountBalance: 0, balanceAt: 0, totalReturned: 0 } };
    // Older session state: its first reading becomes the start.
    hold.recordBalance(s, 10000, T);
    hold.recordBalance(s, 10400, T + 10 * MIN);
    hold.recordBalance(s, 9800, T + 20 * MIN);
    assert.deepEqual(hold.sessionSummary(s).startBalance, 10000);
    // Start: the 10,000 -> 9,800 session is kept; the new one starts at the latest balance.
    // Its bets lost 150 (a 50 withdrawal makes the balance fall 200): P/L is the betting result.
    s.stats.liveAccountBalance = 9800; s.stats.balanceAt = T + 20 * MIN; s.stats.totalReturned = -150;
    hold.startSession(s, 'start', T + 21 * MIN);
    assert.deepEqual(s.pastSessions[0], { startedAt: T, endedAt: T + 20 * MIN, startBalance: 10000, endBalance: 9800, profit: -150, profitBasis: 'bets', endedBy: 'start' });
    assert.equal(hold.sessionSummary(s).profit, 0);                // the new session starts at 0
    s.stats.totalReturned = 1050;                                  // +1,200 in this session
    assert.deepEqual(hold.balanceHistory(s, T + 21 * MIN), [[T + 21 * MIN, 9800]]);
    assert.equal(hold.sessionSummary(s).startBalance, 9800);
    hold.recordBalance(s, 11000, T + 40 * MIN);
    // Wipe: kept too, newest first.
    s.stats.liveAccountBalance = 11000; s.stats.balanceAt = T + 40 * MIN;
    hold.startSession(s, 'wipe', T + 41 * MIN);
    assert.deepEqual(s.pastSessions.map(p => [p.startBalance, p.endBalance, p.profit, p.endedBy]), [[9800, 11000, 1200, 'wipe'], [10000, 9800, -150, 'start']]);
    s.stats.totalReturned = 0;                                     // what the wipe does next
    // A session with no change (wipe then start straight away) adds no row.
    hold.startSession(s, 'start', T + 42 * MIN);
    assert.equal(s.pastSessions.length, 2);
    // An old balance (over 10 minutes) is not used as the start; the next reading is.
    hold.startSession(s, 'start', T + 90 * MIN);
    assert.equal(hold.sessionSummary(s).startBalance, null);
    hold.recordBalance(s, 10500, T + 91 * MIN);
    assert.equal(hold.sessionSummary(s).startBalance, 10500);
});

test('monitor row: session profit is the betting result since the session start; totals count, never add', () => {
    const { buildOverview } = require('./automation-overview');
    const hold = require('./owner-hold');
    const now = Date.now();
    // Balances moved by deposits and withdrawals too; profit is the betting result (totalReturned).
    const member = (start, current, bets) => {
        const s = { stats: { isHalted: true, liveAccountBalance: current, balanceAt: now, totalReturned: bets }, config: {}, automationControl: {} };
        hold.recordBalance(s, start, now - 3600000); hold.recordBalance(s, current, now);
        return s;
    };
    const view = buildOverview({ live: { a: member(10000, 12500, 2500), b: member(5000, 4200, 300), c: member(3000, 3000, 0) } });
    const byId = Object.fromEntries(view.rows.map(r => [r.clientId, r]));
    assert.deepEqual([byId.a.sessionProfit, byId.b.sessionProfit, byId.c.sessionProfit], [2500, 300, 0]);   // b withdrew, but its bets are up
    assert.equal(byId.a.session.startBalance, 10000);
    assert.equal(byId.a.profit, undefined);                         // the old virtual figure is not shown
    assert.deepEqual([view.totals.inProfit, view.totals.inLoss, view.totals.profit], [2, 0, undefined]);
});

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

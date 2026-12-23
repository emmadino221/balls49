'use strict';
const test = require('node:test'), assert = require('node:assert/strict');

test('every step recovers the money spent before it and keeps the planned profit', async () => {
    const { stakeLadder, rollover, shownSteps } = await import('./web/src/stake-ladder.js');
    for (const [market, odds, bets] of [['betzero', 1.65, 1], ['bet49', 7.8, 1], ['rainbow', 1.5, 1], ['hilo', 2, 1], ['totalColor1', 3.8, 1]]) {
        const ladder = stakeLadder(market, 100, 8);
        assert.equal(ladder.length, 8); assert.equal(ladder[0].stake, 100);
        let spent = 0;
        for (const s of ladder) {
            spent += s.stake * bets;
            assert.ok(Math.abs(s.spent - spent) < .02, market);
            assert.ok(s.stake * odds - spent >= 100 * (odds - 1) - .05, `${market} step ${s.step}`);
        }
    }
    // Total Color bets on three colours: step 1 wins 0.80 of a stake, later steps only break even.
    const three = stakeLadder('totalColor', 100, 4);
    assert.deepEqual(three.map(s => [s.stake, s.spent, s.profit]), [[100, 300, 80], [375, 1425, 0], [1781.25, 6768.75, 0], [8460.94, 32151.57, 0]]);
    assert.deepEqual(stakeLadder('hilo', 50, 4).map(s => s.stake), [50, 100, 200, 400]);
    assert.equal(stakeLadder('totalColor1', 100, 6).at(-1).stake, globalThis.TC1Staking.stakeAtStep(100, 6));
    assert.equal(stakeLadder('bet49', 100, 6, 'accumulating').at(-1).stake, globalThis.Bet49Staking.stakeAtStep(100, 6, 'accumulating'));
    for (const bad of ['', 0, -5, 'x']) assert.deepEqual(stakeLadder('betzero', bad, 5), []);
    assert.deepEqual(stakeLadder('betzeroSingle', 100, 5), []);
    assert.deepEqual(rollover(1000, 2).map(r => r.amount), [1000, 1100, 1210]);
    const long = stakeLadder('hilo', 1, 14);
    assert.deepEqual(shownSteps(long, 1).map(s => s.step), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.ok(shownSteps(long, 12).some(s => s.step === 12)); assert.equal(shownSteps(long, 12).length, 8);
});

test('the owner overview counts every member once and lists the plans that end next', async () => {
    const { daysLeft, endingNext, planParts, signupWeeks } = await import('./web/src/owner-overview.js');
    const now = Date.parse('2026-12-23T12:00:00Z'), D = 86400000;
    const user = (email, tier, left, joined) => ({ email, plan: { tier }, expiresAt: left === null ? 0 : now + left * D, createdAt: new Date(now - joined * D).toISOString() });
    const users = [user('a', 'elite', 20, 1), user('b', 'premium', 2.5, 8), user('c', 'trial', null, 0), user('d', 'premium', -1, 70), user('e', 'trial', 5, 3)];
    assert.deepEqual(planParts(users, now).map(p => p.count), [1, 1, 2, 1]);
    assert.deepEqual(endingNext(users, now).map(u => u.email), ['b', 'a']);
    assert.equal(daysLeft(now + 2.5 * D, now), 3); assert.equal(daysLeft(now - 1, now), 0); assert.equal(daysLeft(undefined, now), 0);
    const weeks = signupWeeks(users, 8, now);
    assert.equal(weeks.length, 8); assert.deepEqual(weeks.slice(-2).map(w => w.count), [1, 3]);
    assert.equal(weeks.at(-1).label, '17/12');
});

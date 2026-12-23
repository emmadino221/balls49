'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { snapshot, restore } = require('./bet-in-flight');
const token = 'a'.repeat(32);
const session = extra => ({ lastBetDrawId: '99', betExecutionClaim: { drawId: '100', token }, pendingBetPayload: { action: 'EXECUTE_BET', drawId: 100, stake: 500 }, ...extra });
const restart = s => { const saved = JSON.parse(JSON.stringify({ b: snapshot(s) })).b, next = { lastBetDrawId: s.lastBetDrawId }; restore(next, saved); return next; };

test('a claimed bet survives a restart, so its report is still accepted', () => {
    const next = restart(session());
    assert.deepEqual(next.betExecutionClaim, { drawId: '100', token });
    assert.equal(next.pendingBetPayload.stake, 500);
});
test('an unclaimed, refresh-only, mismatched or already counted bet is not brought back', () => {
    for (const s of [session({ betExecutionClaim: null }), session({ pendingBetPayload: { action: 'REFRESH_BALANCE', drawId: 100 } }),
        session({ betExecutionClaim: { drawId: '101', token } }), session({ lastBetDrawId: '100' })]) {
        const next = restart(s);
        assert.equal(next.betExecutionClaim, null); assert.equal(next.pendingBetPayload, null);
    }
    const old = {}; restore(old, undefined);        // state saved before this existed
    assert.equal(old.pendingBetPayload, null);
});

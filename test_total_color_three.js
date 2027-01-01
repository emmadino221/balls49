'use strict';
const test = require('node:test'), assert = require('node:assert/strict');

test('Total Color 3-way: every step recovers all losses plus the first profit once per step', async () => {
    const { BETS, nextStake, targetProfit, netResult } = await import('./web/src/total-color-three.js');
    for (const base of [50, 500, 333, 0.4]) {
        let losses = 0;
        for (let step = 1; step <= 12; step++) {
            const stake = nextStake(base, losses, step - 1), target = Math.ceil(base) * 0.8 * step;
            // What the game really does: 3 stakes out, 3.80 of one stake back.
            const real = stake * 3.8 - stake * BETS - losses;
            assert.ok(Math.abs(real - netResult(stake, losses)) < 0.01);
            assert.ok(Math.abs(targetProfit(base, step - 1) - target) < 1e-6);
            assert.ok(real >= target - 0.01 && real < target + 0.81, `${base} step ${step}: ${real} for ${target}`);
            losses += stake * BETS;
        }
    }
    assert.deepEqual([nextStake(500, 0, 0), nextStake(500, 1500, 1), nextStake(500, 1500 + 8625, 2)], [500, 2875, 14157]);
});
test('Total Color 3-way: nothing is calculated from bad or too large amounts', async () => {
    const { nextStake } = await import('./web/src/total-color-three.js');
    for (const args of [[0, 0, 0], [NaN, 0, 0], [500, -1, 1], [500, 0, -1], [500, 1e16, 3], [Infinity, 0, 0]]) assert.equal(nextStake(...args), 0);
});

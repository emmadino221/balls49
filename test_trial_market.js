'use strict';
// Free trial: sign in, then one market per account per draw.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { createTrialMarkets } = require('./trial-market');

test('guests are asked to sign in', () => {
    assert.deepEqual(createTrialMarkets().claim(null, 100, 'betzero'), { signIn: true });
});

test('the first market asked for in a draw is kept; others are refused', () => {
    const t = createTrialMarkets();
    assert.equal(t.claim('a@x.com', 100, 'hilo'), null);
    assert.equal(t.claim('A@x.com', 100, 'hilo'), null);                    // repeat polls are fine
    assert.deepEqual(t.claim('a@x.com', 100, 'betzero'), { market: 'hilo' });
    assert.equal(t.claim('b@x.com', 100, 'betzero'), null);                 // each account separately
    assert.equal(t.claim('a@x.com', 101, 'betzero'), null);                 // a new draw, a new choice
});

test('only recent draws are remembered', () => {
    const t = createTrialMarkets(3);
    for (let id = 1; id <= 5; id++) t.claim('a@x.com', id, 'hilo');
    assert.equal(t.claim('a@x.com', 1, 'betzero'), null);                   // draw 1 was forgotten
    assert.deepEqual(t.claim('a@x.com', 5, 'betzero'), { market: 'hilo' });
});

test('the live prediction route applies it to everyone without full access, except the owner', () => {
    const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8');
    assert.ok(source.includes("const trialBlock = !fullAccess && !session?.admin ? trialMarkets.claim(account?.email, lastPrediction.drawId, planMarket) : null;"));
    assert.ok(source.includes('if (trialBlock) {'));
});

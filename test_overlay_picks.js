'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const { overlayPicks } = require('./overlay-picks');
const picks = { betzero: [3, 25, 38, 49], bet49: [12], betzeroSingle: 44, rainbow: 'blue', totalColor: { status: 'ACTIVE', topColors: ['Red', 'blue', 'black'], noWinColor: 'green' }, totalColor1: { status: 'SKIP', top1: [] }, hilo: 'LOW' };
const session = (enabled, extra = {}) => ({ config: { enabledGames: Object.fromEntries(enabled.map(k => [k, true])) }, pendingBetPayload: null, lastBetDrawId: null, lastBetDetails: null, ...extra });

test('one row for each game that is on, with its pick', () => {
    const out = overlayPicks(session(['u4', 'color', 'sum', 'totalColor', 'totalColor1']), 7, picks);
    assert.equal(out.drawId, '7');
    assert.deepEqual(out.games.map(g => [g.name, g.pick]), [['BetZero', { numbers: [3, 25, 38, 49] }], ['Rainbow', { colours: ['blue'] }], ['High / Low', { side: 'LOW' }],
        ['Total Color 3-Way', { colours: ['red', 'blue', 'black'], not: 'green' }], ['Winning Color', null]]);
    assert.ok(out.games.every(g => g.betting === false));
    assert.equal(overlayPicks(session([]), 7, picks), null);
    assert.equal(overlayPicks(session(['u4']), null, picks), null);
});
test('betting only when a bet on this very draw is queued or placed', () => {
    const on = (extra, rollover) => overlayPicks(session(['u4', 'color'], extra), 7, picks, rollover).games.map(g => g.betting);
    assert.deepEqual(on({ pendingBetPayload: { drawId: '7', stake: 100, colorStake: 0 } }), [true, false]);
    assert.deepEqual(on({ pendingBetPayload: { drawId: '6', stake: 100, colorStake: 50 } }), [false, false], 'a bet on an earlier draw');
    assert.deepEqual(on({ lastBetDrawId: '7', lastBetDetails: { games: ['color'] } }), [false, true]);
    assert.deepEqual(on({ lastBetDrawId: '6', lastBetDetails: { games: ['color'] } }), [false, false]);
    assert.deepEqual(on({ lastBetDrawId: '7', lastBetDetails: { games: [], rollover: { number: 44 } } }, true), [false, false, true]);
    assert.deepEqual(overlayPicks(session([]), 7, picks, true).games[0].pick, { numbers: [44] });
});
test('the bot sends the picks this session plays', () => {
    const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8');
    assert.ok(source.includes('livePicks: livePred ? overlayPicks(session, lastPredData.drawId, publicLivePicks(rolloverPred(session, livePred, lastPredData.drawId)), betzeroRollover.enabled(session)) : null,'));
});

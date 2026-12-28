'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const load = () => import('./web/src/bet49-four.js');

test('chances: exact for 4 numbers in 6 of 49', async () => {
    const f = await load();
    assert.ok(Math.abs(f.HIT_CHANCES.reduce((a, b) => a + b) - 1) < 1e-12);
    assert.ok(Math.abs(f.LOSS_CHANCE - 8145060 / 13983816) < 1e-12);
    // The average return worked out from the chances matches the per-number formula.
    const average = f.HIT_CHANCES.reduce((sum, p, hits) => sum + p * f.netResult(1, hits), 0) / 4;
    assert.ok(Math.abs(average - f.AVERAGE_RETURN) < 0.002);
});
test('results: every number that comes out pays 7.80', async () => {
    const f = await load();
    assert.deepEqual([0, 1, 2, 3, 4].map(h => f.netResult(100, h)), [-400, 380, 1160, 1940, 2720]);
});
test('one number out recovers every earlier loss plus the target profit, at every step', async () => {
    const f = await load();
    for (const mode of ['fixed', 'accumulating']) for (const base of [50, 100, 137]) {
        let lost = 0;
        for (let losses = 0; losses < 10; losses++) {
            const stake = f.nextStake(base, lost, losses, mode), target = mode === 'accumulating' ? base * 3.8 * (losses + 1) : losses ? base : base * 3.8;
            const net = f.netResult(stake, 1, lost);
            assert.ok(net >= target - 0.01 && net < target + 3.81, `${mode} ${base} step ${losses + 1}: ${net} for ${target}`);
            lost += stake * 4;
        }
    }
    // 50 per number: the first win pays 190; after one loss (200 down) the next win leaves 50 up.
    assert.equal(f.netResult(50, 1), 190);
    assert.equal(f.nextStake(50, 200, 1, 'fixed'), 66);
    assert.ok(f.netResult(66, 1, 200) >= 50);
    // One number is unchanged: it still aims for the first step's profit.
    assert.equal(globalThis.Bet49Staking.nextStake(100, 100, 1, 'fixed'), 115);
});

// The worker's own functions, run on one session.
const fs = require('fs'), path = require('path'), vm = require('vm');
const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8').replace(/\r\n/g, '\n');
const cut = name => { const start = source.indexOf(`function ${name}(`); assert.ok(start >= 0, name); return source.slice(start, source.indexOf('\n}\n', start) + 3); };
const tests = source.slice(source.indexOf('function sessionPred('), source.indexOf('\n}\n', source.indexOf('function passesLogicGate(')) + 3);
const nums = v => [...new Set((Array.isArray(v) ? v : v == null ? [] : [v]).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 49))];
const session = (config = {}) => ({ stats: {}, balanceVerification: {}, wallets: { bet49: { bankroll: 0, odds: 7.8 } }, userTracker: { bet49: { step: 1 } }, cooldowns: {}, sniperState: {}, masterState: {},
    martingaleState: { bet49: { active: true, localStep: 1 }, sum: {}, u4: {}, color: {}, totalColor: {}, totalColor2: {}, totalColor1: {} },
    config: { initialStakes: { bet49: 100 }, maxSteps: { bet49: 8 }, enabledGames: { bet49: true }, logicFilter: { bet49: ['LAST_DRAW'] }, bet49ProfitMode: 'fixed', bet49Test: true, ...config } });
// Fast's and Slow's saved picks for draw 1.
const logicState = { keys: ['betzero:FAST_STAY', 'betzero:SLOW_STAY', 'bet49:FAST_FOUR'], draws: [[1, '10,11,12,13|20,21,22,23|10,11,12,13', null]] };
function worker(s) {
    const ctx = vm.createContext({ logicPlay: require('./logic-play'), logicTracker: require('./logic-tracker'), logicState: require('./logic-tracker').clean(logicState), logicFilter: require('./logic-filter'), Bet49Staking: require('./balls49-extension/bet49-staking'),
        automationStrategy: { ...require('./automation-strategy'), stake: () => null }, accumulatingProfit: { quote: () => null },
        bet49Numbers: nums, getSession: () => s, lastPrediction: { drawId: 1, pred: { bet49Pick: [26] } } });
    vm.runInContext(tests + cut('getMartingaleStake'), ctx);
    return ctx;
}
test('worker: the test plays Fast\'s 4 numbers for that session only', () => {
    const s = session(), w = worker(s), shared = { bet49Pick: [26], betzeroStatus: 'ACTIVE', unlikely4: [1] };
    assert.deepEqual([...w.sessionPred(s, shared, 1).bet49Pick], [10, 11, 12, 13]);
    assert.equal(w.sessionPred(s, shared, 1).unlikely4, shared.unlikely4, 'BetZero is untouched');
    assert.deepEqual([...w.sessionPred(s, shared, 2).bet49Pick], [], 'no Fast pick: no bet');
    assert.deepEqual([...w.sessionPred(session({ suggestionStrategy: {} }), shared, 1).bet49Pick], [], 'not under a plan that must be saved again');
    assert.equal(w.sessionPred(session({ suggestionStrategy: { extension: true } }), shared, 1), shared, 'a plan in use plays the live prediction');
    assert.equal(w.sessionPred(session({ bet49Test: false }), shared, 1), shared, 'other sessions are untouched');
    assert.deepEqual(shared.bet49Pick, [26]);
    assert.equal(w.passesLogicGate(s, 'bet49'), true);
});
test('worker: the stake per number follows the calculator, and one number stays as it was', async () => {
    const f = await load();
    for (const mode of ['fixed', 'accumulating']) {
        const s = session({ bet49ProfitMode: mode }), w = worker(s), state = s.martingaleState.bet49;
        let lost = 0;
        for (let i = 0; i < 7; i++) {
            state.cycleLosses = lost; state.cycleBets = i;
            const stake = w.getMartingaleStake('x', 'bet49', i + 1).stake;
            assert.equal(stake, f.nextStake(100, lost, i, mode));
            lost += stake * 4;
        }
    }
    const one = session({ bet49Test: false }); one.martingaleState.bet49.cycleLosses = 100; one.martingaleState.bet49.cycleBets = 1;
    assert.equal(worker(one).getMartingaleStake('x', 'bet49', 2).stake, 115);
});
test('worker: a settled draw pays each number that came out and counts all 4 stakes as lost otherwise', () => {
    const settle = (s, balls) => {
        const credited = [], noop = new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : noop, apply: () => undefined });
        const known = { bet49Numbers: nums, clientId: 'x', session: s, Math, Number, Object, Array, String, JSON, Set, Date, console, dailyPendingSettlements: [],
            getSniperSettings: () => ({ enabled: false }), getMartingaleStake: () => ({ stake: 100 }), betzeroRollover: { settle: () => null }, logicPlay: require('./logic-play') };
        const scope = new Proxy(known, { has: (t, k) => typeof k === 'string', get: (t, k) => k === Symbol.unscopables ? undefined : k in t ? t[k] : k in globalThis ? globalThis[k] : noop });
        s.lastBetDrawId = '1';
        s.lastBetDetails = { drawId: '1', stakes: { bet49: 100 }, odds: { bet49: 7.8 }, games: ['bet49'], bet49Numbers: [10, 11, 12, 13] };
        s.stats = { virtualBalance: 1000, initialVirtualBalance: 1400, wins: 0, losses: 0 };
        new Function('scope', `with (scope) { return (${cut('evaluateSessionBets')}); }`)(scope)('x', s, { drawId: '1', predicted: { bet49: [] }, result: { bet49: 'SKIP', balls }, steps: {} });
        return s;
    };
    const two = settle(session(), [10, 11, 1, 2, 3, 4]);
    assert.equal(two.stats.virtualBalance, 1000 + 1560, 'two numbers out: 2 x 780 back');
    assert.equal(two.martingaleState.bet49.cycleLosses, 0);
    const one = settle(session(), [10, 1, 2, 3, 4, 5]);
    assert.equal(one.stats.virtualBalance, 1000 + 780);
    const none = settle(session(), [1, 2, 3, 4, 5, 6]);
    assert.equal(none.stats.virtualBalance, 1000);
    assert.equal(none.martingaleState.bet49.cycleLosses, 400);
    assert.equal(none.martingaleState.bet49.cycleBets, 1);
    assert.equal(none.martingaleState.bet49.localStep, 2);
});

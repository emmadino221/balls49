'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('fs'), path = require('path'), vm = require('vm');
const logic = require('./logic-filter');
const rules = require('./adaptive-rules');
const extension = require('./balls49-extension/logics.js');
const control = require('./automation-control');
const pred = (betzero, more = {}) => ({ adaptive: { rules: { ...rules.DEFAULT, betzero } }, ...more });

test('nothing saved plays every logic, as before', () => {
    for (const rule of rules.RULES.betzero) for (const saved of [undefined, null, {}, 'x', { rainbow: [] }]) assert.equal(logic.allows(saved, 'u4', pred(rule)), true);
});
test('only ticked logics play, per game', () => {
    const f = { betzero: ['COLDEST'] };
    assert.equal(logic.allows(f, 'u4', pred('COLDEST')), true);
    assert.equal(logic.allows(f, 'u4', pred('HOTTEST')), false);
    assert.equal(logic.allows(f, 'color', pred('HOTTEST')), true, 'other games are untouched');
    assert.equal(logic.allows({ betzero: [] }, 'u4', pred('COLDEST')), false, 'none ticked never plays');
    assert.equal(logic.allows(f, 'u4', {}), true, 'without saved rules the picks used the default, Cold');
    assert.equal(logic.allows({ betzero: ['HOTTEST'] }, 'u4', {}), false);
});
test('saving keeps known logics only and drops a fully ticked game', () => {
    assert.deepEqual(logic.normalize({ betzero: ['COLDEST', 'NOPE'], bet49: [...rules.RULES.bet49], hilo: [], other: ['X'] }), { betzero: ['COLDEST'], hilo: [] });
});
test('extensions before 4.2 do not know Learning: all their logics ticked still plays every logic', () => {
    const old = { betzero: rules.RULES.betzero.filter(r => !r.startsWith('LEARNED')), rainbow: ['MOST_WINS'] };
    assert.deepEqual(logic.fromExtension(old), { rainbow: ['MOST_WINS'] });
    assert.deepEqual(logic.fromExtension(old, 2), old, '4.2 left Learning out on purpose');
    assert.deepEqual(extension.upgrade(old), { rainbow: ['MOST_WINS'] });
    assert.deepEqual(extension.upgrade(old, 2), old);
    assert.equal(extension.ticked(extension.upgrade(old), 'betzero', 'LEARNED'), true);
});
test('4.2 does not know Highest: all its logics ticked, Learning included, still plays every logic', () => {
    const old = { betzero: rules.RULES.betzero.filter(r => r !== 'LEARNED_HIGHEST'), rainbow: ['MOST_WINS'] };
    for (const read of [logic.fromExtension, extension.upgrade]) {
        assert.deepEqual(read(old, 2), { rainbow: ['MOST_WINS'] });
        assert.deepEqual(read(old, 3), old, '4.3 left Highest out on purpose');
    }
});
test('4.3 knows Learning only for BetZero, Rainbow and Total Color: the other games fully ticked still play every logic', () => {
    const without = m => rules.RULES[m].filter(r => r !== 'LEARNED');
    const old = { bet49: without('bet49'), hilo: without('hilo'), totalColor1: without('totalColor1'), rainbow: without('rainbow') };
    for (const read of [logic.fromExtension, extension.upgrade]) {
        assert.deepEqual(read(old, 3), { rainbow: old.rainbow }, 'Rainbow left Learning out on purpose');
        assert.deepEqual(read(old, 4), old);
    }
});
test('the waiting message names the logics', () => assert.equal(logic.describe({ betzero: ['COLDEST', 'LAST_DRAW'] }, 'u4', pred('HOTTEST')), 'now Hot, you ticked Cold or Repeat'));
test('the extension lists exactly the logics the bot uses', () => {
    assert.deepEqual(extension.GAMES.map(g => g.market).sort(), [...logic.MARKETS].sort());
    for (const g of extension.GAMES) {
        assert.deepEqual(g.rules.map(r => r.rule), rules.RULES[g.market], g.market);
        for (const r of g.rules) assert.deepEqual(r, rules.tag(r.rule));
    }
    assert.deepEqual(extension.SINGLE, rules.RULES.betzeroSingle.map(rules.tag), 'the rollover\'s choices');
    assert.equal(extension.limits({ betzero: ['COLDEST'] }), true);
    assert.equal(extension.limits(rules.RULES), false);
});
test('settings carry the ticks; a page that does not send them keeps them', () => {
    const s = { config: { initialStakes: {}, maxSteps: {}, enabledGames: {}, logicFilter: { betzero: ['COLDEST'] } } };
    assert.deepEqual(control.settings(s).logicFilter, { betzero: ['COLDEST'] });
    const names = logic.MARKETS, zero = Object.fromEntries(names.map(n => [n, 0]));
    const settings = { stakes: zero, gameSteps: zero, enabledGames: {}, takeProfit: 0, stopLoss: 0, cbMaxLosses: 0, cbCooldown: 0, hiloMultiplier: 2 };
    const session = () => ({ stats: { isHalted: true }, martingaleState: {}, config: { initialStakes: {}, maxSteps: {}, enabledGames: {}, optimizerGate: {} }, automationControl: { controller: 'website', revision: 1, executorAt: Date.now() } });
    const save = extra => control.command(session(), { dashboardAction: 'save', revision: 1, settings: { ...settings, ...extra } }).config;
    assert.equal('logicFilter' in save({}), false);
    assert.deepEqual(save({ logicFilter: { betzero: ['HOTTEST'] } }).logicFilter, { betzero: ['HOTTEST'] });
});

// The real betting loop from bot.js (individual games), run draw by draw.
test('worker: bets on Cold, waits on Hot with the recovery step kept, carries on when Cold returns, and Max Step still stops', () => {
    const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8').replace(/\r\n/g, '\n');
    const start = source.indexOf("                    ['u4', 'bet49', 'color', 'sum', 'totalColor', 'totalColor1'].forEach(key => {\n                        if (session.config.enabledGames[key]) {");
    const end = source.indexOf('\n                    });\n', start);
    assert.ok(start > 0 && end > start);
    const gate = source.slice(source.indexOf('function sessionPred('), source.indexOf('\n}\n', source.indexOf('function passesLogicGate(')) + 3);
    const yes = () => true;
    const state = () => ({ localStep: 1, active: false });
    const session = { stats: {}, cooldowns: {}, martingaleState: { u4: state() },
        config: { enabledGames: { u4: true }, maxSteps: { u4: 3 }, initialStakes: { u4: 100 }, logicFilter: { betzero: ['COLDEST'] } } };
    const ctx = vm.createContext({ logicFilter: logic, logicPlay: require('./logic-play'), session, nextId: '1', clientId: 'x', followBest: false, bestCandidates: [], localMlScores: {}, lastPrediction: null,
        passesStrategyFilter: yes, sniperAllowsEntry: yes, gapEntry: { reason: () => null }, automationStrategy: require('./automation-strategy'), clearStrandedStates() {},
        sendSessionDM: async () => {}, bet49Numbers: () => [], passesSummaryModelGate: yes, passesOptimizerGate: yes, passesTipGate: yes, followWait: () => null, warningRest: () => null,
        getMartingaleStake: (id, key, step) => ({ stake: [100, 254, 645][step - 1] }) });
    vm.runInContext(gate, ctx);
    const draw = rule => {
        ctx.lastPrediction = { drawId: '1', pred: pred(rule, { betzeroStatus: 'ACTIVE', unlikely4: [1, 2, 3, 4] }) };
        ctx.pred = ctx.lastPrediction.pred; ctx.payloadStakes = { u4: 0 }; ctx.payloadGenerated = false;
        vm.runInContext(source.slice(start, end) + '\n});', ctx);
        return ctx.payloadStakes.u4;
    };
    assert.equal(draw('COLDEST'), 100);
    session.martingaleState.u4.localStep = 2;               // the bet lost
    assert.equal(draw('HOTTEST'), 0, 'Hot is not ticked');
    assert.equal(draw('LAST_DRAW'), 0);
    assert.equal(session.martingaleState.u4.localStep, 2, 'the step is kept');
    assert.equal(draw('COLDEST'), 254, 'the recovery carries on');
    ctx.followWait = () => ({ won: 1, wins: 2 });
    assert.equal(draw('COLDEST'), 0, 'Follow wins: no bet while it waits');
    assert.equal(session.martingaleState.u4.localStep, 2, 'and the step is kept');
    ctx.followWait = () => null;
    ctx.warningRest = () => ({ lost: 3, from: 3 });
    assert.equal(draw('COLDEST'), 0, 'paused by its losing streak warning');
    ctx.warningRest = () => null;
    assert.equal(draw('COLDEST'), 254);
    session.martingaleState.u4.localStep = 4;
    assert.equal(draw('HOTTEST'), 0);
    assert.equal(session.stats.isHalted, true, 'past Max Step it stops at once, whatever the logic');
});

// Test a logic (extension 2.9): one session bets Fast's or Slow's numbers every draw.
test('worker: a logic test bets Fast\'s numbers on every draw, only for that session, and settles on them', () => {
    const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8').replace(/\r\n/g, '\n');
    const from = source.indexOf('function sessionPred(');
    const helpers = source.slice(from, source.indexOf('\n}\n', source.indexOf('function passesLogicGate(')) + 3);
    const start = source.indexOf("                    ['u4', 'bet49', 'color', 'sum', 'totalColor', 'totalColor1'].forEach(key => {\n                        if (session.config.enabledGames[key]) {");
    const end = source.indexOf('\n                    });\n', start);
    const tracker = require('./logic-tracker');
    const yes = () => true;
    const make = logicTest => ({ stats: {}, cooldowns: {}, martingaleState: { u4: { localStep: 1, active: false } },
        config: { enabledGames: { u4: true }, maxSteps: { u4: 3 }, initialStakes: { u4: 100 }, logicFilter: { betzero: ['COLDEST'] }, logicTest } });
    const ctx = vm.createContext({ logicFilter: logic, logicPlay: require('./logic-play'), logicTracker: tracker,
        logicState: tracker.clean({ keys: ['betzero:FAST_STAY', 'betzero:SLOW_STAY'], draws: [[1, '10,11,12,13|20,21,22,23', null]] }),
        nextId: '1', clientId: 'x', followBest: false, bestCandidates: [], localMlScores: {}, lastPrediction: null,
        passesStrategyFilter: yes, sniperAllowsEntry: yes, gapEntry: { reason: () => null }, automationStrategy: require('./automation-strategy'), clearStrandedStates() {},
        sendSessionDM: async () => {}, bet49Numbers: () => [], passesSummaryModelGate: yes, passesOptimizerGate: yes, passesTipGate: yes, followWait: () => null, warningRest: () => null,
        getMartingaleStake: (id, key, step) => ({ stake: [100, 254, 645][step - 1] }) });
    vm.runInContext(helpers, ctx);
    const shared = pred('HOTTEST', { betzeroStatus: 'ACTIVE', unlikely4: [1, 2, 3, 4].map(number => ({ number })) });
    const draw = (session, drawId = '1') => {
        ctx.session = session;
        ctx.lastPrediction = { drawId, pred: shared };
        ctx.pred = ctx.sessionPred(session, shared, drawId); ctx.payloadStakes = { u4: 0 }; ctx.payloadGenerated = false;
        vm.runInContext(source.slice(start, end) + '\n});', ctx);
        return { stake: ctx.payloadStakes.u4, numbers: ctx.pred.unlikely4.map(x => x.number), status: ctx.pred.betzeroStatus };
    };
    assert.deepEqual(draw(make('FAST_STAY')), { stake: 100, numbers: [10, 11, 12, 13], status: 'ACTIVE' }, 'Hot is not ticked, but the test plays Fast');
    assert.deepEqual(draw(make('SLOW_STAY')).numbers, [20, 21, 22, 23]);
    assert.deepEqual(draw(make(null)), { stake: 0, numbers: [1, 2, 3, 4], status: 'ACTIVE' }, 'without a test: the shared pick and the ticks, as before');
    assert.deepEqual(draw(make('NOPE')).numbers, [1, 2, 3, 4]);
    assert.deepEqual(shared.unlikely4.map(x => x.number), [1, 2, 3, 4], 'the shared prediction is not changed');
    const none = draw(make('FAST_STAY'), '2');
    assert.equal(none.status, 'SKIP', 'no Fast pick for the draw: BetZero waits');
    assert.equal(none.stake, 0);
    // The automation history settles a test bet on its own numbers.
    const s = {};
    control.record(s, 1, { games: ['u4'], stakes: { u4: 100 }, ownPicks: { u4: [10, 11, 12, 13] } }, { betzero: [10, 11, 12, 13] });
    control.settle(s, { drawId: 1, result: { betzero: 'LOSS', balls: [1, 2, 3, 4, 5, 6] } });
    assert.equal(s.automationHistory[0].games[0].result, 'WIN');
    // The bot settles it on the balls too: test_logic_play.js.
});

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
test('the waiting message names the logics', () => assert.equal(logic.describe({ betzero: ['COLDEST', 'LAST_DRAW'] }, 'u4', pred('HOTTEST')), 'now Hot, you ticked Cold or Repeat'));
test('the extension lists exactly the logics the bot uses', () => {
    assert.deepEqual(extension.GAMES.map(g => g.market).sort(), [...logic.MARKETS].sort());
    for (const g of extension.GAMES) {
        assert.deepEqual(g.rules.map(r => r.rule), rules.RULES[g.market], g.market);
        for (const r of g.rules) assert.deepEqual(r, rules.tag(r.rule));
    }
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
    const gate = source.slice(source.indexOf('function passesLogicGate('), source.indexOf('\n}\n', source.indexOf('function passesLogicGate(')) + 3);
    const yes = () => true;
    const state = () => ({ localStep: 1, active: false });
    const session = { stats: {}, cooldowns: {}, martingaleState: { u4: state() },
        config: { enabledGames: { u4: true }, maxSteps: { u4: 3 }, initialStakes: { u4: 100 }, logicFilter: { betzero: ['COLDEST'] } } };
    const ctx = vm.createContext({ logicFilter: logic, session, nextId: '1', clientId: 'x', followBest: false, bestCandidates: [], localMlScores: {}, lastPrediction: null,
        passesStrategyFilter: yes, sniperAllowsEntry: yes, gapEntry: { reason: () => null }, automationStrategy: { warningOnly: () => false }, clearStrandedStates() {},
        sendSessionDM: async () => {}, bet49Numbers: () => [], passesSummaryModelGate: yes, passesOptimizerGate: yes, passesTipGate: yes,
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
    session.martingaleState.u4.localStep = 4;
    assert.equal(draw('HOTTEST'), 0);
    assert.equal(session.stats.isHalted, true, 'past Max Step it stops at once, whatever the logic');
});

'use strict';
// The worker's own code paths for the daily loss limit, and the rollover state being saved.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8');
const fn = name => {
    const start = source.indexOf(`function ${name}(`);
    assert.ok(start >= 0, name);
    const end = source.indexOf('\n}\n', start) >= 0 ? source.indexOf('\n}\n', start) : source.indexOf('\r\n}\r\n', start);
    return source.slice(start, end + 3);
};

function worker() {
    const sent = [];
    const context = vm.createContext({
        console: { log() {}, error() {} },
        dailyLossLimit: require('./daily-loss-limit'),
        retiredMarkets: { guard() {} }, automationControl: { guard() {}, state: () => ({ controller: 'website', revision: 1 }) },
        automationStrategy: { warningOnly: s => s.warningOnly === true },
        bet49Numbers: require('./bet49').bet49Numbers,
        sendPersonalDM: async (chat, text) => { sent.push(text); },
        betInFlight: require('./bet-in-flight'), JSON
    });
    vm.runInContext(['getBetPayloadExposure', 'enforceSessionLimits', 'haltForDailyLossLimit', 'snapshotSession'].map(fn).join('\n'), context);
    return { context, sent };
}
const session = (balance, extra = {}) => ({
    config: { takeProfit: 0, stopLoss: 0, telegramChatId: '1', dailyLossLimit: true },
    stats: { isHalted: false, liveAccountBalance: balance, totalReturned: 0 },
    balanceVerification: {}, pendingBetPayload: null, betExecutionClaim: null, lastBetDetails: null, ...extra
});

test('the session check pauses once the day is down by the limit, even with stop loss off', () => {
    const { context } = worker();
    const s = session(10000);
    assert.equal(context.enforceSessionLimits(s), false);       // records the day's start: 10,000
    s.stats.liveAccountBalance = 7500;
    assert.equal(context.enforceSessionLimits(s), false);
    s.stats.liveAccountBalance = 7000;                          // down 3,000 = 30%
    assert.equal(context.enforceSessionLimits(s), true);
    assert.match(s.stats.haltReason, /Daily loss limit reached/);
    // Pressing Start the same day: the next check pauses it again.
    s.stats.isHalted = false;
    assert.equal(context.enforceSessionLimits(s), true);
});

test('warning-only plans are limited too; an unsettled bet is waited for', () => {
    const { context } = worker();
    const s = session(10000, { warningOnly: true });
    context.enforceSessionLimits(s);
    s.stats.liveAccountBalance = 6000;
    s.lastBetDetails = { games: ['u4'] };                       // its stake has left the balance
    assert.equal(context.enforceSessionLimits(s), false);
    s.lastBetDetails = null;
    assert.equal(context.enforceSessionLimits(s), true);
});

test('a bet that could pass the limit is blocked before placement, rollover stake included', () => {
    const { context, sent } = worker();
    const s = session(10000);
    context.enforceSessionLimits(s);
    s.stats.liveAccountBalance = 7700;                          // 700 of the 3,000 limit left
    const payload = { action: 'EXECUTE_BET', stake: 300, rolloverStake: 300 };
    assert.equal(context.haltForDailyLossLimit(s, 'c1', payload), false);
    s.pendingBetPayload = { ...payload, rolloverStake: 401 };
    assert.equal(context.haltForDailyLossLimit(s, 'c1', s.pendingBetPayload), true);
    assert.equal(s.pendingBetPayload, null);
    assert.equal(s.stats.isHalted, true);
    assert.match(s.stats.haltReason, /could take today's loss past N3,000/);
    assert.equal(sent.length, 1);
});

test('unticked (the default) the worker never pauses or blocks for the daily limit', () => {
    const { context, sent } = worker();
    for (const setting of [false, undefined]) {
        const s = session(10000);
        s.config.dailyLossLimit = setting;
        context.enforceSessionLimits(s);
        s.stats.liveAccountBalance = 1000;                          // down 90%
        assert.equal(context.enforceSessionLimits(s), false);
        assert.equal(context.haltForDailyLossLimit(s, 'c1', { action: 'EXECUTE_BET', stake: 5000 }), false);
        assert.equal(s.stats.isHalted, false);
    }
    assert.equal(sent.length, 0);
    // New sessions start with it off; the extension's tick box sets it.
    assert.match(source, /dailyLossLimit: false,/);
    assert.ok(source.includes('if (cfg.dailyLossLimit !== undefined) session.config.dailyLossLimit = cfg.dailyLossLimit === true;'));
});

test('the rollover state is saved with the session', () => {
    const { context } = worker();
    const s = { ...session(100), rollover: { phase: 'PAUSED', doublings: 3, history: [] }, config: {}, automationHistory: [] };
    assert.deepEqual(context.snapshotSession(s).rollover, { phase: 'PAUSED', doublings: 3, history: [] });
    assert.match(source, /if \(saved\.rollover && typeof saved\.rollover === 'object'\) session\.rollover = saved\.rollover;/);
});

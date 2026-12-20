'use strict';
// Follow the auto tip: which games bet each draw, saved calls, and the settings rules.
const test = require('node:test');
const assert = require('assert');
const tipFollow = require('./tip-follow');
const control = require('./automation-control');

const tips = {
    betzero: { call: 'PLAY', score: 1, why: ['won 60% of the last 50 (luck 58%)'] },
    rainbow: { call: 'PLAY', score: 3, why: ['today 70% (luck 66%)'] },
    hilo: { call: 'WAIT', score: -1, why: ['no clear edge over luck'] },
    totalColor: { call: 'PLAY', score: 3, why: [] }
};

test('modes: only off, chosen, all and wait; anything else is off', () => {
    assert.equal(tipFollow.normalizeMode('chosen'), 'chosen');
    assert.equal(tipFollow.normalizeMode('wait'), 'wait');
    assert.equal(tipFollow.isOn('wait'), true);
    assert.equal(tipFollow.normalizeMode('all'), 'all');
    assert.equal(tipFollow.normalizeMode('yes'), 'off');
    assert.equal(tipFollow.normalizeMode(undefined), 'off');
    assert.equal(tipFollow.isOn(undefined), false);
});

test('off: no filter at all', () => {
    assert.equal(tipFollow.plays('off', tips, ['betzero', 'hilo']), null);
    assert.equal(tipFollow.allows('off', 'sum', tips, ['sum']), true);
});

test('chosen: each enabled game with a pick bets on its own PLAY', () => {
    assert.deepEqual(tipFollow.plays('chosen', tips, ['betzero', 'hilo', 'rainbow']), ['betzero', 'rainbow']);
    assert.deepEqual(tipFollow.plays('chosen', tips, ['hilo']), [], 'WAIT places no bet');
    assert.deepEqual(tipFollow.plays('chosen', tips, ['bet49']), [], 'no saved tip, no bet');
    assert.equal(tipFollow.allows('chosen', 'u4', tips, ['u4', 'sum']), true);
    assert.equal(tipFollow.allows('chosen', 'sum', tips, ['u4', 'sum']), false);
});

test('all games: only the strongest PLAY among enabled games; ties go to the game listed first', () => {
    assert.deepEqual(tipFollow.plays('all', tips, ['betzero', 'rainbow', 'totalColor']), ['rainbow']);
    assert.deepEqual(tipFollow.plays('all', tips, ['betzero', 'totalColor']), ['totalColor']);
    assert.deepEqual(tipFollow.plays('all', tips, ['betzero', 'hilo']), ['betzero'], 'a game not enabled is never picked');
    assert.deepEqual(tipFollow.plays('all', tips, ['hilo']), [], 'no PLAY, no bet');
    assert.deepEqual(tipFollow.plays('all', null, ['betzero']), [], 'no saved tips, no bet');
    assert.equal(tipFollow.allows('all', 'color', tips, ['u4', 'color']), true);
    assert.equal(tipFollow.allows('all', 'u4', tips, ['u4', 'color']), false);
});

test('wait: each enabled game with a pick bets on its own WAIT', () => {
    assert.deepEqual(tipFollow.plays('wait', tips, ['betzero', 'hilo', 'rainbow']), ['hilo']);
    assert.deepEqual(tipFollow.plays('wait', tips, ['betzero']), [], 'PLAY places no bet');
    assert.deepEqual(tipFollow.plays('wait', tips, ['bet49']), [], 'no saved tip, no bet');
    assert.deepEqual(tipFollow.plays('wait', null, ['hilo']), [], 'no saved tips, no bet');
    assert.equal(tipFollow.allows('wait', 'sum', tips, ['u4', 'sum']), true);
    assert.equal(tipFollow.allows('wait', 'u4', tips, ['u4', 'sum']), false);
});

test('saved calls: built from the assistant figures and cleaned when read back', () => {
    const insights = { markets: {
        hilo: { ownCall: { call: 'PLAY', score: 2, reasons: ['a', 'b', 'c'], against: [] } },
        rainbow: { ownCall: { call: 'WAIT', score: 0, reasons: [], against: ['no clear edge'] } }
    } };
    const saved = tipFollow.callsFor(insights);
    assert.deepEqual(saved, { hilo: { call: 'PLAY', score: 2, why: ['a', 'b'] }, rainbow: { call: 'WAIT', score: 0, why: ['no clear edge'] } });
    assert.deepEqual(tipFollow.clean(saved), saved);
    assert.deepEqual(tipFollow.clean({ hilo: { call: 'MAYBE' }, nope: { call: 'PLAY' } }), null);
    assert.equal(tipFollow.clean('PLAY'), null);
});

const base = { gapEntry: {}, shadowMode: false, cbMaxLosses: 0, cbCooldown: 0, enabledGames: {}, rollover: { enabled: false } };
test('settings: cannot be combined with AI Optimize entry or gap windows', () => {
    assert.equal(control.conflict({ ...base, tipFollow: 'all' }), null);
    assert.match(control.conflict({ ...base, tipFollow: 'chosen', optimizerGate: { sum: true } }), /AI Optimize entry/);
    assert.match(control.conflict({ ...base, tipFollow: 'all', gapEntry: { hilo: { enabled: true } } }), /gap playing windows/);
    assert.equal(control.conflict({ ...base, tipFollow: 'off', optimizerGate: { sum: true } }), null, 'off changes nothing');
});

function websiteSettings(extra = {}) {
    const names = ['betzero', 'bet49', 'rainbow', 'hilo', 'totalColor', 'totalColor1'];
    const zero = Object.fromEntries(names.map(n => [n, 0]));
    return { stakes: { ...zero, hilo: 100 }, gameSteps: zero, enabledGames: { hilo: true }, takeProfit: 0, stopLoss: 0, cbMaxLosses: 0, cbCooldown: 0, hiloMultiplier: 2, ...extra };
}
function websiteSession() {
    return { stats: { isHalted: true }, martingaleState: {}, config: { initialStakes: {}, maxSteps: {}, enabledGames: {}, optimizerGate: {} },
        automationControl: { controller: 'website', revision: 1, executorAt: Date.now() } };
}

test('website save: keeps the mode, refuses unknown ones and clashes', () => {
    const saved = control.command(websiteSession(), { dashboardAction: 'save', revision: 1, settings: websiteSettings({ tipFollow: 'all' }) });
    assert.equal(saved.config.tipFollow, 'all');
    assert.equal(control.command(websiteSession(), { dashboardAction: 'save', revision: 1, settings: websiteSettings() }).config.tipFollow, 'off', 'older settings without the field');
    assert.throws(() => control.command(websiteSession(), { dashboardAction: 'save', revision: 1, settings: websiteSettings({ tipFollow: 'sometimes' }) }), /Follow the auto tip/);
    assert.throws(() => control.command(websiteSession(), { dashboardAction: 'save', revision: 1, settings: websiteSettings({ tipFollow: 'chosen', optimizerGate: { sum: true } }) }), /AI Optimize entry/);
});

test('extension save: the same clash check, merged with what is saved', () => {
    const s = { stats: { isHalted: true }, martingaleState: {}, config: { enabledGames: {}, optimizerGate: { u4: true }, rollover: { enabled: false, baseStake: 0, lossSteps: 4 } }, automationControl: { revision: 3 } };
    assert.throws(() => control.command(s, { revision: 3, tipFollow: 'chosen' }), /AI Optimize entry/);
    assert.equal(control.command(s, { revision: 3, tipFollow: 'chosen', optimizerGate: { u4: false } }), null);
});

test('the saved mode is sent back to the website and the extension', () => {
    const s = { config: { initialStakes: {}, maxSteps: {}, enabledGames: {}, tipFollow: 'chosen' } };
    assert.equal(control.settings(s).tipFollow, 'chosen');
});

// The worker's own gate, taken from bot.js: the saved tip of the draw being bet on decides.
test('worker gate: bets only what the saved tip allows; no saved tip means no bet', () => {
    const fs = require('fs'), path = require('path'), vm = require('vm');
    const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8').replace(/\r\n/g, '\n');
    const fn = name => { const start = source.indexOf(`function ${name}(`); assert.ok(start >= 0, name); return source.slice(start, source.indexOf('\n}\n', start) + 3); };
    const context = vm.createContext({ tipFollow, logicFilter: require('./logic-filter'), bet49Numbers: require('./bet49').bet49Numbers, predictionLog: [], lastPrediction: null, String });
    vm.runInContext(source.slice(source.indexOf('const LOGIC_TESTS = '), source.indexOf('function sessionPred(')) + ['tipActiveKeys', 'passesTipGate'].map(fn).join('\n'), context);
    const pred = { betzeroStatus: 'ACTIVE', unlikely4: [1, 2, 3, 4], rainbowStatus: 'ACTIVE', hiloStatus: 'ACTIVE', totalColorPred: { status: 'SKIP' }, bet49Pick: null };
    const prediction = { drawId: 700, pred };
    context.predictionLog.push({ drawId: 700, tip: { betzero: { call: 'PLAY', score: 1 }, rainbow: { call: 'PLAY', score: 3 }, hilo: { call: 'WAIT', score: 0 } } });
    const stakes = { u4: 100, color: 100, sum: 100 };
    const session = mode => ({ config: { tipFollow: mode, enabledGames: { u4: true, color: true, sum: true }, initialStakes: stakes } });
    const gate = (mode, key) => context.passesTipGate(session(mode), key, prediction);
    assert.deepEqual(['u4', 'color', 'sum'].map(k => gate('off', k)), [true, true, true]);
    assert.deepEqual(['u4', 'color', 'sum'].map(k => gate('chosen', k)), [true, true, false]);
    assert.deepEqual(['u4', 'color', 'sum'].map(k => gate('all', k)), [false, true, false]);
    // Rainbow turned off by the member: All games picks the best of what is left.
    const noRainbow = { config: { tipFollow: 'all', enabledGames: { u4: true, sum: true }, initialStakes: stakes } };
    assert.equal(context.passesTipGate(noRainbow, 'u4', prediction), true);
    // Rainbow on but with no stake: it cannot bet, so All games picks BetZero instead of nothing.
    const rainbowNoStake = { config: { tipFollow: 'all', enabledGames: { u4: true, color: true }, initialStakes: { u4: 100, color: 0 } } };
    assert.equal(context.passesTipGate(rainbowNoStake, 'u4', prediction), true);
    // A draw from before the update (no saved tip): nothing bets.
    assert.equal(context.passesTipGate(session('chosen'), 'u4', { drawId: 699, pred }), false);
});

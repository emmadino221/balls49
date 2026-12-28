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

test('both: each enabled game bets on PLAY and on WAIT, but not without a tip', () => {
    assert.equal(tipFollow.normalizeMode('both'), 'both');
    assert.deepEqual(tipFollow.plays('both', tips, ['betzero', 'hilo', 'rainbow']), ['betzero', 'rainbow', 'hilo']);
    assert.deepEqual([tipFollow.plays('both', tips, ['bet49']), tipFollow.plays('both', null, ['hilo'])], [[], []]);
    assert.deepEqual(['u4', 'sum'].map(key => tipFollow.allows('both', key, tips, ['u4', 'sum'])), [true, true]);
    assert.deepEqual([{ betzeroSingle: { call: 'PLAY' } }, { betzeroSingle: { call: 'WAIT' } }, {}, null].map(t => tipFollow.rolloverAllows('both', t)), [true, true, false, false]);
    assert.equal(control.command(websiteSession(), { dashboardAction: 'save', revision: 1, settings: websiteSettings({ tipFollow: 'both' }) }).config.tipFollow, 'both');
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
    const context = vm.createContext({ automationStrategy: require('./automation-strategy'), logicPlay: require('./logic-play'), tipFollow, logicFilter: require('./logic-filter'), bet49Numbers: require('./bet49').bet49Numbers, predictionLog: [], lastPrediction: null, String });
    vm.runInContext(['tipActiveKeys', 'passesTipGate', 'tipRest', 'followWait', 'warningRest'].map(fn).join('\n'), context);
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

test('usual losses: kept with the tip, and a game rests once it reaches them', () => {
    const insights = { markets: { betzero: { completedRuns: 40, averageLosingRun: 1.7, currentLosses: 2, ownCall: { call: 'PLAY', score: 1, reasons: [], against: [] } } } };
    const saved = tipFollow.callsFor(insights);
    assert.deepEqual([saved.betzero.lost, saved.betzero.usual], [2, 2]);
    assert.deepEqual(tipFollow.clean(JSON.parse(JSON.stringify(saved))), saved, 'survives the saved log');
    assert.deepEqual(tipFollow.resting('betzero', saved), { lost: 2, usual: 2 });
    assert.equal(tipFollow.resting('betzero', { betzero: { ...saved.betzero, lost: 1 } }), null);
    assert.equal(tipFollow.resting('betzero', tips), null, 'a tip from before the update never rests a game');
    assert.equal(tipFollow.clean({ betzero: { call: 'PLAY', lost: 'x', usual: 0 } }).betzero.usual, undefined);
});

test('usual losses: a chosen logic goes by its own record', () => {
    const board = { markets: { betzero: [{ rule: 'HOTTEST', bets: 100, losses: 42, run: 2 }, { rule: 'NEW', bets: 10, losses: 5, run: 5 }] } };
    const live = { betzero: { call: 'PLAY', lost: 0, usual: 2 } };
    assert.deepEqual(tipFollow.resting('betzero', live, 'HOTTEST', board), { lost: 2, usual: 2 });
    assert.equal(tipFollow.resting('betzero', live, 'NEW', board), null, 'too few results');
    assert.equal(tipFollow.resting('betzero', live, 'HOTTEST', null), null);
});

function pauseWorker() {
    const fs = require('fs'), path = require('path'), vm = require('vm');
    const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8').replace(/\r\n/g, '\n');
    const fn = name => { const start = source.indexOf(`function ${name}(`); return source.slice(start, source.indexOf('\n}\n', start) + 3); };
    const context = vm.createContext({ automationStrategy: require('./automation-strategy'), logicPlay: require('./logic-play'), tipFollow, logicFilter: require('./logic-filter'), bet49Numbers: require('./bet49').bet49Numbers, logicBoard: () => null, predictionLog: [], lastPrediction: null, String });
    vm.runInContext(['tipActiveKeys', 'passesTipGate', 'tipRest', 'followWait', 'warningRest'].map(fn).join('\n'), context);
    return context;
}

test('worker: lose 2, wait for the win, carry on, lose 2 again, wait again', () => {
    const { marketInsights } = require('./assistant-insights');
    const context = pauseWorker(), log = context.predictionLog, start = Date.now() - 400 * 240000;
    const settle = (id, outcome) => log.unshift({ drawId: id, timestamp: new Date(start + id * 240000).toISOString(), result: { betzero: outcome } });
    let id = 1;
    for (let i = 0; i < 40; i++) for (const o of ['WIN', 'LOSS', 'LOSS']) settle(id++, o);   // usual: 2 in a row
    settle(id++, 'WIN');
    const session = { config: { tipFollow: 'chosen', tipPause: true, enabledGames: { u4: true }, initialStakes: { u4: 100 } } };
    const pred = { betzeroStatus: 'ACTIVE', unlikely4: [1, 2, 3, 4], totalColorPred: {} };
    const bets = [];
    for (const outcome of ['LOSS', 'LOSS', 'LOSS', 'WIN', 'LOSS', 'LOSS', 'WIN', 'WIN']) {
        const tip = tipFollow.callsFor(marketInsights(log));
        tip.betzero.call = 'PLAY';
        log.unshift({ drawId: id, tip });
        bets.push(context.passesTipGate(session, 'u4', { drawId: id, pred }));
        assert.equal(context.passesTipGate({ config: { ...session.config, tipPause: false } }, 'u4', { drawId: id, pred }), true, 'not ticked: every PLAY bets');
        log.shift(); settle(id++, outcome);
    }
    assert.deepEqual(bets, [true, true, false, false, true, true, false, true]);
});

test('worker: All games plays the next best game while the best one is paused; WAIT draws pause too', () => {
    const context = pauseWorker();
    const pred = { betzeroStatus: 'ACTIVE', unlikely4: [1, 2, 3, 4], rainbowStatus: 'ACTIVE', totalColorPred: {} };
    context.predictionLog.push({ drawId: 9, tip: { betzero: { call: 'PLAY', score: 1, lost: 0, usual: 2 }, rainbow: { call: 'PLAY', score: 3, lost: 2, usual: 2 } } },
        { drawId: 10, tip: { betzero: { call: 'WAIT', score: 0, lost: 3, usual: 2 } } });
    const session = (tipFollow, tipPause = true) => ({ config: { tipFollow, tipPause, enabledGames: { u4: true, color: true }, initialStakes: { u4: 100, color: 100 } } });
    const gate = (s, key, drawId) => context.passesTipGate(s, key, { drawId, pred });
    assert.deepEqual([gate(session('all'), 'u4', 9), gate(session('all'), 'color', 9)], [true, false]);
    assert.deepEqual([gate(session('all', false), 'u4', 9), gate(session('all', false), 'color', 9)], [false, true]);
    assert.equal(gate(session('wait'), 'u4', 10), false);
    assert.equal(gate(session('wait', false), 'u4', 10), true);
    assert.equal(gate(session('off'), 'u4', 10), true, 'the pause needs the auto tip on');
});

test('settings: the pause is saved, sent back, and kept when an older page leaves it out', () => {
    const save = extra => control.command(websiteSession(), { dashboardAction: 'save', revision: 1, settings: websiteSettings({ tipFollow: 'all', ...extra }) }).config;
    assert.equal(save({ tipPause: true }).tipPause, true);
    assert.equal(save({ tipPause: 'yes' }).tipPause, false);
    assert.equal('tipPause' in save({}), false);
    const back = tipPause => control.settings({ config: { initialStakes: {}, maxSteps: {}, enabledGames: {}, tipPause } }).tipPause;
    assert.deepEqual([back(true), back(undefined)], [true, false]);
});

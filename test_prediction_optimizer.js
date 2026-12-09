'use strict';
// AI Optimize: PLAY / WAIT per market from existing signals, and its record against luck.
const test = require('node:test'), assert = require('node:assert/strict');
const opt = require('./prediction-optimizer');
const { RANGE_CHANCE } = require('./luck-baseline');

const NOW = Date.UTC(2026, 11, 4, 11, 30);          // 12:30 Nigeria time
const MIN = 60000;
// A settled High/Low record; `ago` in minutes before NOW.
const hilo = (id, win, ago, extra = {}) => ({ drawId: String(id), timestamp: new Date(NOW - ago * MIN).toISOString(),
    predicted: { hilo: 'HIGH' }, result: { hilo: win ? 'WIN' : 'LOSS' }, ...extra });
const current = (summary = {}) => ({ drawId: '9999', predicted: { hilo: 'HIGH' }, summaryModel: summary });

test('no active pick is SKIP; every market gets a call', () => {
    const calls = opt.optimize({ drawId: '1', predicted: {} }, [], NOW);
    assert.deepEqual(Object.keys(calls), opt.MARKETS);
    assert.ok(Object.values(calls).every(c => c.call === 'SKIP'));
});

test('one point makes PLAY; no signal is WAIT; a signal against cancels one for', () => {
    assert.equal(opt.optimize(current(), [], NOW).hilo.call, 'WAIT');
    assert.deepEqual([opt.optimize(current({ hilo: 'ENTER' }), [], NOW).hilo.call, opt.optimize(current({ hilo: 'ENTER' }), [], NOW).hilo.score], ['PLAY', 1]);
    // ENTER but out of form: 10 wins of the last 50 → 0 points → WAIT.
    const poor = Array.from({ length: 50 }, (_, i) => hilo(i, i % 5 === 0, 120 + i * 30));
    assert.equal(opt.optimize(current({ hilo: 'ENTER' }), poor, NOW).hilo.call, 'WAIT');
    // In form: 40 wins of the last 50 (luck gives about 24), spread over earlier hours.
    const history = Array.from({ length: 50 }, (_, i) => hilo(i, i % 5 !== 0, 120 + i * 30));
    const c = opt.optimize(current({ hilo: 'ENTER' }), history, NOW).hilo;
    assert.equal(c.call, 'PLAY');
    assert.equal(c.score, 2);
    assert.match(c.reasons.join(' | '), /Summary model says ENTER \| In form: won 40 of its last 50; luck gives about 24/);
});

test('HOLD and poor form pull it down', () => {
    const history = Array.from({ length: 50 }, (_, i) => hilo(i, i % 5 === 0, 120 + i * 30));
    const c = opt.optimize(current({ hilo: 'HOLD' }), history, NOW).hilo;
    assert.deepEqual([c.call, c.score], ['WAIT', -2]);
});

test('a strong hour counts only with enough draws at that hour', () => {
    // Two draws a day at 12:10 and 12:40 Nigeria time for 20 days: 40 draws, 32 wins.
    const at = (day, minute) => NOW - day * 86400000 - (30 - minute) * MIN;
    const noon = Array.from({ length: 40 }, (_, i) => ({ ...hilo(i, i % 5 !== 0, 0), timestamp: new Date(at(1 + (i >> 1), i % 2 ? 40 : 10)).toISOString() }));
    assert.ok(noon.every(r => opt.nigeriaHour(Date.parse(r.timestamp)) === 12));
    const c = opt.optimize(current(), noon, NOW).hilo;
    assert.ok(c.reasons.some(r => /^Strong hour: 12:00 hour won 80% over 30 days; luck gives 48%/.test(r)), c.reasons.join(' | '));
    // Fewer than 30 draws at that hour: no hour signal.
    assert.ok(!opt.optimize(current(), noon.slice(0, 29), NOW).hilo.reasons.some(r => /hour/.test(r)));
});

test('a losing run at its usual length adds one', () => {
    // Pattern: L L W repeated (losing runs of 2), newest two are losses.
    const history = Array.from({ length: 30 }, (_, i) => hilo(i, i % 3 === 2, 60 + i * 30));
    const c = opt.optimize(current(), history, NOW).hilo;
    assert.ok(c.reasons.some(r => /Lost 2 in a row; its losing runs average 2\.0/.test(r)), c.reasons.join(' | '));
});

test('the current draw is never part of its own history', () => {
    const own = { ...current(), timestamp: new Date(NOW).toISOString(), result: { hilo: 'WIN' } };
    assert.deepEqual(opt.optimize(current(), [own], NOW), opt.optimize(current(), [], NOW));
});

test('clean keeps only well-formed calls', () => {
    assert.equal(opt.clean(null), null);
    assert.deepEqual(opt.clean({ hilo: { call: 'PLAY', score: 2, reasons: ['a', 5] }, rainbow: { call: 'MAYBE' }, junk: { call: 'PLAY' } }),
        { hilo: { call: 'PLAY', score: 2, reasons: ['a', '5'] } });
    assert.equal(opt.clean({ hilo: { call: 'WAIT', score: 99 } }).hilo.score, 0);
});

test('scoreboard: PLAY and WAIT draws against luck, last 30 days only', () => {
    const rec = (id, call, win, ago) => ({ ...hilo(id, win, ago), optimizer: { hilo: { call, score: 0, reasons: [] } } });
    const history = [
        ...Array.from({ length: 40 }, (_, i) => rec(i, 'PLAY', i % 4 !== 0, 10 + i)),    // 30 of 40
        ...Array.from({ length: 10 }, (_, i) => rec(100 + i, 'WAIT', i % 2 === 0, 10 + i)),
        rec(200, 'PLAY', false, 31 * 24 * 60),                                            // too old
        { ...hilo(300, true, 10) }                                                        // no call saved
    ];
    const b = opt.scoreboard(history, NOW).markets.hilo;
    assert.deepEqual([b.play.draws, b.play.wins, b.wait.draws, b.wait.wins], [40, 30, 10, 5]);
    assert.ok(Math.abs(b.play.luckRate - RANGE_CHANCE.HIGH) < 1e-12);
    assert.equal(b.verdict, 'PLAY draws beat luck');
    assert.equal(opt.scoreboard([], NOW).markets.hilo.verdict, 'Not enough PLAY draws yet');
});

test('automation gate: off by default; when ticked, only PLAY draws may bet', () => {
    assert.deepEqual(opt.normalizeGate(), { u4: false, bet49: false, color: false, sum: false, totalColor: false, totalColor1: false });
    assert.deepEqual(opt.normalizeGate({ sum: true, color: 'yes', junk: true }).sum, true);
    assert.equal(opt.normalizeGate({ color: 'yes' }).color, false);
    const record = { optimizer: { hilo: { call: 'PLAY' }, rainbow: { call: 'WAIT' } } };
    const config = { optimizerGate: opt.normalizeGate({ sum: true, color: true }) };
    assert.equal(opt.gateAllows({}, 'sum', record), true);                    // not ticked: always allowed
    assert.equal(opt.gateAllows(config, 'sum', record), true);                // PLAY
    assert.equal(opt.gateAllows(config, 'color', record), false);             // WAIT
    assert.equal(opt.gateAllows(config, 'sum', undefined), false);            // no saved call counts as WAIT
    assert.equal(opt.gateAllows(config, 'u4', record), true);                 // BetZero not ticked
});

test('the worker holds a ticked market on WAIT draws; website and extension saves keep the setting', () => {
    const fs = require('fs'), path = require('path');
    const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8');
    assert.ok(source.includes('if (isActivePrediction && !passesOptimizerGate(session, key)) {'));
    assert.ok(source.includes('optimizerGate: predictionOptimizer.normalizeGate(),'));
    assert.ok(source.includes('session.config.optimizerGate = predictionOptimizer.normalizeGate({ ...session.config.optimizerGate, ...cfg.optimizerGate });'));
    const control = require('./automation-control');
    const games = ['betzero', 'bet49', 'rainbow', 'hilo', 'totalColor', 'totalColor1'];
    const s = { config: { initialStakes: {}, maxSteps: {}, enabledGames: {}, gapEntry: {}, optimizerGate: opt.normalizeGate({ sum: true }) },
        stats: { isHalted: true }, martingaleState: {}, masterState: { step: 1 }, automationControl: { controller: 'website', revision: 1, executorAt: Date.now(), executorToken: '' } };
    assert.equal(control.settings(s).optimizerGate.sum, true);
    const settings = { stakes: Object.fromEntries(games.map(g => [g, 0])), gameSteps: Object.fromEntries(games.map(g => [g, 0])), enabledGames: {},
        takeProfit: 0, stopLoss: 0, hiloMultiplier: 2, sniperSettings: {}, gapEntry: {}, rollover: { enabled: false, baseStake: 100 }, optimizerGate: { color: true } };
    const saved = control.command(s, { dashboardAction: 'save', revision: 1, settings }, false, []);
    assert.deepEqual(saved.config.optimizerGate, opt.normalizeGate({ color: true }));
});

test('Telegram picks show the AI Optimize call under each active pick', () => {
    const { predictionBlock, optimizerLine } = require('./telegram-layout');
    assert.equal(optimizerLine('PLAY'), '🤖 AI Optimize: 🟢 <b>PLAY</b>');
    assert.equal(optimizerLine('WAIT'), '🤖 AI Optimize: ⏸ <b>WAIT</b>');
    assert.equal(optimizerLine('SKIP'), '');
    assert.match(predictionBlock({ name: 'HIGH / LOW', step: 1, pick: 'HIGH', optimizer: 'PLAY' }), /AI Optimize: 🟢 <b>PLAY<\/b>$/);
    assert.ok(!predictionBlock({ name: 'HIGH / LOW', step: 1, pick: '', optimizer: 'WAIT' }).includes('AI Optimize'));
    const source = require('fs').readFileSync(require('path').join(__dirname, 'bot.js'), 'utf8');
    assert.ok(source.includes('optimizer: predictionRecord.optimizer?.[market]?.call'));
    assert.ok(source.indexOf('predictionRecord.optimizer = predictionOptimizer.optimize(') < source.indexOf("const u4Format = pickBlock("));
});

test('play after losses: N prediction losses in a row let WAIT draws play until the prediction wins', () => {
    assert.deepEqual(opt.normalizeLossPlay(), { u4: 0, bet49: 0, color: 0, sum: 0, totalColor: 0, totalColor1: 0 });
    assert.deepEqual(opt.normalizeLossPlay({ sum: 3, color: -1, u4: 2.5, bet49: 99 }), { u4: 0, bet49: 50, color: 0, sum: 3, totalColor: 0, totalColor1: 0 });
    // High / Low results, newest first. Every call is WAIT.
    const results = { 100: 'WIN', 101: 'LOSS', 102: 'LOSS', 103: 'SKIP', 104: 'LOSS', 105: 'LOSS', 106: 'WIN', 107: 'LOSS' };
    const log = Object.entries(results).map(([id, r]) => ({ drawId: id, result: { hilo: r }, optimizer: { hilo: { call: 'WAIT' } } })).sort((a, b) => b.drawId - a.drawId);
    const config = { optimizerGate: opt.normalizeGate({ sum: true }), optimizerLossPlay: opt.normalizeLossPlay({ sum: 3 }) };
    const allows = id => opt.gateAllows(config, 'sum', { drawId: String(id), optimizer: { hilo: { call: 'WAIT' } } }, log);
    assert.equal(opt.lossStreak(log, 'hilo', 103), 2);              // 101, 102
    assert.equal(opt.lossStreak(log, 'hilo', 105), 3);              // 101, 102, (103 skipped), 104
    assert.equal(opt.lossStreak(log, 'hilo', 107), 0);              // the WIN at 106 ends it
    assert.equal(allows(103), false);                               // 2 losses: still waiting
    assert.equal(allows(105), true);                                // 3 losses in a row: plays on WAIT
    assert.equal(allows(106), true);                                // still losing: keeps playing
    assert.equal(allows(107), false);                               // won at 106: waits again
    assert.equal(allows(108), false);                               // 1 loss since the win
    assert.equal(opt.gateAllows(config, 'sum', { drawId: '107', optimizer: { hilo: { call: 'PLAY' } } }, log), true);  // PLAY always plays
    // Off (0) keeps the old rule: WAIT never plays.
    assert.equal(opt.gateAllows({ optimizerGate: config.optimizerGate }, 'sum', { drawId: '106' }, log), false);
});

test('website and extension saves keep "play after WAIT"', () => {
    const fs = require('fs'), path = require('path');
    const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8');
    assert.ok(source.includes('optimizerLossPlay: predictionOptimizer.normalizeLossPlay(),'));
    assert.ok(source.includes('return predictionOptimizer.gateAllows(session.config, key, record, predictionLog, prediction?.drawId);'));
    const control = require('./automation-control');
    const games = ['betzero', 'bet49', 'rainbow', 'hilo', 'totalColor', 'totalColor1'];
    const s = { config: { initialStakes: {}, maxSteps: {}, enabledGames: {}, gapEntry: {}, optimizerGate: opt.normalizeGate({ sum: true }), optimizerLossPlay: opt.normalizeLossPlay({ sum: 4 }) },
        stats: { isHalted: true }, martingaleState: {}, masterState: { step: 1 }, automationControl: { controller: 'website', revision: 1, executorAt: Date.now(), executorToken: '' } };
    assert.equal(control.settings(s).optimizerLossPlay.sum, 4);
    const settings = { stakes: Object.fromEntries(games.map(g => [g, 0])), gameSteps: Object.fromEntries(games.map(g => [g, 0])), enabledGames: {},
        takeProfit: 0, stopLoss: 0, hiloMultiplier: 2, sniperSettings: {}, gapEntry: {}, rollover: { enabled: false, baseStake: 100 }, optimizerGate: { sum: true }, optimizerLossPlay: { sum: 5 } };
    const saved = control.command(s, { dashboardAction: 'save', revision: 1, settings }, false, []);
    assert.equal(saved.config.optimizerLossPlay.sum, 5);
});

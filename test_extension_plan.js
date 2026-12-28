'use strict';
// A suggested plan previewed and saved in the extension is what the bot really plays.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const control = require('./automation-control'), strategy = require('./automation-strategy');
const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8').replace(/\r\n/g, '\n');
const keys = ['u4', 'bet49', 'color', 'sum', 'totalColor', 'totalColor1'];
let seed = 5; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const rec = (drawId, x) => ({ drawId: String(drawId), result: { betzero: x, bet49: x, rainbow: x, hilo: x, totalColor: x, totalColor1: x, balls: [1, 2, 3, 4, 5, 6] } });
const on = value => Object.fromEntries(keys.map(k => [k, value]));
const member = (controller = 'extension') => ({ automationControl: { controller, revision: 3, executorAt: Date.now(), executorToken: '' }, stats: { isHalted: true }, martingaleState: Object.fromEntries(keys.map(k => [k, { localStep: 9 }])), automationHistory: [],
    config: { initialStakes: on(500), maxSteps: on(3), enabledGames: { ...on(false), sum: true }, sniperSettings: {}, tipFollow: 'chosen', lossFollow: { u4: { on: true, wins: 1, losses: 4, stop: 0 } }, optimizerGate: { u4: true }, logicFilter: { betzero: [] }, logicPlay: { betzero: 'HOTTEST' } } });
// A history the preview accepts: found by trying random ones that win often.
function saved(controller) {
    for (let round = 0; round < 60; round++) {
        const records = Array.from({ length: 220 }, (_, i) => rec(1000 + i, rnd() < 0.72 ? 'WIN' : 'LOSS')).reverse(), s = member(controller);
        const settings = { games: ['betzero'], window: 200, capitalMode: false, base: 200, riskLevel: 'off', bet49ProfitMode: 'fixed' };
        try {
            const { result: { preview } } = control.command(s, { dashboardAction: 'strategy-preview', revision: 3, settings }, false, records);
            control.command(s, { dashboardAction: 'strategy-apply', revision: 3, settings: { ...preview.request, token: preview.token } }, false, records);
            return { s, records };
        } catch (error) { if (!/no eligible suggestion/.test(error.message)) throw error; }
    }
    throw new Error('no plan found');
}
const plan = s => s.config.suggestionStrategy.plans[0], lane = s => s.config.suggestionStrategy.lanes.betzero;

test('a plan saved in the extension decides when to bet and the stake, exactly as from the website', () => {
    const a = saved('extension'), b = { records: a.records, s: structuredClone(a.s) };
    b.s.automationControl.controller = 'website';
    assert.equal(control.command(a.s, { running: true }), null, 'the extension may start it');
    let id = 1220, bets = 0;
    const seen = [];
    for (let i = 0; i < 400; i++, id++) {
        const plays = [a, b].map(({ s }) => strategy.allows(s, 'u4') && !s.stats.isHalted && strategy.stake(s, 'u4').stake);
        assert.equal(plays[0], plays[1]);
        assert.equal(strategy.allows(a.s, 'sum'), false, 'a game outside the plan does not play');
        if (!a.s.stats.isHalted || i === 0) assert.equal(strategy.waitReason(a.s, 'u4') === null, strategy.allows(a.s, 'u4'));
        const r = rec(id, rnd() < 0.6 ? 'WIN' : 'LOSS');
        if (plays[0]) {
            bets++; seen.push(plays[0]);
            if (lane(a.s).attempts === 0) assert.equal(plays[0], 200, 'the plan\'s base stake, not the 500 set in the game');
            for (const { s } of [a, b]) {
                s.stats.isHalted = false;
                s.automationHistory = [{ drawId: String(id), games: [{ game: 'betzero', unitStake: plays[0], stake: plays[0], result: r.result.betzero }] }];
                strategy.settle(s, r, { odds: { u4: 1.65 } }, a.records);
            }
        }
        for (const { s } of [a, b]) strategy.observe(s, [r]);
        if (a.s.stats.isHalted && i) break;
        a.s.stats.isHalted = b.s.stats.isHalted = false;
    }
    assert.ok(bets > 3, `${bets} bets`);
    assert.ok(seen.includes(200));
});

test('while it runs, the other entry rules wait; they come back when it is removed', () => {
    const cut = name => { const at = source.indexOf(`function ${name}(`); return source.slice(at, source.indexOf('\n}\n', at) + 3); };
    const c = vm.createContext({ automationStrategy: strategy, tipFollow: require('./tip-follow'), logicPlay: require('./logic-play'), logicFilter: require('./logic-filter'), winFollow: require('./win-follow'), warningRest: () => null, logicTracker: { pickOf: () => null },
        predictionOptimizer: { gateAllows: () => false }, logicState: null, predictionLog: [], followTail: [], lastPrediction: { drawId: 9, pred: {} }, tipActiveKeys: () => [] });
    vm.runInContext(['sessionPred', 'passesLogicGate', 'passesTipGate', 'tipRest', 'followWait', 'passesOptimizerGate'].map(cut).join('\n'), c);
    const { s } = saved('extension'), live = { betzeroStatus: 'ACTIVE' };
    const rules = () => [c.passesTipGate(s, 'u4'), c.followWait(s, 'u4') === null, c.passesOptimizerGate(s, 'u4'), c.passesLogicGate(s, 'u4'), c.sessionPred(s, live, 9) === live];
    assert.deepEqual(rules(), [true, true, true, true, true]);
    delete s.config.suggestionStrategy;
    assert.deepEqual(rules(), [false, false, false, true, false]);
});

test('a plan saved before this version is not played, and Start asks to save it again', () => {
    const { s } = saved('extension');
    delete s.config.suggestionStrategy.extension;
    lane(s).deficit = 90000; lane(s).attempts = 8;            // counted from manual bets
    assert.equal(strategy.stake(s, 'u4'), null);
    assert.equal(strategy.allows(s, 'u4'), null);
    assert.throws(() => control.command(s, { running: true }), /needs saving again/);
    assert.equal(control.command(s, { running: false }), null, 'Stop always works');
    s.automationControl.controller = 'website';
    assert.equal(strategy.needsSaving(s), false, 'website plans go on as before');
});

test('worker: the page-load copy of the settings cannot change a plan, Save settings can', () => {
    const at = source.indexOf('else if (cfg.manualSave !== true && !cfg.historyPreset'), end = source.indexOf('\n                }\n', at) + 19;
    const run = (cfg, session) => vm.runInNewContext(`let cfg = input; ${source.slice(at + 5, end)}; cfg`, { input: cfg, session, automationStrategy: strategy });
    const { s } = saved('extension'), old = { stakes: { betzero: 500 }, bzRbRollover: true, telegramChatId: '7' };
    assert.deepEqual({ ...run(old, s) }, { telegramChatId: '7' });
    assert.equal(run({ ...old, manualSave: true }, s).bzRbRollover, true);
    delete s.config.suggestionStrategy;
    assert.equal(run(old, s).bzRbRollover, true);
});

test('every way of playing a plan can suggest is followed, each game by its own rules', () => {
    const { s: base } = saved('extension'), names = ['betzero', 'rainbow', 'hilo', 'totalColor'], own = { betzero: 'u4', rainbow: 'color', hilo: 'sum', totalColor: 'totalColor' };
    let placed = 0;
    for (let round = 0; round < 150; round++) {
        const s = structuredClone(base), draws = 80, rules = names.map(key => ({ key, name: key, base: 100 + 50 * Math.floor(rnd() * 5), waitLosses: Math.floor(rnd() * 5), pauseLosses: 1 + Math.floor(rnd() * 4), steps: 1000 }));
        Object.assign(s.config.suggestionStrategy, { plans: rules, lastObserved: 0, lanes: Object.fromEntries(names.map(k => [k, { observed: 0, waiting: true, active: false, batch: 0, attempts: 0, deficit: 0 }])) });
        s.config.suggestionStrategy.request.games = names;
        // A plain replay of each game: watch from a win, enter after its losses in a row, pause after its played losses, then watch again.
        const replay = rules.map(() => ({ mode: 'needs win', lost: 0, played: 0, owed: 0 }));
        for (let id = 1; id <= draws; id++) {
            const results = Object.fromEntries(names.map(k => [k, rnd() < 0.5 ? 'WIN' : 'LOSS'])), rows = [];
            rules.forEach((p, i) => {
                const r = replay[i], want = r.mode === 'playing' || (r.mode === 'watching' && r.lost === p.waitLosses);
                assert.equal(strategy.allows(s, own[p.key]), want, `${p.key} wait ${p.waitLosses} pause ${p.pauseLosses} draw ${id}`);
                assert.equal(strategy.waitReason(s, own[p.key]) === null, want);
                const won = results[p.key] === 'WIN';
                if (want) {
                    const { stake, odds } = strategy.stake(s, own[p.key]), count = p.key === 'totalColor' ? 3 : 1;
                    if (!r.owed) assert.equal(stake, p.base); else assert.ok(stake * (odds - count) >= r.owed + p.base * (odds - count) - 1e-6, 'a win brings back the losses and the plan profit');
                    rows.push({ game: p.key, unitStake: stake, stake: stake * count, result: results[p.key] }); placed++;
                    if (won) Object.assign(r, { mode: 'watching', lost: 0, played: 0, owed: 0 });
                    else { r.owed += stake * count; r.played++; r.mode = r.played >= p.pauseLosses ? 'needs win' : 'playing'; if (r.mode === 'needs win') r.played = 0; }
                } else if (won) Object.assign(r, { mode: 'watching', lost: 0 });
                else r.lost++;
            });
            const record = { drawId: String(id), result: { ...results, balls: [1, 2, 3, 4, 5, 6] } };
            // The bot settles the bet first and then watches the result.
            if (rows.length) { s.automationHistory = [{ drawId: String(id), games: rows }]; strategy.settle(s, record, { odds: {} }, []); }
            strategy.observe(s, [record]);
        }
    }
    assert.ok(placed > 5000, String(placed));
});

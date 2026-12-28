'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const pause = require('./warning-pause'), warning = require('./streak-warning'), control = require('./automation-control'), strategy = require('./automation-strategy');
const { KEY_MARKET } = require('./tip-follow');
const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8').replace(/\r\n/g, '\n');
const R = { W: 'WIN', L: 'LOSS', S: 'SKIP' };
const log = (line, market = 'betzero') => [...line].map((x, i) => ({ drawId: String(100 + i), result: { [market]: R[x] } })).reverse();
const lost = (line, market) => pause.resting(market || 'betzero', { log: log(line, market), drawId: 100 + line.length });

test('the bot stops at exactly the losses where the website shows its warning, in every game', () => {
    let seed = 3; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const lose = { betzero: 0.4175, betzeroSingle: 0.1224, bet49: 0.8776, rainbow: 0.3508, hilo: 0.5178, totalColor: 0.2532, totalColor1: 0.7468 };
    const chances = warning.MARKETS.map(m => (1 - lose[m]).toFixed(4)).join(',');
    const rows = Array.from({ length: 3000 }, (_, i) => [1000 + i, '05-DEC-2026 10:0', warning.MARKETS.map(m => rnd() < lose[m] ? 'L' : 'W').join(''), chances]);
    rows.push([4000, '05-DEC-2026 10:0', 'WWWWWWW', chances]);
    let all = 0, compared = 0;
    for (let run = 0; run <= 30; run++) {
        const site = warning.warnings([...rows, ...Array.from({ length: run }, (_, i) => [4001 + i, '05-DEC-2026 10:0', 'LLLLLLL', chances])]).markets;
        // A made-up history can get another sign counted by luck, which the real one has not.
        for (const market of Object.values(KEY_MARKET)) if (++all && !site[market].signs.some(sign => sign.counted) && ++compared) assert.equal(lost('W' + 'L'.repeat(run), market) !== null, ['warning', 'long'].includes(site[market].level), `${market} ${run}`);
    }
    assert.ok(compared > all * 0.7, `${compared} of ${all}`);
});
test('it holds the game until a win; skipped picks do not end the streak, missing draws do', () => {
    assert.deepEqual(['WLL', 'WLLL', 'WLLLLLLL', 'WLLLW', 'WLLSSL', 'LLLWLL'].map(x => lost(x)?.lost ?? 0), [0, 3, 7, 0, 3, 0]);
    const gap = [{ drawId: 120, result: { betzero: 'LOSS' } }, ...log('LLLL')];
    assert.equal(pause.resting('betzero', { log: gap, drawId: 121 }), null);
    assert.equal(pause.resting('betzero', { log: log('LLL'), drawId: 102 }), null, 'only earlier draws count');
});

const cut = name => { const at = source.indexOf(`function ${name}(`); return source.slice(at, source.indexOf('\n}\n', at) + 3); };
const worker = predictionLog => { const c = vm.createContext({ automationStrategy: strategy, tipFollow: require('./tip-follow'), logicPlay: require('./logic-play'), warningPause: pause, logicState: { keys: ['betzero:HOTTEST'], draws: [[100, '', 'W'], [101, '', 'L']] }, predictionLog, followTail: [], lastPrediction: null }); vm.runInContext(cut('warningRest'), c); return c; };
test('worker: off by default, on for every game, also under a suggested plan', () => {
    const c = worker(log('WLLL')), at = { drawId: 104 }, on = { config: { warningPause: true } };
    assert.equal(c.warningRest({ config: {} }, 'u4', at), null);
    assert.equal(c.warningRest(on, 'u4', at).lost, 3);
    assert.equal(c.warningRest(on, 'sum', at), null);
    const own = { warningPause: true, logicPlay: { betzero: 'HOTTEST' } };
    assert.equal(c.warningRest({ config: own }, 'u4', at), null, 'a chosen logic goes by its own results');
    assert.equal(c.warningRest({ config: { ...own, suggestionStrategy: { extension: true } } }, 'u4', at).lost, 3, 'a plan plays the live prediction');
    assert.ok(source.includes('if (isActivePrediction && (followWait(session, key) || warningRest(session, key))) {'), 'every bet passes it');
});
const member = (config = {}, controller = 'extension') => ({ automationControl: { controller, revision: 4 }, stats: { isHalted: false }, martingaleState: {}, config: { initialStakes: {}, maxSteps: {}, enabledGames: {}, ...config } });
const flip = (s, on) => control.command(s, { dashboardAction: 'warning-pause', revision: 1, settings: { on } });
test('the switch works from both screens, while running, and leaves a plan alone', () => {
    for (const controller of ['extension', 'website']) {
        const plan = { extension: true, plans: [{ key: 'betzero', name: 'BetZero', waitLosses: 2 }] }, s = member({ suggestionStrategy: plan }, controller);
        assert.deepEqual(flip(s, true), { done: true, result: { warningPause: true } });
        assert.equal(s.config.suggestionStrategy, plan);
        assert.equal(s.stats.isHalted, false);
        assert.equal(control.settings(s).warningPause, true);
        flip(s, false); assert.equal(s.config.warningPause, false);
    }
});
test('settings that could never bet are refused, whichever is turned on last', () => {
    const plan = wait => ({ suggestionStrategy: { extension: true, plans: [{ key: 'betzero', name: 'BetZero', waitLosses: wait }] } });
    assert.throws(() => flip(member(plan(3)), true), /could never bet/);
    const follow = losses => ({ u4: { on: true, wins: 1, losses, stop: 0 } });
    assert.throws(() => flip(member({ lossFollow: follow(3) }), true), /Follow losses starts BetZero after 3/);
    assert.ok(flip(member({ lossFollow: follow(2) }), true).done);
    assert.ok(flip(member({ ...plan(2), lossFollow: follow(5) }), true).done, 'Follow losses waits while a plan is in use');
    const s = member({ warningPause: true });
    assert.throws(() => control.command(s, { manualSave: true, lossFollow: follow(3) }), /could never bet/);
    assert.throws(() => control.command(s, { manualSave: true, sniperSettings: { betzero: { enabled: true, step: 4, resetLosses: 2 } } }), /Sniper starts BetZero/);
    assert.equal(control.command(s, { manualSave: true, lossFollow: follow(1), sniperSettings: { betzero: { enabled: true, step: 3, resetLosses: 2 } } }), null);
});

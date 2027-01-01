'use strict';
// The test a member sees before saving a suggested plan.
const test = require('node:test'), assert = require('node:assert/strict');
const { replay } = require('./plan-test'), strategy = require('./automation-strategy'), control = require('./automation-control');
const keys = ['u4', 'bet49', 'color', 'sum', 'totalColor', 'totalColor1'], on = value => Object.fromEntries(keys.map(k => [k, value]));
const member = () => ({ automationControl: { controller: 'extension', revision: 3, executorAt: Date.now(), executorToken: '' }, stats: { isHalted: true }, martingaleState: {}, automationHistory: [],
    config: { initialStakes: on(0), maxSteps: on(0), enabledGames: on(false), sniperSettings: {} } });
function history(seed, from, count, chance = .58) {
    let s = seed;
    const next = () => (s = (s * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 5; i++) next();
    return Array.from({ length: count }, (_, i) => ({ drawId: String(from + i), result: { betzero: next() < chance ? 'WIN' : 'LOSS', balls: [1, 2, 3, 4, 5, 6] } }));
}
const line = (text, from = 1) => [...text].map((c, i) => ({ drawId: String(from + i), result: { betzero: { W: 'WIN', L: 'LOSS', S: 'SKIP' }[c] } }));
const settings = { games: ['betzero'], window: 200, capitalMode: false, base: 100, riskLevel: 'off', bet49ProfitMode: 'fixed', tested: true };

test('the replay follows the plan by hand: entry, recovery stake, pause and running out of steps', () => {
    const plan = { waitLosses: 1, pauseLosses: 2, steps: 3, base: 100 };
    // Win opens it, one loss is the entry, 100 is lost, then 254 recovers it and the profit of 65.
    const won = replay(line('WLLW'), 'betzero', plan, [1.65, 1]);
    assert.deepEqual([won.bets, won.wins, won.net, won.biggest, won.ranOut], [2, 1, Math.round(254 * 1.65) - 254 - 100, 254, 0]);
    // Two losses pause it until a win and one more loss; the third loss ends the steps and the loss stays.
    const lost = replay(line('WLLLLWLL'), 'betzero', plan, [1.65, 1]);
    assert.deepEqual([lost.bets, lost.wins, lost.ranOut], [3, 0, 1]);
    assert.equal(lost.net, -(100 + 254 + Math.ceil((354 + 65) / .65)));
    assert.equal(replay(line('WLSLW'), 'betzero', plan, [1.65, 1]).bets, 2, 'a skipped draw changes nothing');
});

test('the replay bets on the same draws with the same stakes as the bot does', () => {
    const plan = { key: 'betzero', name: 'BetZero', waitLosses: 1, pauseLosses: 2, steps: 12, base: 100 }, records = history(7, 1001, 1500, .8), s = member();
    strategy.install(s, { request: { games: ['betzero'], capitalMode: false, bet49ProfitMode: 'fixed' }, plans: [plan], reserve: 0, toDraw: 1000 });
    let net = 0, bets = 0;
    for (const r of records) {
        s.stats.isHalted = false;
        if (strategy.allows(s, 'u4')) {
            const { stake } = strategy.stake(s, 'u4');
            bets++; net += (r.result.betzero === 'WIN' ? Math.round(stake * 1.65) : 0) - stake;
            s.automationHistory = [{ drawId: r.drawId, games: [{ game: 'betzero', unitStake: stake, stake, result: r.result.betzero }] }];
            strategy.settle(s, r, { odds: { u4: 1.65 } }, []);
        }
        strategy.observe(s, [r]);
    }
    const tested = replay(records, 'betzero', plan, [1.65, 1]);
    assert.ok(bets > 100 && tested.ranOut === 0);
    assert.deepEqual([tested.bets, tested.net], [bets, net]);
});

test('a plan that did badly is shown, and saved only when the member says so', () => {
    let seen = 0;
    for (let seed = 1; seed < 60 && !seen; seed++) {
        const s = member(), records = history(seed, 20001, 400), older = history(seed + 500, 10001, 10000);
        const ask = (action, extra = {}, log = records) => control.command(s, { dashboardAction: action, revision: 3, settings: { ...settings, ...extra } }, false, log, older)?.result?.preview;
        let plan; try { plan = ask('strategy-preview'); } catch { continue; }
        if (plan.tests[0].status !== 'weaker') continue;
        seen++;
        assert.equal(plan.good, false);
        assert.equal(plan.tests[0].older.draws, 10000);
        assert.throws(() => control.command(s, { dashboardAction: 'strategy-preview', revision: 3, settings: { ...settings, tested: undefined } }, false, records), /won less often/, 'an older extension still refuses it');
        const sent = { ...plan.request, token: plan.token, toDraw: plan.toDraw };
        assert.throws(() => ask('strategy-apply', sent), /did not do well in its test/);
        // Ten draws later it is still the plan the member looked at; forty draws later it must be tested again.
        const later = n => [...records, ...history(3, 20401, n)];
        assert.throws(() => ask('strategy-apply', { ...sent, accept: true }, later(40)), /Test it again/);
        ask('strategy-apply', { ...sent, accept: true }, later(10));
        assert.deepEqual(s.config.suggestionStrategy.plans, plan.plans);
    }
    assert.equal(seen, 1);
});

test('good needs the check and a profit on the older draws; no older draws means not good', () => {
    const verdicts = new Set();
    for (let seed = 1; seed < 80; seed++) {
        const records = history(seed, 20001, 400), older = history(seed + 900, 10001, 6000, seed % 2 ? .58 : .8);
        let plan; try { plan = strategy.preview(settings, records, older); } catch { continue; }
        const t = plan.tests[0];
        assert.equal(t.good, t.status === 'candidate' && t.older.net > 0);
        verdicts.add(t.good);
        assert.equal(strategy.preview(settings, records, null).good, false);
        assert.equal(strategy.preview(settings, records, null).tests[0].older, null);
    }
    assert.deepEqual([...verdicts].sort(), [false, true]);
});

test('updating the rules keeps a chosen plan when no newer one passes the check', () => {
    const s = member(), plan = { key: 'betzero', name: 'BetZero', waitLosses: 0, pauseLosses: 1, steps: 4, base: 100 };
    strategy.install(s, { request: { ...settings, autoUpdate: true }, plans: [plan], reserve: 0, toDraw: 1000 });
    s.stats.isHalted = false;
    const r = { drawId: '1001', result: { betzero: 'WIN', balls: [] } };
    s.automationHistory = [{ drawId: '1001', games: [{ game: 'betzero', unitStake: 100, stake: 100, result: 'WIN' }] }];
    strategy.settle(s, r, { odds: { u4: 1.65 } }, line('WL'));   // far too little history for a new plan
    assert.equal(s.stats.isHalted, false);
    assert.equal(s.config.suggestionStrategy.plans[0].steps, 4);
    assert.match(s.config.suggestionStrategy.message, /your plan continues/);
});

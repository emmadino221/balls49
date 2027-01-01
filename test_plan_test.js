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

// Draws 50 seconds apart that end now, the way the website keeps them.
function dated(records) {
    const stamp = at => { const d = new Date(at + 3600000), two = n => String(n).padStart(2, '0'); return `${two(d.getUTCDate())}-${'JANFEBMARAPRMAYJUNJULAUGSEPOCTNOVDEC'.substr(d.getUTCMonth() * 3, 3)}-${d.getUTCFullYear()} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}`; };
    return records.map((r, i) => ({ ...r, drawDate: stamp(Date.now() - (records.length - i) * 50000) }));
}
test('today is the whole log; seven days join it to the saved draws, each draw once', () => {
    const all = dated(history(11, 1, 20000)), log = all.slice(-300), older = all.slice(0, -250);   // 50 draws in both
    const ask = (window, extra = {}) => strategy.preview({ ...settings, window, ...extra }, log, older);
    assert.equal(ask('today').draws, 300);
    const week = ask('week');
    assert.ok(week.draws <= 7 * 1728 + 2 && week.draws >= 7 * 1728 - 74, `${week.draws} draws`);
    assert.equal(week.toDraw, '20000');
    assert.ok(week.tests[0].older.draws > 5000, 'tested on the week before');
    // Saved a little later, when older draws have left the seven days and new ones have come in.
    const sent = { ...week.request, toDraw: week.toDraw, fromDraw: String(Number(week.fromDraw) - 3) };
    assert.equal(strategy.preview(sent, log, older).draws, week.draws + 3);
    assert.equal(ask('week', { toDraw: week.toDraw, fromDraw: week.fromDraw }).token, week.token);
    assert.throws(() => ask('week', { toDraw: week.toDraw, fromDraw: '5' }), /Test it again/);
    assert.throws(() => strategy.preview({ ...settings, window: 'week' }, log, null), /could not be read/);
    assert.throws(() => ask('constructor'), /supported draw window/);
});

test('the ranking lists the same plans as testing each one, safest first', async () => {
    const all = dated(history(11, 1, 26000)), log = all.slice(-1200), older = all.slice(0, -1100);
    const input = { ...settings, games: ['betzero'] }, { plans, left } = await strategy.rank(input, log, older);
    assert.equal(plans.reduce((n, p) => n + 1 + p.also.length, left), 7);
    assert.ok(plans.length > 1);
    assert.equal(new Set(plans.map(p => p.rule + p.good)).size, plans.length, 'the same plan is listed once');
    for (const [i, p] of plans.entries()) {
        const { tests: [t], plans: [made] } = strategy.preview({ ...input, window: p.window }, log, older);
        assert.deepEqual([p.fell, p.biggest, p.net, p.bets, p.good, p.base], [t.older.worstDrop, t.older.biggest, t.older.net, t.older.bets, t.good, made.base], String(p.window));
        if (i) assert.ok(plans[i - 1].fell + plans[i - 1].biggest <= p.fell + p.biggest);
    }
    await assert.rejects(strategy.rank(input, log, null), /could not be read/);
    await assert.rejects(strategy.rank({ ...input, base: 10 }, log, older), /base stake from NGN 50/);
});

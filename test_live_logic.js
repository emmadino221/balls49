'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const live = require('./live-logic'), rules = require('./adaptive-rules');
const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8').replace(/\r\n/g, '\n');
let id = 1000;
const results = line => [...line].map(x => ({ drawId: ++id, outcomes: Object.fromEntries(rules.MARKETS.map(m => [m, x === 'W' ? 'WIN' : x === 'L' ? 'LOSS' : 'SKIP'])) }));
const step = (state, line, locks) => rules.update(state, results(line), [], id + 1, { locks });

test('locks: only known markets and logics; automatic removes one; the start time stays when nothing changes', () => {
    const a = live.set({}, 'betzero', 'HOTTEST', 5);
    assert.deepEqual(a, { betzero: { rule: 'HOTTEST', at: 5 } });
    assert.equal(live.set(a, 'betzero', 'HOTTEST', 9).betzero.at, 5);
    assert.deepEqual(live.set(a, 'betzero', null), {});
    for (const [m, r] of [['nope', 'HOTTEST'], ['betzero', 'MAJORITY'], ['bet49', 'FAST_FOUR'], ['betzero', ''], ['__proto__', null]]) assert.throws(() => live.set(a, m, r));
    assert.deepEqual(live.clean({ betzero: { rule: 'BAD' }, hilo: { rule: 'MINORITY', at: 'x' }, junk: 1 }), { hilo: { rule: 'MINORITY', at: null } });
    assert.deepEqual(live.clean(null), {});
    const v = live.view(a, { betzero: 'COLDEST' }).markets;
    assert.deepEqual([v.betzero.locked, v.betzero.using, v.betzero.logics.length, v.hilo.locked], ['HOTTEST', 'COLDEST', 7, null]);
});
test('a locked market takes its logic and keeps it through any losing run; the others switch as before', () => {
    const locks = { betzero: 'HOTTEST' };
    let { state, switched } = step(null, 'W', locks);
    assert.equal(state.markets.betzero.rule, 'HOTTEST');
    ({ state, switched } = step(state, 'LLLLLLLLLL', locks));
    assert.equal(state.markets.betzero.rule, 'HOTTEST');
    assert.equal(state.markets.betzero.run, 10, 'its losing run is still counted');
    assert.ok(!switched.some(x => x.market === 'betzero') && switched.some(x => x.market === 'rainbow'));
    const record = rules.cleanRecord(JSON.parse(JSON.stringify(rules.forRecord(state, switched, locks))));
    assert.deepEqual(record.locked, ['betzero']);
    assert.equal(record.rules.betzero, 'HOTTEST');
    // Back to automatic: the next loss goes past its record, so it switches again.
    ({ state, switched } = step(state, '', {}));
    assert.equal(state.markets.betzero.rule, 'HOTTEST');
    ({ state, switched } = step(state, 'L', {}));
    assert.notEqual(state.markets.betzero.rule, 'HOTTEST');
});
test('Learning and Highest play only while the owner keeps them: automatic starts again at the first logic and never switches to them', () => {
    let high = step(null, 'WLL', { betzero: 'LEARNED_HIGHEST' }).state;
    assert.equal(high.markets.betzero.rule, 'LEARNED_HIGHEST');
    assert.equal(step(high, '', {}).state.markets.betzero.rule, rules.DEFAULT.betzero);
    let { state } = step(null, 'WLL', { rainbow: 'LEARNED' });
    assert.equal(state.markets.rainbow.rule, 'LEARNED');
    ({ state } = step(state, '', {}));
    assert.equal(state.markets.rainbow.rule, rules.DEFAULT.rainbow);
    for (const m of ['betzero', 'rainbow', 'totalColor']) for (const from of rules.RULES[m]) {
        const tally = Object.fromEntries(rules.RULES[m].map(r => [r, r.startsWith('LEARNED') ? [0, 100] : [90, 100]]));
        assert.doesNotMatch(rules.nextRule(m, from, tally), /^LEARNED/);
        assert.doesNotMatch(rules.nextRule(m, from, {}), /^LEARNED/);
    }
});
test('without locks nothing changes, and old records read as not locked', () => {
    id = 5000; const a = step(null, 'WLLWLLLLWLLLLLLW', undefined); id = 5000; const b = step(null, 'WLLWLLLLWLLLLLLW', {});
    assert.deepEqual(a, b);
    assert.deepEqual(rules.cleanRecord({ rules: { betzero: 'COLDEST' }, runs: {} }).locked, undefined);
});
const cut = name => { const at = source.indexOf(`function ${name}(`); return source.slice(at, source.indexOf('\n}\n', at) + 3); };
test('worker: the lock reaches the prediction, also when switching is off or the update fails', () => {
    const make = extra => { const c = vm.createContext({ adaptiveRules: rules, liveLogic: live, logicLocks: { hilo: { rule: 'MINORITY', at: 1 } }, ADAPTIVE_RULES_ON: true, adaptiveState: null, predictionLog: [], drawArchive: [], betzeroSingle: {}, saveJSON() {}, ADAPTIVE_RULES_FILE: '', console: { log() {}, error() {} }, ...extra }); vm.runInContext(cut('currentAdaptiveRules'), c); return c.currentAdaptiveRules([], 1); };
    assert.equal(make({}).rules.hilo, 'MINORITY');
    assert.deepEqual([...make({}).record.locked], ['hilo']);
    assert.equal(make({ ADAPTIVE_RULES_ON: false }).rules.hilo, 'MINORITY');
    assert.equal(make({ predictionLog: null }).rules.hilo, 'MINORITY');
});
test('only the owner reaches it, through the signed worker request', () => {
    const at = source.indexOf("parsedUrl.pathname === '/admin/live-logic'"), route = source.slice(at, at + 400);
    assert.match(route, /if \(!siteSession\(req\)\?\.admin\) return sendJson\(res, 401/);
    assert.ok(source.indexOf("data.action === 'live-logic'") > source.indexOf('subscriptions.validRequest(req, data, PREDICTION_INGEST_SECRET)'));
});

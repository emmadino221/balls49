'use strict';
// Rules that change after a record losing run: each rule's pick, how a pick is judged, replays and switches.
const test = require('node:test');
const assert = require('node:assert/strict');
const adaptive = require('./adaptive-rules');

const MIDNIGHT = Date.UTC(2026, 11, 14, 23);
// Draws 1..count after midnight, one a minute, all drawing `balls` (or balls(id)).
const drawsOf = (count, balls) => Array.from({ length: count }, (_, i) => {
    const id = i + 1, b = typeof balls === 'function' ? balls(id) : balls;
    return { id: String(id), dr: b.join(','), timestamp: new Date(MIDNIGHT + id * 60000).toISOString() };
});
const stats = extra => ({ source: 'OWN_DRAWS', sourceDrawId: 100, available: true,
    numberCounts: Array.from({ length: 49 }, (_, i) => i + 1 === 7 ? 0 : i + 1 === 30 ? 9 : 3),
    numberGaps: Array.from({ length: 49 }, (_, i) => [2, 3, 4, 5, 6, 8].includes(i + 1) ? 0 : 5),
    colourTotals: { red: 10, blue: 8, green: 12, black: 2, windowSize: 32 }, highLow: { h: 3, l: 2 },
    highLowCounts: { h: 15, l: 12, m: 5 }, ...extra });

test('each rule picks from our statistics', () => {
    const s = stats();
    assert.deepEqual(adaptive.pick('betzero', 'COLDEST', s, 101).slice(0, 1), [7]);
    assert.deepEqual(adaptive.pick('bet49', 'HOTTEST', s, 101), [30]);
    assert.deepEqual(adaptive.pick('betzero', 'LAST_DRAW', s, 101), [2, 3, 4, 5]);     // last draw: 2,3,4,5,6,8
    assert.equal(adaptive.pick('rainbow', 'FEWEST_WINS', s, 101), 'blue');
    assert.equal(adaptive.pick('rainbow', 'MOST_WINS', s, 101), 'green');
    assert.equal(adaptive.pick('rainbow', 'LAST_WINNER', s, 101), 'blue');             // 2, 5, 8 blue beat 3, 6 green
    assert.deepEqual(adaptive.pick('totalColor', 'FEWEST_PAIR', s, 101), ['blue', 'red']);
    assert.deepEqual(adaptive.pick('totalColor', 'MOST_PAIR', s, 101), ['red', 'green']);
    assert.equal(adaptive.pick('hilo', 'MAJORITY', s, 101), 'HIGH');
    assert.equal(adaptive.pick('hilo', 'MINORITY', s, 101), 'LOW');
    assert.equal(adaptive.pick('hilo', 'LAST_SIDE', s, 101), 'LOW');                   // 2+3+4+5+6+8 = 28
    assert.equal(adaptive.pick('rainbow', 'FEWEST_WINS', stats({ colourTotals: { red: 8, blue: 8, green: 9 } }), 101), null);
    assert.equal(adaptive.pick('bet49', 'HOTTEST', s, 102), null);                       // statistics are for draw 101
});

test('picks are judged by each market\'s own win rule', () => {
    const balls = [1, 4, 7, 2, 3, 40];                    // red 1,4,7,40; blue 2; green 3 -> red wins; sum 57 LOW
    assert.equal(adaptive.judge('betzero', [5, 6, 8, 9], balls), 'W');
    assert.equal(adaptive.judge('betzeroSingle', [7], balls), 'L');
    assert.equal(adaptive.judge('bet49', [7], balls), 'W');
    assert.equal(adaptive.judge('rainbow', 'red', balls), 'W');
    assert.equal(adaptive.judge('rainbow', 'blue', balls), 'L');
    assert.equal(adaptive.judge('totalColor1', 'red', balls), 'W');
    assert.equal(adaptive.judge('totalColor', ['blue', 'green'], balls), 'L');
    assert.equal(adaptive.judge('hilo', 'LOW', balls), 'W');
});

test('a replay counts each rule on the 100 draws before; the switch takes the other rule that lost least', () => {
    // Every draw is 1..6: hot numbers keep coming, cold numbers stay away, the sum is LOW, colours tie.
    const draws = drawsOf(40, [1, 2, 3, 4, 5, 6]);
    const tally = adaptive.replay(draws, 41, 'bet49');
    assert.deepEqual(tally, { HOTTEST: [0, 39], COLDEST: [39, 39], LAST_DRAW: [0, 39] });   // draws 2..40 (draw 1 has nothing before it)
    assert.equal(adaptive.nextRule('bet49', 'COLDEST', tally), 'HOTTEST');       // tie with LAST_DRAW: list order
    assert.equal(adaptive.nextRule('bet49', 'HOTTEST', tally), 'LAST_DRAW');     // never the rule in use
    assert.deepEqual(adaptive.replay(draws, 41, 'rainbow'), { FEWEST_WINS: [0, 0], MOST_WINS: [0, 0], LAST_WINNER: [0, 0] });
    assert.equal(adaptive.nextRule('rainbow', 'FEWEST_WINS', adaptive.replay(draws, 41, 'rainbow')), 'MOST_WINS');   // too few: next in list
});

test('a market switches only when its losing run beats the longest of the last 100 draws', () => {
    const draws = drawsOf(60, [1, 2, 3, 4, 5, 6]);
    const result = (drawId, bet49) => ({ drawId, outcomes: { bet49 } });
    // Seeding: today's runs are counted (3, then 4), nothing switches.
    const seedResults = [1, 2, 3].map(i => result(i, 'LOSS')).concat([result(4, 'WIN')], [5, 6, 7, 8].map(i => result(i, 'LOSS')), [result(9, 'WIN')]);
    const seeded = adaptive.update(null, seedResults, draws, 10, { seed: true });
    assert.deepEqual(seeded.switched, []);
    assert.deepEqual(seeded.state.markets.bet49.runs.map(r => r[1]), [3, 4]);
    assert.equal(seeded.state.lastDrawId, 9);
    // 4 losses in a row only equal the longest: no switch. The 5th beats it: switch.
    let state = seeded.state;
    ({ state } = adaptive.update(state, [10, 11, 12, 13].map(i => result(i, 'LOSS')), draws, 14));
    assert.equal(state.markets.bet49.rule, 'HOTTEST');
    assert.equal(state.markets.bet49.run, 4);
    const five = adaptive.update(state, [result(14, 'LOSS')], draws, 15);
    assert.equal(five.switched.length, 1);
    assert.deepEqual({ ...five.switched[0], tally: undefined }, { market: 'bet49', drawId: 15, afterDrawId: 14, from: 'HOTTEST', to: 'COLDEST', run: 5, longest: 4, tally: undefined });   // 13 replayed draws: too few, so the next rule
    assert.equal(five.state.markets.bet49.rule, 'COLDEST');
    assert.equal(five.state.markets.bet49.run, 0);
    // The run that switched becomes the new longest: the next switch needs 6 in a row.
    const after = adaptive.update(five.state, [15, 16, 17, 18, 19].map(i => result(i, 'LOSS')), draws, 20);
    assert.deepEqual(after.switched, []);
    assert.equal(adaptive.forRecord(after.state).runs.bet49[1], 5);
    // Runs that ended more than 100 draws ago no longer count.
    const later = adaptive.update(after.state, [result(130, 'SKIP')], draws, 131);
    assert.equal(adaptive.forRecord(later.state).runs.bet49[1], 1);          // only MIN_RECORD - 1 left
    assert.equal(later.state.markets.bet49.run, 5);                           // the run in progress is kept
    // Skips do not break a run, and an unsettled result stops the update there.
    const skip = adaptive.update(state, [result(14, 'SKIP'), { drawId: 15, outcomes: null }, result(16, 'LOSS')], draws, 17);
    assert.equal(skip.state.lastDrawId, 14);
    assert.equal(skip.state.markets.bet49.run, 4);
});

test('the saved state survives real draw numbers (in the millions)', () => {
    const big = 5944360;
    const draws = drawsOf(30, [1, 2, 3, 4, 5, 6]).map(d => ({ ...d, id: String(Number(d.id) + big) }));
    const step = (state, id) => adaptive.update(state, [{ drawId: id, outcomes: { hilo: 'LOSS' } }], draws, id + 1);
    const one = step(null, big + 25);
    assert.equal(adaptive.clean(one.state).lastDrawId, big + 25);
    const two = step(one.state, big + 26);
    assert.equal(two.switched.length, 1);
    assert.equal(adaptive.cleanRecord(adaptive.forRecord(two.state, two.switched)).switched[0].drawId, big + 27);
});

test('a fresh state needs at least 2 losses in a row to switch', () => {
    const draws = drawsOf(60, [1, 2, 3, 4, 5, 6]);
    const one = adaptive.update(null, [{ drawId: 59, outcomes: { hilo: 'LOSS' } }], draws, 60);
    assert.deepEqual(one.switched, []);
    const two = adaptive.update(one.state, [{ drawId: 60, outcomes: { hilo: 'LOSS' } }], draws, 61);
    assert.equal(two.switched[0].to, 'LAST_SIDE');      // MINORITY (HIGH) lost every replayed draw; LAST_SIDE (LOW) none
    // With fewer than 30 replayed draws, the next rule in the list is taken instead.
    const few = drawsOf(20, [1, 2, 3, 4, 5, 6]);
    const early = adaptive.update(adaptive.update(null, [{ drawId: 19, outcomes: { hilo: 'LOSS' } }], few, 20).state,
        [{ drawId: 20, outcomes: { hilo: 'LOSS' } }], few, 21);
    assert.equal(early.switched[0].to, 'MINORITY');
});

test('live picks follow the chosen rules, and saved choices are cleaned', () => {
    const s = stats();
    const p = adaptive.picks(s, 101, { ...adaptive.DEFAULT, bet49: 'COLDEST', rainbow: 'MOST_WINS', hilo: 'MINORITY' });
    assert.deepEqual(p.bet49, [7]);
    assert.equal(p.betzeroSingle, 7);
    assert.equal(p.rainbow, 'green');
    assert.equal(p.totalColor1, 'blue');                   // still its default, fewest wins
    assert.equal(p.hilo, 'LOW');
    assert.deepEqual(adaptive.picks(s, 101, { bet49: 'NONSENSE' }).bet49, [30]);
    assert.equal(adaptive.cleanRecord(null), null);
    assert.deepEqual(adaptive.cleanRecord({ rules: { bet49: 'COLDEST', hilo: 'X' }, runs: { bet49: [2, 5], hilo: [-1, 2] },
        switched: [{ market: 'bet49', drawId: 9, afterDrawId: 8, from: 'HOTTEST', to: 'COLDEST', run: 6, longest: 5, tally: { COLDEST: [2, 5], HOTTEST: [199, 1] } },
            { market: 'bet49', from: 'HOTTEST', to: 'NOPE', drawId: 9, run: 1, longest: 1 }] }),
        { rules: { bet49: 'COLDEST' }, runs: { bet49: [2, 5] },
            switched: [{ market: 'bet49', drawId: 9, afterDrawId: 8, from: 'HOTTEST', to: 'COLDEST', run: 6, longest: 5, tally: { COLDEST: [2, 5] } }] });
});

test('every rule has a short public tag in one of the tones', () => {
    const adaptiveRules = require('./adaptive-rules');
    for (const market of adaptiveRules.MARKETS) for (const rule of adaptiveRules.RULES[market]) {
        const t = adaptiveRules.tag(rule);
        assert.ok(t && t.short.length <= 9 && t.long, rule);
        assert.ok(['least', 'most', 'last', 'fast', 'slow', 'learn'].includes(t.tone), rule);
    }
    assert.deepEqual(adaptiveRules.tag('HOTTEST'), { rule: 'HOTTEST', short: 'Hot', long: 'Most drawn', tone: 'most' });
    const tags = adaptiveRules.tags({ rainbow: 'LAST_WINNER', hilo: 'NOT_A_RULE' });
    assert.deepEqual(Object.keys(tags), ['rainbow']);
    assert.equal(tags.rainbow.short, 'Last win');
    assert.deepEqual(adaptiveRules.tags(null), {});
});

test('a tag carries its rule\'s worst losing streak when it is known', () => {
    const adaptiveRules = require('./adaptive-rules');
    const tags = adaptiveRules.tags({ rainbow: 'MOST_WINS', hilo: 'MAJORITY' }, { rainbow: { MOST_WINS: 7, FEWEST_WINS: 9 }, hilo: {} });
    assert.equal(tags.rainbow.worst, 7);
    assert.equal('worst' in tags.hilo, false);
    assert.equal('worst' in adaptiveRules.tags({ rainbow: 'MOST_WINS' }).rainbow, false);
});

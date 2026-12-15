'use strict';
// Loss review: what was known before each draw, what the draw did when we lost, and the totals.
const test = require('node:test');
const assert = require('assert');
const { DatabaseSync } = require('node:sqlite');
const { explain, createLossReview, drawTime } = require('./loss-review');

// Colours: n % 3 === 1 red, 2 blue, 0 green; 49 is yellow and counts for no colour.
const earlierMap = draws => new Map(draws.map((balls, i) => [100 - i - 1, balls]));   // draws[0] is draw 99
const record = (predicted, balls) => ({ drawId: 100, drawDate: '15-DEC-2026 15:5', predicted, result: { balls } });

test('BetZero: a loss names the numbers that came out and whether they were repeats', () => {
    const before = [[17, 2, 3, 5, 6, 8], [9, 10, 11, 12, 13, 14], [20, 21, 22, 23, 24, 25]];
    const out = explain(record({ betzero: [17, 33, 40, 44] }, [17, 33, 1, 4, 7, 47]), { betzero: 'LOSS' }, earlierMap(before));
    assert.equal(out.betzero.o, 'L');
    assert.deepEqual(out.betzero.h, ['severalHit', 'hitRepeat']);
    assert.equal(out.betzero.t, '17 (also in the last draw) and 33 came out.');
    assert.deepEqual(out.betzero.s, { pickInLastDraw: true });   // 5 or 10 earlier draws are not known
});

test('situations need enough earlier draws, and a missing draw ends the look-back', () => {
    const clean = Array.from({ length: 10 }, (_, i) => [1, 2, 3, 4, 5, 6].map(n => n + i * 4));   // 48 never appears
    const out = explain(record({ bet49: [48] }, [48, 2, 3, 4, 5, 6]), { bet49: 'WIN' }, earlierMap(clean));
    assert.deepEqual(out.bet49, { o: 'W', s: { pickInLastDraw: false, pickInLast5: false, pickAwayLast10: true } });
    const gap = new Map([[99, [1, 2, 3, 4, 5, 6]], [97, [7, 8, 9, 10, 11, 12]]]);   // draw 98 missing
    assert.deepEqual(explain(record({ bet49: [7] }, [7, 2, 3, 4, 5, 6]), { bet49: 'WIN' }, gap).bet49.s, { pickInLastDraw: false });
});

test('Rainbow, Winning Color and 3-way losses say which colour won', () => {
    // last draw: red 1,4,7 won (3 red). This draw: red 10,13,16 (3), blue 2 (1), green 3,6 (2) -> red wins.
    const before = [[1, 4, 7, 2, 3, 49]];
    const balls = [10, 13, 16, 2, 3, 6];
    const out = explain(record({
        rainbow: 'blue', totalColor1: { status: 'ACTIVE', top1: ['green'] },
        totalColor: { status: 'ACTIVE', topColors: ['blue', 'green', 'black'], noWinColor: 'red' },
    }, balls), { rainbow: 'LOSS', totalColor1: 'LOSS', totalColor: 'LOSS' }, earlierMap(before));
    assert.deepEqual(out.rainbow.h, ['pickOnce', 'winnerRepeated']);
    assert.equal(out.rainbow.t, 'Blue came out only once (2 needed); red won with 3 balls.');
    assert.deepEqual(out.rainbow.s, { pickWonLastDraw: false });
    assert.deepEqual(out.totalColor1.h, ['otherWon', 'winnerRepeated']);
    assert.equal(out.totalColor1.t, 'We picked green (2 balls); red won with 3 balls.');
    assert.deepEqual(out.totalColor.h, ['leftOutWon', 'winnerRepeated']);
    assert.deepEqual(out.totalColor.s, { leftOutWonLastDraw: true });
});

test('High / Low: a loss gives the sum, its side and a run of that side', () => {
    const low = [1, 2, 3, 4, 5, 6];                    // sum 21, LOW
    const before = [low, low.map(n => n + 6), low.map(n => n + 12)];
    const out = explain(record({ hilo: 'HIGH' }, [1, 2, 3, 4, 5, 7]), { hilo: 'LOSS' }, earlierMap(before));
    assert.deepEqual(out.hilo.s, { lastDrawSameSide: false, lastDrawMid: false, oppositeRun3: true });
    assert.deepEqual(out.hilo.h, ['oppositeSide', 'sideRepeated']);
    assert.equal(out.hilo.t, 'We picked HIGH; the sum was 22 (LOW). LOW has now come 4 draws in a row.');
});

test('skips, unreadable draws and missing picks are left out', () => {
    assert.deepEqual(explain(record({ betzero: [1, 2, 3, 4] }, [1, 2, 3]), { betzero: 'LOSS' }, new Map()), {});
    assert.deepEqual(explain(record({ betzero: [1, 2, 3, 4], rainbow: 'SKIP' }, [1, 2, 3, 4, 5, 6]), { betzero: 'SKIP', rainbow: 'SKIP' }, new Map()), {});
});

test('stored reviews add up per market, and situations are judged only with enough picks', () => {
    let clock = Date.UTC(2026, 11, 15, 16);
    const review = createLossReview(new DatabaseSync(':memory:'), () => clock);
    // 241 Bet49 picks: when our number was in the last draw (every other draw) we always lose.
    const balls = new Map();
    for (let id = 1; id <= 241; id++) {
        const repeat = id % 2 === 0;
        balls.set(id - 1, repeat ? [5, 1, 2, 3, 4, 6] : [7, 8, 9, 10, 11, 12]);
        const drawn = repeat ? [20, 21, 22, 23, 24, 25] : [5, 31, 32, 33, 34, 35];
        const rec = { drawId: id, drawDate: '15-DEC-2026 15:0', predicted: { bet49: [5] }, result: { balls: drawn } };
        review.remember(rec, { bet49: repeat ? 'LOSS' : 'WIN' }, balls);
        balls.set(id, drawn);
    }
    const bet49 = review.read({ days: 1 }).markets.bet49;
    assert.equal(bet49.settled, 241);
    const inLast = bet49.situations.find(s => s.key === 'pickInLastDraw');
    assert.equal(inLast.label, 'Our number was in the last draw');
    assert.ok(inLast.yes.picks >= 100 && inLast.no.picks >= 100);
    assert.equal(inLast.verdict, 'worse');
    assert.equal(bet49.recent.length, 25);
    assert.equal(bet49.recent[0].drawId, 240);
    assert.equal(bet49.happened[0].key, 'pickMissed');
    // A later `since` leaves everything out.
    assert.equal(review.read({ days: 1, since: clock + 1 }).markets.bet49.settled, 0);
});

test('draw dates in Nigeria time become UTC hours', () => {
    assert.equal(drawTime('15-DEC-2026 15:5'), Date.UTC(2026, 11, 15, 14));
    assert.equal(drawTime('2026-12-15T14:35:00Z'), Date.UTC(2026, 11, 15, 14, 35));
    assert.equal(drawTime('nonsense'), null);
});

test('each pick keeps its rule, the losing run now, and the switches with their replay', () => {
    const review = createLossReview(new DatabaseSync(':memory:'), () => Date.UTC(2026, 11, 15, 16));
    const switched = [{ market: 'bet49', drawId: 100, afterDrawId: 99, from: 'HOTTEST', to: 'COLDEST', run: 9, longest: 8,
        tally: { HOTTEST: [18, 20], COLDEST: [15, 20], LAST_DRAW: [17, 20] } }];
    const rows = [[100, [7, 2, 3, 4, 5, 6], switched, [0, 9]], [101, [8, 9, 10, 11, 12, 13], [], [1, 9]]];
    for (const [id, drawn, sw, run] of rows) {
        review.remember({ drawId: id, drawDate: '15-DEC-2026 15:0', adaptive: { rules: { bet49: 'COLDEST' }, runs: { bet49: run }, switched: sw },
            predicted: { bet49: [7] }, result: { balls: drawn } }, { bet49: drawn.includes(7) ? 'WIN' : 'LOSS' }, new Map());
    }
    const bet49 = review.read({ days: 1 }).markets.bet49;
    assert.deepEqual(bet49.rules.find(r => r.rule === 'COLDEST'), { rule: 'COLDEST', label: 'Numbers that came out least', picks: 2, losses: 1 });
    assert.deepEqual(bet49.now, { drawId: 101, rule: 'COLDEST', label: 'Numbers that came out least', run: 1, longest: 9 });
    assert.equal(bet49.switches.length, 1);
    assert.equal(bet49.switches[0].toLabel, 'Numbers that came out least');
    assert.deepEqual(bet49.switches[0].replay.find(r => r.rule === 'COLDEST'), { rule: 'COLDEST', label: 'Numbers that came out least', losses: 15, judged: 20 });
    // Switching started in the 15:00 hour (14:00 UTC): the page counts from that hour and its first draw.
    const all = review.read({ days: 1 });
    assert.equal(all.rulesSince, Date.UTC(2026, 11, 15, 14));
    assert.equal(all.rulesFromDraw, 100);
    assert.equal(review.read({ days: 1, fromDraw: 101 }).markets.bet49.now.drawId, 101);
    assert.equal(review.read({ days: 1, fromDraw: 102 }).markets.bet49.settled, 0);
});

test('without rule data there is no switching start', () => {
    const review = createLossReview(new DatabaseSync(':memory:'), () => Date.UTC(2026, 11, 15, 16));
    review.remember({ drawId: 5, drawDate: '15-DEC-2026 15:0', predicted: { bet49: [7] }, result: { balls: [1, 2, 3, 4, 5, 6] } }, { bet49: 'LOSS' }, new Map());
    assert.equal(review.read({ days: 1 }).rulesSince, null);
    assert.equal(review.read({ days: 1 }).rulesFromDraw, null);
});

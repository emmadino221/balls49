'use strict';
// Rule periods: each market's rule from one switch to the next, with every losing streak in it.
const test = require('node:test');
const assert = require('assert');
const { rulePeriods } = require('./loss-review');

// One loss_review row: rainbow's outcome and rule, and optionally a switch made before this draw.
const row = (id, o, r, switched) => ({ draw_id: id, draw_time: id * 1000, data: JSON.stringify({
    ...(o ? { rainbow: { o, r } } : {}), _a: { runs: {}, switched: switched ? [{ market: 'rainbow', drawId: id, from: switched, to: r, run: 3, longest: 2 }] : [] } }) });

test('splits periods at switches and lists every losing streak, skips not breaking a streak', () => {
    const rows = [
        row(10, 'L', 'FEWEST_WINS'), row(11, 'W', 'FEWEST_WINS'),
        row(12, 'L', 'FEWEST_WINS'), row(13, null, null), row(14, 'L', 'FEWEST_WINS'), row(15, 'W', 'FEWEST_WINS'),
        row(16, 'L', 'FEWEST_WINS'), row(17, 'L', 'FEWEST_WINS'), row(18, 'L', 'FEWEST_WINS'),
        row(19, 'W', 'MOST_WINS', 'FEWEST_WINS'), row(20, 'L', 'MOST_WINS'), row(21, 'L', 'MOST_WINS')];
    const { fromDraw, markets } = rulePeriods(rows);
    assert.equal(fromDraw, 10);
    const [first, second] = markets.rainbow.periods;
    assert.equal(first.rule, 'FEWEST_WINS');
    assert.equal(first.fromStart, true);
    assert.equal(first.startDraw, 10);
    assert.equal(first.endDraw, 18);
    assert.equal(first.draws, 9);
    assert.equal(first.picks, 8);
    assert.deepEqual(first.streaks, [1, 2, 3]);
    assert.equal(first.endedBy, 3);
    assert.equal(first.longest, 3);
    assert.deepEqual(first.counts, { 2: 1, 3: 1, 4: 0, '5+': 0 });
    assert.equal(first.open, false);

    assert.equal(second.rule, 'MOST_WINS');
    assert.equal(second.startDraw, 19);
    assert.equal(second.open, true);
    assert.deepEqual(second.streaks, []);
    assert.equal(second.run, 2);
    assert.equal(second.longest, 2);
    assert.deepEqual(second.counts, { 2: 1, 3: 0, 4: 0, '5+': 0 });

    assert.deepEqual(first.worst, { length: 3, from: 16, to: 18, fromTime: 16000, toTime: 18000, running: false });
    assert.deepEqual(second.worst, { length: 2, from: 20, to: 21, fromTime: 20000, toTime: 21000, running: true });

    // Worst first: FEWEST_WINS (3) before MOST_WINS (2); the unused rule last.
    assert.deepEqual(markets.rainbow.rules.map(r => r.rule), ['FEWEST_WINS', 'MOST_WINS', 'LAST_WINNER', 'LEARNED']);
    const fewest = markets.rainbow.rules[0];
    assert.equal(fewest.periods, 1);
    assert.equal(fewest.longest, 3);
    assert.equal(fewest.worst.from, 16);
    assert.deepEqual(markets.rainbow.worst.map(w => [w.rule, w.length, w.from, w.to]), [['FEWEST_WINS', 3, 16, 18]]);
    assert.equal(markets.rainbow.rules.find(r => r.rule === 'LAST_WINNER').periods, 0);
    assert.deepEqual(markets.hilo.periods, []);
});

test('a switch seen on a draw the market skipped still starts the new period there', () => {
    const rows = [row(10, 'L', 'FEWEST_WINS'), row(11, null, 'MOST_WINS', 'FEWEST_WINS'), row(12, 'W', 'MOST_WINS')];
    const p = rulePeriods(rows).markets.rainbow.periods;
    assert.equal(p.length, 2);
    assert.equal(p[1].startDraw, 11);
    assert.equal(p[1].picks, 1);
});

test('no rows gives empty periods', () => {
    const { fromDraw, markets } = rulePeriods([]);
    assert.equal(fromDraw, null);
    assert.deepEqual(markets.rainbow.periods, []);
    assert.deepEqual(markets.rainbow.worst, []);
});

test('a tie for the longest streak lists every rule that reached it', () => {
    const rows = [row(10, 'L', 'FEWEST_WINS'), row(11, 'L', 'FEWEST_WINS'), row(12, 'W', 'MOST_WINS', 'FEWEST_WINS'),
        row(13, 'L', 'MOST_WINS'), row(14, 'L', 'MOST_WINS'), row(15, 'W', 'MOST_WINS')];
    const worst = rulePeriods(rows).markets.rainbow.worst;
    assert.deepEqual(worst.map(w => [w.rule, w.length]), [['FEWEST_WINS', 2], ['MOST_WINS', 2]]);
});

test('worstByRule gives each used rule its longest losing streak', () => {
    const { worstByRule } = require('./loss-review');
    const rows = [row(10, 'L', 'FEWEST_WINS'), row(11, 'L', 'FEWEST_WINS'), row(12, 'L', 'FEWEST_WINS'),
        row(13, 'W', 'MOST_WINS', 'FEWEST_WINS'), row(14, 'L', 'MOST_WINS')];
    const worst = worstByRule(rulePeriods(rows));
    assert.deepEqual(worst.rainbow, { FEWEST_WINS: 3, MOST_WINS: 1 });
    assert.deepEqual(worst.hilo, {});
});

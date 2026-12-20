'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const stay = require('./stay-statistics');
const adaptive = require('./adaptive-rules');

// Six balls for a draw: the given numbers, filled up with numbers from 40 to 48 that change each draw.
const fill = (id, nums) => { const out = [...nums]; for (let k = 0; out.length < 6; k++) { const n = 40 + (id + k) % 9; if (!out.includes(n)) out.push(n); } return out; };

test('a stay counts the draws from coming out on its own to coming out two draws in a row', () => {
    // 7: alone at 1, again alone at 4, then 9 and 10 in a row -> stay 10 - 1 = 9.
    const archive = stay.merge([], [[1, [7, 1, 2, 3, 4, 5]], [2, [8, 1, 2, 3, 4, 5]], [4, [7, 11, 12, 13, 14, 15]]]);
    assert.deepEqual(archive.map(([id]) => id), [1, 2, 4]);
    const rows = [];
    for (let id = 1; id <= 10; id++) rows.push([id, fill(id, id === 1 || id === 4 || id === 9 || id === 10 ? [7] : [])]);
    const s = stay.stays(rows, 11);
    assert.equal(s.stays[6], 1);
    assert.equal(s.open[6], null, 'the stay has ended');
    assert.equal(s.available, false);
    assert.equal(s.reason, 'TOO_FEW_DRAWS');
});

test('a missing draw drops the open stays; draws outside the window are ignored', () => {
    const rows = [[1, fill(1, [7])], [3, fill(3, [7])], [4, fill(4, [7])]];   // draw 2 missing
    const s = stay.stays(rows, 5);
    assert.equal(s.stays[6], 1);
    // The stay started at draw 3 (after the gap), so it lasted 4 - 3 = 1 draw, not 3.
    assert.equal(s.avg[6], null, 'fewer than 3 stays: not ranked');
    assert.equal(stay.stays(rows, 6).reason, 'LAST_DRAW_MISSING', 'draw 5 is missing');
    assert.equal(stay.stays([[1, fill(1, [7])]], 1).draws, 0, 'only draws before the target');
});

test('merge keeps the newest 2,000 valid draws and does not change a kept draw', () => {
    const many = Array.from({ length: 2100 }, (_, i) => ({ id: i + 1, dr: fill(i + 1, []).join(',') }));
    const kept = stay.merge([], many);
    assert.equal(kept.length, 2000);
    assert.equal(kept[0][0], 101);
    const again = stay.merge(kept, [{ id: 2100, balls: [1, 2, 3, 4, 5, 6] }, { id: 2101, balls: [1, 1, 2, 3, 4, 5] }, { id: 'x', balls: [1, 2, 3, 4, 5, 6] }]);
    assert.deepEqual(again[again.length - 1], kept[kept.length - 1], 'invalid draws are dropped and kept draws stay');
});

// 600 draws in a row. Number 1 comes out in pairs often (short stays), number 2 rarely.
function archiveWithStays() {
    const rows = [];
    for (let id = 1; id <= 600; id++) {
        const nums = [];
        if (id % 10 === 1 || id % 10 === 2) nums.push(1);              // stay 1 every 10 draws
        if (id % 100 === 3 || id % 100 === 53 || id % 100 === 54 || id === 590) nums.push(2);   // stay 51; on 1 again from 590
        for (const n of [3, 4, 5, 6, 7, 8]) if ([0, 1, 4].includes((id + n) % 7)) nums.push(n);   // alone mid-week, then in a row: stay 4
        rows.push([id, fill(id, nums.slice(0, 6))]);
    }
    return rows;
}

test('Fast picks the shortest average stays and Slow the longest', () => {
    const archive = archiveWithStays();
    const s = stay.stays(archive, 601);
    assert.equal(s.available, true, s.reason);
    assert.equal(s.avg[0], 1);
    assert.equal(s.avg[1], 51);
    const fast = stay.fastest(s);
    assert.equal(s.avg[fast[0] - 1], 1, 'lowest average first');
    assert.ok(fast.slice(0, 7).includes(1));
    const key = n => [s.avg[n - 1], -s.stays[n - 1], n];
    for (let i = 1; i < fast.length; i++) {
        const [a, b] = [key(fast[i - 1]), key(fast[i])];
        assert.ok(a[0] < b[0] || (a[0] === b[0] && (a[1] < b[1] || (a[1] === b[1] && a[2] < b[2]))), 'ties: more stays, then the lower number');
    }
    assert.equal(stay.slowest(s)[0], 2);
    assert.deepEqual(stay.fastest({ available: false }), []);
});

test('BetZero uses Fast and Slow through the stay statistics; without them it picks nothing', () => {
    const archive = archiveWithStays();
    const s = { available: true, sourceDrawId: 600, numberCounts: Array(49).fill(1), numberGaps: Array(49).fill(3), stays: stay.stays(archive, 601) };
    assert.deepEqual(adaptive.pick('betzero', 'FAST_STAY', s, 601), stay.fastest(s.stays).slice(0, 4));
    assert.equal(adaptive.pick('betzero', 'SLOW_STAY', s, 601)[0], 2);
    assert.equal(adaptive.pick('betzero', 'FAST_STAY', { ...s, stays: undefined }, 601), null);
    assert.equal(adaptive.picks(s, 601, { betzero: 'SLOW_STAY' }).betzero[0], 2);
    assert.deepEqual(adaptive.tag('FAST_STAY'), { rule: 'FAST_STAY', short: 'Fast', long: 'Shortest stay on 1', tone: 'fast' });
    assert.ok(!adaptive.RULES.betzeroSingle.includes('FAST_STAY'), 'only BetZero has them');
});

test('switching: Fast and Slow are replayed from the archive, and never chosen when they cannot pick', () => {
    assert.equal(adaptive.nextRule('betzero', 'LAST_DRAW', {}), 'COLDEST', 'no replay: the next rule that can pick');
    assert.equal(adaptive.nextRule('betzero', 'LAST_DRAW', { FAST_STAY: [0, 5] }), 'FAST_STAY', 'Fast could pick in the replay');
    assert.equal(adaptive.nextRule('betzero', 'SLOW_STAY', {}), 'COLDEST');
    assert.equal(adaptive.nextRule('betzero', 'COLDEST', { FAST_STAY: [5, 40], HOTTEST: [20, 40], LAST_DRAW: [10, 40], SLOW_STAY: [30, 40] }), 'FAST_STAY');
    // The replay works out Fast and Slow for each replayed draw from the archive.
    const archive = archiveWithStays();
    const draws = archive.slice(-150).map(([id, balls], i) => ({ id, dr: balls.join(','), timestamp: new Date(Date.UTC(2026, 11, 19, 23, 0, 30) + i * 50000).toISOString() }));
    const without = adaptive.replay(draws, 601, 'betzero');
    const withArchive = adaptive.replay(draws, 601, 'betzero', new Map(), archive);
    assert.equal(without.FAST_STAY[1], 0);
    assert.ok(withArchive.FAST_STAY[1] >= 30 && withArchive.SLOW_STAY[1] >= 30, JSON.stringify(withArchive));
    assert.deepEqual(withArchive.COLDEST, without.COLDEST, 'the other rules are unchanged');
});

test('Fast and Slow are followed every draw: picks saved, settled when the draw is in the archive', () => {
    const archive = archiveWithStays();
    let t = stay.track(null, 601, stay.stays(archive, 601), archive);
    assert.equal(t.picks.length, 1);
    assert.equal(t.picks[0][3], null, 'draw 601 has not happened yet');
    const fast = t.picks[0][1], slow = t.picks[0][2];
    assert.equal(fast.length, 4); assert.equal(slow.length, 4);
    const drawn = [fast[0], 40, 41, 42, 43, 44].filter((n, i, a) => a.indexOf(n) === i && !slow.includes(n) || n === fast[0]);
    while (drawn.length < 6) for (let n = 1; n <= 49 && drawn.length < 6; n++) if (!fast.includes(n) && !slow.includes(n) && !drawn.includes(n)) drawn.push(n);
    const next = stay.merge(archive, [{ id: 601, balls: drawn }]);
    t = stay.track(t, 602, stay.stays(next, 602), next);
    assert.equal(t.picks[0][3], 'LW', 'Fast lost (its number came out), Slow won');
    assert.deepEqual(stay.track(t, 602, { available: false }, next).picks.length, 2, 'a draw is saved once');
    const sum = stay.trackSummary(t);
    assert.deepEqual(sum.fast, { bets: 1, losses: 1, run: 1, longest: 1, winRun: 0, longestWin: 0 });
    assert.deepEqual(sum.slow, { bets: 1, losses: 0, run: 0, longest: 0, winRun: 1, longestWin: 1 });
    assert.equal(sum.since, 601);
    assert.equal(sum.recent[0].drawId, 602);
    // No pick while the statistics are not ready: saved as no pick, not as a loss.
    const off = stay.track(null, 5, { available: false }, [[5, [1, 2, 3, 4, 5, 6]]]);
    assert.deepEqual(off.picks[0], [5, null, null, '--']);
    assert.deepEqual(stay.trackSummary(off).fast, { bets: 0, losses: 0, run: 0, longest: 0, winRun: 0, longestWin: 0 });
    const runs = stay.trackSummary({ picks: ['WL', 'WW', 'WL', 'LW', 'LL', 'WW'].map((r, i) => [i + 1, [1, 2, 3, 4], [5, 6, 7, 8], r]) });
    assert.deepEqual(runs.fast, { bets: 6, losses: 2, run: 0, longest: 2, winRun: 1, longestWin: 3 });
    assert.deepEqual(runs.slow, { bets: 6, losses: 3, run: 0, longest: 1, winRun: 1, longestWin: 1 });
    assert.deepEqual(stay.cleanTracker({ picks: [[1, [1, 2], null, null], 'x', [2, null, null, 'XX']] }), { picks: [] });
});

test('Slow drops a number once it comes out two draws in a row, until it comes out on its own again', () => {
    const others = id => [40, 41, 42, 43, 44].map(n => ((n + id) % 30) + 10);
    const draw = (id, withSeven) => [id, withSeven ? [7, ...others(id)] : [1, ...others(id)]];
    // 7 alone at 2 (stay starts), then at 5 and 6 (two in a row: the stay ends).
    const archive = [1, 2, 3, 4, 5, 6, 7].map(id => draw(id, [2, 5, 6].includes(id)));
    assert.equal(stay.stays(archive, 8).ended[6], true, 'the stay has just ended');
    assert.equal(stay.stays([...archive, draw(8, false), draw(9, true)], 10).ended[6], false, 'out on its own again: a new stay');
    assert.equal(stay.stays([...archive, draw(9, true)], 10).ended[6], false, 'a gap forgets it');
    const s = { available: true, avg: Array(49).fill(null), stays: Array(49).fill(5), ended: Array(49).fill(false) };
    [[7, 150], [11, 130], [3, 100], [39, 99], [22, 95]].forEach(([n, a]) => { s.avg[n - 1] = a; });
    assert.deepEqual(stay.slowest(s).slice(0, 4), [7, 11, 3, 39]);
    s.ended[6] = true;
    assert.deepEqual(stay.slowest(s).slice(0, 4), [11, 3, 39, 22], 'the next slowest takes its place');
    assert.deepEqual(stay.fastest(s).slice(0, 1), [22], 'Fast is unchanged');
    assert.ok(stay.fastest(s).includes(7));
});

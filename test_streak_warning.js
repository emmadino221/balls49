'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const w = require('./streak-warning');
let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
// Made-up draws, one letter per market; every market here is a pick that loses with chance q.
const day = i => `${String(1 + Math.floor(i / 1728) % 28).padStart(2, '0')}-DEC-2026 ${String(Math.floor(i / 72) % 24).padStart(2, '0')}:0`;
const make = (n, q, lose = () => rnd() < q) => { const all = []; for (let i = 0; i < n; i++) all.push([1000 + i, day(i), (lose(i, all) ? 'L' : 'W').repeat(7), Array(7).fill((1 - q).toFixed(4)).join(',')]); return all; };
const withEnd = (rows, end) => rows.concat([...end].map((x, i) => [rows.at(-1)[0] + 1 + i, rows.at(-1)[1], x.repeat(7), rows[0][3]]));

test('chance of a long streak matches a plain count over every sequence', () => {
    const q = 0.4, long = 3, ahead = 6, table = w.reachTable(q, long, ahead);
    for (let run = 0; run < long; run++) {
        let sum = 0;
        for (let mask = 0; mask < 1 << ahead; mask++) {
            let p = 1, r = run, hit = false;
            for (let i = 0; i < ahead; i++) { const lost = mask >> i & 1; p *= lost ? q : 1 - q; r = lost ? r + 1 : 0; hit ||= r >= long; }
            if (hit) sum += p;
        }
        assert.ok(Math.abs(sum - table[run]) < 1e-12);
    }
});
test('the warning grows with the losses in a row and ends with a win', () => {
    const rows = make(4000, 0.42), at = end => w.warnings(withEnd(rows, end)).markets.betzero;
    assert.equal(at('W').long, 5);
    assert.deepEqual(['W', 'WL', 'WLL', 'WLLL', 'WLLLL', 'WLLLLL', 'WLLLLLLLW'].map(end => at(end).level), ['calm', 'calm', 'watch', 'warning', 'warning', 'long', 'calm']);
    assert.equal(at('WLLL').losses, 3);
    assert.ok(at('WLLL').chance > 2.5 * at('WLLL').usual);
    assert.equal(at('WLLLLL').chance, null);
    assert.ok(Math.abs(at('WLLLLL').nextLoss - 0.42) < 0.001, 'the next pick keeps its own chance');
});
test('skipped picks do not end a streak, missing draws do', () => {
    const rows = make(2000, 0.42), id = rows.at(-1)[0], row = (k, x) => [id + k, rows[0][1], x.repeat(7), rows[0][3]];
    assert.equal(w.warnings([...rows, row(1, 'W'), row(2, 'L'), row(3, 'S'), row(4, 'L')]).markets.hilo.losses, 2);
    assert.equal(w.warnings([...rows, row(1, 'W'), row(2, 'L'), row(9, 'L')]).markets.hilo.losses, 1);
});
test('too little history gives no warning at all', () => assert.deepEqual(w.warnings(make(300, 0.42)).markets, {}));
test('on random draws the signs earn nothing and warnings come true as often as stated', () => {
    const v = w.warnings(make(40000, 0.42)).markets.betzero, r = v.record;
    assert.ok(v.signs.every(sign => !sign.counted));
    assert.ok(r.warnedLong / r.warned > 0.2 && r.warnedLong / r.warned < 0.36);
    assert.ok(r.otherLong / r.other < 0.08);
});
test('a sign is counted only when it helped in both halves', () => {
    const points = (n, seen) => Array.from({ length: n }, (_, i) => ({ signs: { hour: true }, base: 0.1, hit: seen(i, n) ? 1 : 0 }));
    assert.ok(w.learn(points(1000, i => i % 5 === 0)).hour > 1.5, 'twice as many long streaks, all the time');
    assert.deepEqual(w.learn(points(1000, i => i % 10 === 0)), {}, 'as many as usual');
    assert.deepEqual(w.learn(points(1000, (i, n) => i < n / 2 && i % 4 === 0)), {}, 'only in the first half');
});
test('the background copy adds new draws and agrees with a full run', async () => {
    const all = make(3000, 0.42); let n = 2990, now = Date.UTC(2026, 11, 28, 12), reads = 0;
    const get = w.createStreakWarning({ read: ({ afterDrawId }) => { reads++; return { rows: all.slice(0, n).filter(row => row[0] > afterDrawId) }; } }, () => now);
    await Promise.all([get(), get(), get()]);
    assert.equal(reads, 1, 'visitors share one check');
    for (; n <= 3000; n += 5, now += 50000) {
        const { record, ...got } = (await get()).markets.betzero, { record: other, ...want } = w.warnings(all.slice(0, n), now).markets.betzero;
        assert.deepEqual(got, want);
    }
});

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, 'web/src/history-graphs.js')).href);

test('days and hours follow Nigeria time, newest day first, compared with luck', async () => {
    const { dayHours } = await load();
    const at = (iso, outcome, chance = .5) => ({ drawDate: iso, result: { hilo: outcome }, luck: { hilo: chance } });
    const days = dayHours([
        ...Array(6).fill(at('2026-12-22T23:30:00Z', 'WIN')),        // 00:30 on the 23rd in Nigeria
        at('2026-12-22T10:00:00Z', 'LOSS'), at('2026-12-22T10:05:00Z', 'SKIP'), at('2026-12-25T10:00:00Z', 'WIN'),
    ], 'hilo', 0, Date.parse('2026-12-23T12:00:00Z'));
    assert.deepEqual(days.map(d => d.day), ['2026-12-23', '2026-12-22']);
    assert.deepEqual([days[0].hours[0].n, days[0].hours[0].rate], [6, 1]);
    assert.ok(days[0].hours[0].level > .9 && days[0].hours[0].level <= 1);
    assert.deepEqual([days[1].hours[11].n, days[1].hours[11].level], [1, null]);   // too few to colour
});

test('runs: skips are passed over, a missing or unfinished draw ends a run', async () => {
    const { runsInOrder } = await load();
    const p = (drawId, r) => ({ drawId: String(drawId), result: { bet49: r } });
    const runs = runsInOrder([p(9, 'LOSS'), p(7, 'LOSS'), p(6, 'PENDING'), p(5, 'LOSS'), p(4, 'WIN'), p(3, 'LOSS'), p(2, 'SKIP'), p(1, 'LOSS')], 'bet49');
    assert.deepEqual(runs.map(r => [r.type, r.length, r.from, r.to]), [['LOSS', 2, 1, 3], ['WIN', 1, 4, 4], ['LOSS', 1, 5, 5], ['LOSS', 1, 7, 7], ['LOSS', 1, 9, 9]]);
});

test('streak lengths group into ten bars at most and keep every streak', async () => {
    const { lengthBars } = await load();
    assert.deepEqual(lengthBars([{ level: 1, count: 4 }, { level: 3, count: 2 }]).map(b => [b.label, b.count]), [['1', 4], ['2', 0], ['3', 2]]);
    const bars = lengthBars(Array.from({ length: 45 }, (_, i) => ({ level: i + 1, count: 1 })));
    assert.ok(bars.length <= 10); assert.equal(bars.reduce((a, b) => a + b.count, 0), 45);
});

test('record gaps: distance from luck with the chance band, sides without picks left out', async () => {
    const { luckGaps, playWaitGaps } = await load();
    const rows = luckGaps([{ name: 'A', play: { draws: 100, winRate: .6, luckRate: .5 }, wait: { draws: 0, winRate: null, luckRate: null } }, { name: 'B', play: { draws: 0 }, wait: { draws: 0 } }]);
    assert.equal(rows.length, 1); assert.equal(rows[0].bars.length, 1);
    assert.ok(Math.abs(rows[0].bars[0].gap - .1) < 1e-9 && Math.abs(rows[0].bars[0].chance - .098) < 1e-9);
    const f = playWaitGaps([{ name: 'F', play: { rounds: 50, wins: 30, winRate: .6 }, wait: { rounds: 50, wins: 20, winRate: .4 } }, { name: 'G', play: { rounds: 0 }, wait: { rounds: 9 } }]);
    assert.equal(f.length, 1); assert.ok(Math.abs(f[0].bars[0].gap - .2) < 1e-9 && Math.abs(f[0].bars[0].chance - .196) < 1e-9);
});

test('longer ranges keep today in Nigeria time, the last 7 days, or every saved draw', async () => {
    const { drawsInRange } = await load();
    const now = Date.parse('2027-01-01T10:00:00Z'), draw = iso => ({ time: Date.parse(iso) });
    const rows = [draw('2026-12-20T10:00:00Z'), draw('2026-12-26T10:00:00Z'), draw('2026-12-31T22:00:00Z'), draw('2026-12-31T23:00:00Z'), draw('2027-01-01T09:00:00Z'), { time: null }];
    assert.equal(drawsInRange(rows, 'today', now).length, 2);   // 23:00 UTC is midnight in Nigeria
    assert.equal(drawsInRange(rows, 'week', now).length, 4);
    assert.equal(drawsInRange(rows, 'all', now).length, 6);
});

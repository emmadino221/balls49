'use strict';
// AI Optimize: PLAY / WAIT per market from existing signals, and its record against luck.
const test = require('node:test'), assert = require('node:assert/strict');
const opt = require('./prediction-optimizer');
const { RANGE_CHANCE } = require('./luck-baseline');

const NOW = Date.UTC(2026, 11, 4, 11, 30);          // 12:30 Nigeria time
const MIN = 60000;
// A settled High/Low record; `ago` in minutes before NOW.
const hilo = (id, win, ago, extra = {}) => ({ drawId: String(id), timestamp: new Date(NOW - ago * MIN).toISOString(),
    predicted: { hilo: 'HIGH' }, result: { hilo: win ? 'WIN' : 'LOSS' }, ...extra });
const current = (summary = {}) => ({ drawId: '9999', predicted: { hilo: 'HIGH' }, summaryModel: summary });

test('no active pick is SKIP; every market gets a call', () => {
    const calls = opt.optimize({ drawId: '1', predicted: {} }, [], NOW);
    assert.deepEqual(Object.keys(calls), opt.MARKETS);
    assert.ok(Object.values(calls).every(c => c.call === 'SKIP'));
});

test('one point makes PLAY; no signal is WAIT; a signal against cancels one for', () => {
    assert.equal(opt.optimize(current(), [], NOW).hilo.call, 'WAIT');
    assert.deepEqual([opt.optimize(current({ hilo: 'ENTER' }), [], NOW).hilo.call, opt.optimize(current({ hilo: 'ENTER' }), [], NOW).hilo.score], ['PLAY', 1]);
    // ENTER but out of form: 10 wins of the last 50 → 0 points → WAIT.
    const poor = Array.from({ length: 50 }, (_, i) => hilo(i, i % 5 === 0, 120 + i * 30));
    assert.equal(opt.optimize(current({ hilo: 'ENTER' }), poor, NOW).hilo.call, 'WAIT');
    // In form: 40 wins of the last 50 (luck gives about 24), spread over earlier hours.
    const history = Array.from({ length: 50 }, (_, i) => hilo(i, i % 5 !== 0, 120 + i * 30));
    const c = opt.optimize(current({ hilo: 'ENTER' }), history, NOW).hilo;
    assert.equal(c.call, 'PLAY');
    assert.equal(c.score, 2);
    assert.match(c.reasons.join(' | '), /Summary model says ENTER \| In form: won 40 of its last 50; luck gives about 24/);
});

test('HOLD and poor form pull it down', () => {
    const history = Array.from({ length: 50 }, (_, i) => hilo(i, i % 5 === 0, 120 + i * 30));
    const c = opt.optimize(current({ hilo: 'HOLD' }), history, NOW).hilo;
    assert.deepEqual([c.call, c.score], ['WAIT', -2]);
});

test('a strong hour counts only with enough draws at that hour', () => {
    // Two draws a day at 12:10 and 12:40 Nigeria time for 20 days: 40 draws, 32 wins.
    const at = (day, minute) => NOW - day * 86400000 - (30 - minute) * MIN;
    const noon = Array.from({ length: 40 }, (_, i) => ({ ...hilo(i, i % 5 !== 0, 0), timestamp: new Date(at(1 + (i >> 1), i % 2 ? 40 : 10)).toISOString() }));
    assert.ok(noon.every(r => opt.nigeriaHour(Date.parse(r.timestamp)) === 12));
    const c = opt.optimize(current(), noon, NOW).hilo;
    assert.ok(c.reasons.some(r => /^Strong hour: 12:00 hour won 80% over 30 days; luck gives 48%/.test(r)), c.reasons.join(' | '));
    // Fewer than 30 draws at that hour: no hour signal.
    assert.ok(!opt.optimize(current(), noon.slice(0, 29), NOW).hilo.reasons.some(r => /hour/.test(r)));
});

test('a losing run at its usual length adds one', () => {
    // Pattern: L L W repeated (losing runs of 2), newest two are losses.
    const history = Array.from({ length: 30 }, (_, i) => hilo(i, i % 3 === 2, 60 + i * 30));
    const c = opt.optimize(current(), history, NOW).hilo;
    assert.ok(c.reasons.some(r => /Lost 2 in a row; its losing runs average 2\.0/.test(r)), c.reasons.join(' | '));
});

test('the current draw is never part of its own history', () => {
    const own = { ...current(), timestamp: new Date(NOW).toISOString(), result: { hilo: 'WIN' } };
    assert.deepEqual(opt.optimize(current(), [own], NOW), opt.optimize(current(), [], NOW));
});

test('clean keeps only well-formed calls', () => {
    assert.equal(opt.clean(null), null);
    assert.deepEqual(opt.clean({ hilo: { call: 'PLAY', score: 2, reasons: ['a', 5] }, rainbow: { call: 'MAYBE' }, junk: { call: 'PLAY' } }),
        { hilo: { call: 'PLAY', score: 2, reasons: ['a', '5'] } });
    assert.equal(opt.clean({ hilo: { call: 'WAIT', score: 99 } }).hilo.score, 0);
});

test('scoreboard: PLAY and WAIT draws against luck, last 30 days only', () => {
    const rec = (id, call, win, ago) => ({ ...hilo(id, win, ago), optimizer: { hilo: { call, score: 0, reasons: [] } } });
    const history = [
        ...Array.from({ length: 40 }, (_, i) => rec(i, 'PLAY', i % 4 !== 0, 10 + i)),    // 30 of 40
        ...Array.from({ length: 10 }, (_, i) => rec(100 + i, 'WAIT', i % 2 === 0, 10 + i)),
        rec(200, 'PLAY', false, 31 * 24 * 60),                                            // too old
        { ...hilo(300, true, 10) }                                                        // no call saved
    ];
    const b = opt.scoreboard(history, NOW).markets.hilo;
    assert.deepEqual([b.play.draws, b.play.wins, b.wait.draws, b.wait.wins], [40, 30, 10, 5]);
    assert.ok(Math.abs(b.play.luckRate - RANGE_CHANCE.HIGH) < 1e-12);
    assert.equal(b.verdict, 'PLAY draws beat luck');
    assert.equal(opt.scoreboard([], NOW).markets.hilo.verdict, 'Not enough PLAY draws yet');
});

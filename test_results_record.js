'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { tipRecord } = require('./results-record');
const { RANGE_CHANCE } = require('./luck-baseline');

const now = Date.parse('2026-12-13T12:00:00Z');
// One High / Low draw: the pick, the saved auto tip call and the result, `minutesAgo` before now.
const draw = (id, minutesAgo, call, outcome) => ({
    drawId: id, timestamp: new Date(now - minutesAgo * 60000).toISOString(),
    predicted: { hilo: 'HIGH' }, tip: { hilo: { call, score: call === 'PLAY' ? 2 : 0, why: [] } }, result: { hilo: outcome }
});

test('49ja record counts PLAY and WAIT draws against luck, losses included', () => {
    const history = [];
    // 40 PLAY draws won 30, 20 WAIT draws won 8.
    for (let i = 0; i < 40; i++) history.push(draw(1000 + i, 10 + i, 'PLAY', i < 30 ? 'WIN' : 'LOSS'));
    for (let i = 0; i < 20; i++) history.push(draw(2000 + i, 100 + i, 'WAIT', i < 8 ? 'WIN' : 'LOSS'));
    history.push(draw(1000, 5, 'PLAY', 'WIN'));                       // the same draw twice counts once
    history.push(draw(3000, 8 * 24 * 60, 'PLAY', 'WIN'));             // outside the 7-day window
    history.push({ ...draw(3001, 30, 'PLAY', 'WIN'), tip: null });     // no saved call: not counted
    history.push({ ...draw(3002, 31, 'PLAY', 'SKIP') });               // no pick: not counted
    const week = tipRecord(history, now, 7);
    const hilo = week.markets.find(m => m.market === 'hilo');
    assert.equal(week.days, 7);
    assert.equal(week.draws, 60);
    assert.deepEqual([hilo.play.draws, hilo.play.wins, hilo.play.winRate], [40, 30, 0.75]);
    assert.deepEqual([hilo.wait.draws, hilo.wait.wins, hilo.wait.winRate], [20, 8, 0.4]);
    // Oldest first, the 10 PLAY losses came before the 30 wins; the 12 WAIT losses before the 8 wins.
    assert.deepEqual([hilo.play.worstLosingRun, hilo.play.losingRunNow], [10, 0]);
    assert.deepEqual([hilo.wait.worstLosingRun, hilo.wait.losingRunNow], [12, 0]);
    assert.equal(hilo.play.luckRate, Number(RANGE_CHANCE.HIGH.toFixed(3)));
    assert.equal(hilo.verdict.key, 'above', '30 of 40 at about 48% luck is well above luck');
    assert.equal(week.markets.find(m => m.market === 'betzero').verdict.key, 'few');
    assert.equal(tipRecord(history, now, 30).draws, 61, 'the 8-day-old draw is in the 30-day window');
});

test('49ja record says when PLAY draws are no better than luck', () => {
    const history = [];
    for (let i = 0; i < 100; i++) history.push(draw(i, i + 1, 'PLAY', i % 2 ? 'WIN' : 'LOSS'));
    const hilo = tipRecord(history, now, 30).markets.find(m => m.market === 'hilo');
    assert.equal(hilo.verdict.key, 'same');
    assert.equal(hilo.wait.draws, 0);
    assert.equal(tipRecord([], now, 30).from, null);
});

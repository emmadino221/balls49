'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const kinds = list => list.map(item => item.kind);

test('the pictures follow the plan: watch, bet, pause, then come back with the next stake', async () => {
    const { planRows, planScenes } = await import('./web/src/plan-pictures.js');
    const plan = { waitLosses: 2, pauseLosses: 3 }, stakes = planRows('hilo', 50, 4).map(r => r.total), s = planScenes(plan, stakes);
    assert.deepEqual(stakes, [50, 100, 200, 400]);
    assert.deepEqual(kinds(s.enter), ['win', 'loss', 'loss', 'bet']); assert.equal(s.enter.at(-1).amount, 50);
    assert.deepEqual(s.pause.map(d => d.amount), [50, 100, 200, undefined]); assert.equal(s.pause.at(-1).kind, 'pause');
    assert.deepEqual(kinds(s.resume), ['loss', 'win', 'loss', 'loss', 'bet']); assert.equal(s.resume.at(-1).amount, 400);
    assert.deepEqual(kinds(planScenes({ waitLosses: 0, pauseLosses: 1 }, [50, 127]).enter), ['win', 'bet']);
});

test('the stakes in the pictures match the reserve that automation plans', async () => {
    const { planRows } = await import('./web/src/plan-pictures.js');
    const { reserve } = require('./automation-strategy');
    if (typeof reserve === 'function') for (const game of ['betzero', 'bet49', 'rainbow', 'hilo', 'totalColor', 'totalColor1'])
        assert.equal(planRows(game, 50, 4).at(-1).reserve, reserve(game, 50, 4), game);
    assert.equal(planRows('totalColor', 50, 1)[0].total, 150);
    assert.deepEqual(planRows('betzeroSingle', 50, 3), []);
});

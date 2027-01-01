'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { createSafestPlans } = require('./safest-plans');

test('each stake is ranked once per draw, one at a time, and only for the offered stakes', async () => {
    let revision = 'a', running = 0, most = 0;
    const asked = [];
    const plans = createSafestPlans({ records: () => ['log'], older: () => ['old'], revision: () => revision, rank: async (input, records, older) => {
        asked.push(input.base); most = Math.max(most, ++running);
        assert.deepEqual([records, older, input.games], [['log'], ['old'], []]);
        await new Promise(setImmediate); running--;
        return { plans: [input.base], left: 0 };
    } });
    const [a, b, c] = await Promise.all([plans.read('100'), plans.read('100'), plans.read('500')]);
    assert.deepEqual([a.base, b.base, c.base], [100, 100, 500]);
    assert.equal((await plans.read('123456')).base, 100);
    assert.equal((await plans.read(null)).base, 100);
    assert.deepEqual([asked, most], [[100, 500], 1]);
    revision = 'b'; await plans.read('100');
    assert.deepEqual(asked, [100, 500, 100]);
});

test('a failed answer is not kept and does not stop the next one', async () => {
    let fail = true;
    const plans = createSafestPlans({ records: () => [], older: () => [], revision: () => 'a', rank: async () => { if (fail) throw new Error('not yet'); return { plans: [], left: 0 }; } });
    await assert.rejects(plans.read(100), /not yet/);
    fail = false;
    assert.equal((await plans.read(100)).base, 100);
});

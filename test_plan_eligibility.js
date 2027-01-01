'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const strategy = require('./automation-strategy');
const { historySuggestions } = require('./site-content');

function draws(seed, count = 1000) {
    let s = seed >>> 0;
    const next = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    return Array.from({ length: count }, (_, i) => ({ drawId: String(i + 1), result: { betzero: next() < .58 ? 'WIN' : 'LOSS' } }));
}
const ask = (records, window) => strategy.preview({ games: ['betzero'], window, capitalMode: false, base: 50 }, records);
const status = (records, window) => historySuggestions(records, window).markets.find(m => m.key === 'betzero').gameplay.status;
const WINDOWS = [50, 100, 200, 500, 1000];

test('a refused plan says why, and names exactly the draw windows that do work', () => {
    let weaker = 0;
    for (let seed = 1; seed <= 40; seed++) {
        const records = draws(seed);
        if (status(records, 1000) !== 'weaker') continue;
        weaker++;
        assert.throws(() => ask(records, 1000), error => {
            assert.match(error.message, /won less often than playing every pick \([\d.]+% against [\d.]+%\)/);
            const named = /from the last ([\d, or]+) draws\. Choose/.exec(error.message)?.[1].match(/\d+/g)?.map(Number) || [];
            assert.deepEqual(named, WINDOWS.filter(w => w !== 1000 && status(records, w) === 'candidate'));
            if (!named.length) assert.match(error.message, /No draw window has an eligible plan/);
            return true;
        });
    }
    assert.ok(weaker > 3);
});

test('too few draws is a different reason from a plan that did worse', () => {
    assert.throws(() => ask(draws(1, 20), 50), /do not have enough played examples/);
});

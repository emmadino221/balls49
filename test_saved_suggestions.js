'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { createTimeHistory } = require('./time-history');
const { historySuggestions, savedRecords } = require('./site-content');

test('the last 7 days come from the saved results, without older draws', () => {
    const now = Date.parse('2027-01-01T12:00:00Z'), history = createTimeHistory(new DatabaseSync(':memory:'), () => now);
    const save = (drawId, drawDate, betzero) => history.remember({ drawId, drawDate, result: {} }, { betzero, bet49: 'LOSS', hilo: 'SKIP' });
    save(1, '20-DEC-2026 10:0', 'LOSS');
    save(2, '30-DEC-2026 10:0', 'WIN'); save(3, '30-DEC-2026 10:0', 'LOSS'); save(4, '01-JAN-2027 12:0', 'LOSS');
    const records = savedRecords(history.read({ days: 7 }), 7, now), report = historySuggestions(records, Infinity);
    assert.deepEqual([report.draws, report.fromDraw, report.toDraw], [3, '2', '4']);
    const market = key => report.markets.find(m => m.key === key);
    assert.deepEqual([market('betzero').wins, market('betzero').losses, market('betzero').worstLosses], [1, 2, 2]);
    assert.equal(market('bet49').worstLosses, 3);
    assert.equal(market('hilo').skipped, 3);
});

test('long ranges review far more than 1,000 draws', () => {
    const records = Array.from({ length: 12000 }, (_, i) => ({ drawId: String(i + 1), result: { betzero: i % 3 ? 'WIN' : 'LOSS' } }));
    const report = historySuggestions(records, Infinity);
    assert.equal(report.draws, 12000);
    assert.equal(report.markets[0].samples, 12000);
});

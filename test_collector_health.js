'use strict';
// The collector's reason log: one line per problem, a reminder every 10 minutes, a recovery line.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createCollectorHealth } = require('./collector-health');

function setup() {
    const clock = { t: 0 }, lines = [], add = x => lines.push(x);
    return { clock, lines, health: createCollectorHealth({ now: () => clock.t, log: { warn: add, log: add } }) };
}
const SECOND = 1000, MINUTE = 60000;

test('normal waiting between draws logs nothing', () => {
    const { clock, lines, health } = setup();
    for (let i = 0; i < 60; i++) { clock.t += 10 * SECOND; health.answered(100 + Math.floor(i / 5), i % 5 === 0 ? 1 : 0); }
    assert.deepEqual(lines, []);
});

test('a problem is logged once, repeated every 10 minutes, and closed when draws return', () => {
    const { clock, lines, health } = setup();
    for (let i = 0; i < 6 * 25; i++) { clock.t += 10 * SECOND; health.problem('HTTP 503:  <html>\n Maintenance'); }
    assert.equal(lines.length, 3);
    assert.match(lines[0], /HTTP 503: <html> Maintenance$/);
    health.problem('the answer had no draws');
    assert.equal(lines.length, 4, 'a different reason is logged at once');
    health.answered(500, 10);
    assert.match(lines[4], /back after 25 min.*the answer had no draws/);
    clock.t += MINUTE; health.answered(500, 0);
    assert.equal(lines.length, 5);
});

test('old draws sent again and again are a problem too', () => {
    const { clock, lines, health } = setup();
    for (let i = 0; i < 18; i++) { clock.t += 10 * SECOND; health.answered(5975267, 0); }
    assert.equal(lines.length, 1);
    assert.match(lines[0], /last one 3 min ago.*old draws \(newest 5975267\)/);
});

test('a long reason is shortened', () => {
    const { lines, health } = setup();
    health.problem('x'.repeat(5000));
    assert.ok(lines[0].length < 260);
});

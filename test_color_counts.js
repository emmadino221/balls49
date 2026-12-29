'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const { pathToFileURL } = require('url');
const counts = require('./color-counts');
const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8').replace(/\r\n/g, '\n');
const web = () => import(pathToFileURL(path.join(__dirname, 'web/src/color-lead.js')).href);
const draw = (drawId, balls) => ({ drawId: String(drawId), result: { balls } });
const RED5 = [1, 4, 7, 10, 13, 2], EVEN = [1, 4, 2, 5, 3, 6], YELLOW = [49, 1, 4, 7, 2, 5], RED6 = [1, 4, 7, 10, 13, 16];

test('each draw is counted once per colour, by how many of its balls have it; 49 is no colour', () => {
    const t = counts.tally(counts.finished([draw(1, RED5), draw(2, EVEN), draw(3, YELLOW), draw(4, RED6)]));
    assert.equal(t.draws, 4);
    assert.deepEqual(t.red, [0, 0, 1, 1, 0, 1, 1]);
    assert.deepEqual(t.blue, [1, 1, 2, 0, 0, 0, 0]);
    assert.deepEqual(t.green, [3, 0, 1, 0, 0, 0, 0]);
});
test('pending, broken and repeated draws are left out', () => {
    const rows = counts.finished([draw(5, EVEN), draw(5, RED6), { drawId: 6 }, draw(7, [1, 2, 3]), draw(8, [1, 1, 2, 3, 4, 5]), draw('x', EVEN), null, draw(9, ['1', '4', '2', '5', '3', '6'])]);
    assert.deepEqual(rows.map(r => r[0]), [9, 5]);
});
test('today starts over at midnight while the last 100 draws carry on', () => {
    const day = Array.from({ length: 150 }, (_, i) => draw(150 - i, EVEN));
    let kept = JSON.parse(JSON.stringify(counts.keep(day, [])));
    assert.deepEqual([kept.length, kept[0][0], kept[99][0]], [100, 150, 51]);
    let now = counts.read([], kept);
    assert.deepEqual([now.today.draws, now.last100.draws], [0, 100]);
    now = counts.read([draw(152, RED6), draw(151, RED6)], kept);
    assert.deepEqual([now.today.draws, now.today.red[6], now.last100.draws, now.last100.red[6], now.last100.red[2]], [2, 2, 100, 2, 98]);
    kept = counts.keep([draw(151, RED6)], kept);
    assert.deepEqual([kept.length, kept[0][0]], [100, 151]);
    const full = counts.read(day, []);
    assert.deepEqual([full.today.draws, full.latest.drawId], [150, '150']);
    assert.equal(counts.read([], []).latest, null);
});
test('bot: the reset keeps the draws before it clears them, and the page can ask for the counts', () => {
    const reset = source.slice(source.indexOf('function applyDailyHistoryReset('), source.indexOf('function checkDailyHistoryReset('));
    assert.ok(reset.indexOf("'color_draws_kept'") > 0 && reset.indexOf("'color_draws_kept'") < reset.indexOf('predictionLog = [];'));
    assert.match(source, /'GET \/public-color-counts'/);
});
test('page: leaders, ties, and the row for 6 only once it happens', async () => {
    const { countRows, twoOrMore, leadText } = await web();
    const period = { draws: 10, red: [0, 3, 4, 2, 1, 0, 0], blue: [0, 4, 4, 1, 0, 1, 0], green: [1, 5, 4, 0, 0, 0, 0] };
    assert.deepEqual(countRows(period).map(r => [r.times, r.lead]), [[2, ['red', 'blue', 'green']], [3, ['red']], [4, ['red']], [5, ['blue']]]);
    const top = twoOrMore(period);
    assert.deepEqual([top.values, top.lead], [{ red: 7, blue: 6, green: 4 }, ['red']]);
    assert.equal(leadText(top, 10), 'Red is leading: 2 times or more in 7 of 10 draws.');
    assert.equal(leadText({ values: { red: 5, blue: 5, green: 1 }, lead: ['red', 'blue'] }, 10), 'Red and blue are level: 2 times or more in 5 of 10 draws.');
    assert.equal(leadText({ values: {}, lead: [] }, 1), 'No color is leading yet.');
    const { risen } = await web(), next = { ...period, draws: 11, red: [0, 3, 4, 3, 1, 0, 0], blue: [0, 5, 4, 1, 0, 1, 0], green: [1, 5, 5, 0, 0, 0, 0] };
    assert.deepEqual(risen(period, next), { 'red-3': 2, 'green-2': 4 });
    assert.deepEqual([risen(null, next), risen(next, period)], [{}, {}], 'nothing on the first answer, or when the day starts over');
    assert.equal(countRows({ ...period, red: [0, 3, 4, 2, 0, 0, 1] }).at(-1).times, 6);
});

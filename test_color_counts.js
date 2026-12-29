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
test('page: a draw adds to every level it reaches; leaders and ties', async () => {
    const { countRows, hitsOf, leadText, popText } = await web();
    const of = (...draws) => counts.tally(counts.finished(draws));
    const green3 = [3, 6, 9, 1, 4, 2], before = of(draw(1, EVEN)), now = of(draw(1, EVEN), draw(2, green3));
    const at = (p, c) => countRows(p).map(r => r.values[c]);
    assert.deepEqual([at(before, 'green'), at(now, 'green')], [[1, 0, 0, 0, 0], [2, 1, 0, 0, 0]], '3 greens: 2+ and 3+ go up, 4+ does not');
    assert.deepEqual([...hitsOf(green3)], ['red-2', 'green-2', 'green-3']);
    assert.equal(hitsOf([49, 1, 2, 3, 4, 5]).size, 2, 'the yellow 49 is not counted');
    assert.equal(popText(before, now, 'green', 3), '0 → 1');
    assert.equal(popText(now, now, 'green', 3), '+1', 'an old draw left the last 100, or the day started over');
    assert.deepEqual(at(of(draw(1, RED6)), 'red'), [1, 1, 1, 1, 1]);
    assert.deepEqual(countRows(now).map(r => r.lead), [['red', 'green'], ['green'], [], [], []]);
    assert.equal(leadText(countRows(now)[0], 2), 'Red and green are level: 2 or more balls in 2 of 2 draws.');
    assert.equal(leadText(countRows(of(draw(1, RED5)))[0], 1), 'Red is leading: 2 or more balls in 1 of 1 draws.');
    assert.equal(leadText({ values: {}, lead: [] }, 1), 'No color is leading yet.');
});

test('two red, two blue and two green add 1 to all three at 2+, and every share moves with the draw', async () => {
    const { countRows, hitsOf, share } = await web();
    const balls = [1, 4, 2, 5, 3, 6], day = Array.from({ length: 1579 }, (_, i) => [i + 1, i % 3 ? balls : [1, 4, 7, 10, 13, 16]]);
    const before = counts.tally(day), now = counts.tally([[9999, balls], ...day]);
    assert.deepEqual([...hitsOf(balls)], ['red-2', 'blue-2', 'green-2']);
    for (const c of ['red', 'blue', 'green']) assert.equal(countRows(now)[0].values[c], countRows(before)[0].values[c] + 1);
    assert.notEqual(share(countRows(now)[0].values.blue, now.draws), share(countRows(before)[0].values.blue, before.draws));
    assert.deepEqual([share(1026, 1579), share(64, 100), share(0, 0)], ['64.98%', '64%', '--']);
});

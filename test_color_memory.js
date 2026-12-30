'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), { DatabaseSync } = require('node:sqlite');
const { createColorMemory, createLearner, learn, score, LUCK } = require('./color-memory');
const row = (id, red, blue, green, day = 'A') => ({ id, day, red, blue, green });
const record = (drawId, balls, drawDate = '29-DEC-2026 14:00') => ({ drawId: String(drawId), drawDate, result: { balls } });

test('luck is exact for one colour and for two', () => {
    assert.ok(Math.abs(LUCK.one - 0.6492413802) < 1e-9);
    assert.ok(Math.abs(LUCK.pair.reduce((a, b) => a + b) - 1) < 1e-12 && LUCK.pair.every(p => p > 0));
    let n = 0, both = 0, seed = 7;   // the same by drawing 200,000 random draws
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (; n < 200000; n++) { const s = new Set(); while (s.size < 6) s.add(1 + Math.floor(rnd() * 49)); const c = k => [...s].filter(b => b < 49 && b % 3 === k).length; if (c(1) >= 2 && c(2) >= 2) both++; }
    assert.ok(Math.abs(both / n - LUCK.pair[3]) < 0.005);
});
test('counts what the next draw did, by how many balls the colour had', () => {
    const m = learn([row(1, 3, 2, 1), row(2, 2, 0, 4), row(3, 1, 1, 3), row(5, 5, 1, 0)]);
    assert.equal(m.learned, 2, 'draw 4 is missing, so 3 and 5 are not compared');
    assert.deepEqual(m.after.red, [[0, 0], [0, 1], [1, 1], [0, 0]]);
    assert.deepEqual(m.after.blue, [[0, 1], [0, 1], [0, 0], [0, 0]]);
    assert.deepEqual(m.after.green, [[1, 1], [0, 0], [0, 0], [1, 1]]);
    assert.deepEqual(m.together[0], [0, 1, 0, 0], 'red and blue together, then only red');
    assert.deepEqual(m.together[1], [0, 0, 1, 0], 'red and green together, then only green');
    assert.deepEqual(m.now, { drawId: '5', balls: { red: 5, blue: 1, green: 0 }, together: [false, false, false], level: [false, false, false] });
});
test('level means the same 2+ total today, and starts over with the day', () => {
    const m = learn([row(1, 2, 2, 0), row(2, 2, 1, 1), row(3, 1, 2, 0), row(4, 0, 0, 3, 'B'), row(5, 0, 2, 0, 'B')]);
    assert.deepEqual(m.level[0], [1, 1, 0, 0], 'level after draws 1 and 3');
    assert.deepEqual(m.now.level, [false, false, true]);
    assert.ok(learn([row(1, 0, 0, 0)]).now.level.every(x => !x), 'nobody is level at zero');
    assert.deepEqual([learn([]).learned, learn([]).now], [0, null]);
});
test('draws are kept through a restart, once each, and a new draw is learned', () => {
    const db = new DatabaseSync(':memory:');
    let memory = createColorMemory(db);
    memory.remember([record(11, [1, 4, 7, 2, 5, 3]), record(10, [49, 1, 4, 2, 5, 3]), { drawId: 12 }, record(13, [1, 2])]);
    assert.equal(memory.read().learned, 1);
    memory = createColorMemory(db);
    memory.remember([record(11, [1, 4, 7, 2, 5, 3]), record(12, [3, 6, 9, 12, 1, 2], '30-DEC-2026 0:00')]);
    const m = memory.read();
    assert.deepEqual([m.learned, m.now.drawId, m.now.balls], [2, '12', { red: 1, blue: 1, green: 4 }]);
});
test('page: the right record for the last draw, pairs that apply now, and an honest summary', async () => {
    const { groupOf, nowCards, pairCards, summary, verdict } = await import(require('url').pathToFileURL(require('path').join(__dirname, 'web/src/color-next.js')).href);
    assert.deepEqual([0, 1, 2, 3, 4, 6].map(groupOf), [0, 0, 1, 2, 3, 3]);
    assert.deepEqual([verdict([65, 100], .65), verdict([650, 1000], .65), verdict([750, 1000], .65), verdict([550, 1000], .65)], ['learning', 'luck', 'above', 'below']);
    const next = learn([row(1, 3, 2, 1), row(2, 3, 0, 2), row(3, 3, 2, 1)]);
    assert.deepEqual(nowCards(next).map(c => [c.balls, c.came, c.times]), [[3, 2, 2], [2, 0, 1], [1, 1, 1]]);
    assert.deepEqual(pairCards(next).map(p => [p.title, p.times]), [['Red and blue both got +1', 1]]);
    assert.deepEqual(pairCards(next)[0].parts.map(p => [p.label, p.count]), [['Both', 0], ['Only red', 1], ['Only blue', 0], ['Neither', 0]]);
    assert.equal(pairCards(next, false).length, 6);
    assert.match(summary(next), /^Still learning/);
    assert.match(summary({ ...next, after: { ...next.after, red: [[650, 1000], [0, 0], [0, 0], [0, 0]] } }), /what luck gives/);
    assert.match(summary({ ...next, after: { ...next.after, red: [[0, 0], [800, 1000], [0, 0], [0, 0]] } }), /^Different from luck so far: red after 2 \(above luck\)/);
});
test('practice picks are saved before the draw, settled after it, and looking back is counted apart', () => {
    const db = new DatabaseSync(':memory:'), RED = [1, 4, 7, 2, 3, 49], NONE = [2, 5, 8, 3, 6, 49];   // red 3 | blue 3, green 2
    let memory = createColorMemory(db);
    memory.remember(Array.from({ length: 299 }, (_, i) => record(i + 1, RED)));
    assert.equal(memory.practice().next, null, 'not before 300 draws are learned');
    memory.remember(Array.from({ length: 21 }, (_, i) => record(300 + i, RED)));
    let p = memory.practice();
    assert.deepEqual([p.next.drawId, p.next.color, p.record.real.played, p.record.back.played, p.record.back.won], [321, 'red', 0, 19, 19]);
    assert.ok(!('next' in p.record), 'the public record does not carry the pick');
    memory.remember([record(321, RED)]);
    memory = createColorMemory(db);   // a restart keeps the open pick
    assert.equal(memory.practice().next.drawId, 322);
    memory.remember([record(322, NONE)]);
    p = memory.practice();
    assert.deepEqual([p.record.real, p.record.recent.map(x => x.outcome)], [{ played: 2, won: 1, losingNow: 1, longestLosing: 1 }, ['W', 'L']]);
    memory.remember([record(322, NONE), record(321, RED)]);
    assert.equal(memory.practice().record.real.played, 2, 'the same draws again change nothing');
    memory.remember([record(325, RED)]);
    assert.equal(memory.practice().record.real.played, 2, 'a pick whose draw never came is not counted');
});
test('the practice pick follows what it learned, and never looks at the draw it is for', () => {
    const l = createLearner();
    for (let i = 1; i <= 400; i++) l.add(row(i, i % 2 ? 3 : 0, i % 2 ? 0 : 3, 1));   // red and blue take turns
    assert.deepEqual([l.pick().drawId, l.pick().color], [401, 'red']);
    l.add(row(401, 3, 0, 1));
    assert.equal(l.pick().color, 'blue');
    assert.deepEqual(score(['L', 'L', 'W', 'L'].map(outcome => ({ outcome }))), { played: 4, won: 1, losingNow: 1, longestLosing: 2 });
});
test('bot: only the plan route gives the pick, and the live prediction never reads it', () => {
    const source = require('fs').readFileSync(require('path').join(__dirname, 'bot.js'), 'utf8').replace(/\r\n/g, '\n');
    assert.equal(source.split('colorMemory.practice(').length, 8, 'five public records and the two picks of the plan route');
    assert.match(source, /practice: colorMemory\.practice\('totalColor'\)\.record, live: learningIsLive\('totalColor'\) \}/);
    assert.match(source, /practice: colorMemory\.practice\('betzero'\)\.record, live: learningIsLive\('betzero'\), repeat: colorMemory\.practice\('betzeroRepeat'\)\.record, repeatLive: learningIsLive\('betzero', learnedPicks\.HIGHEST\) \}/);
    assert.match(source, /'GET \/public-betzero-learning'/);
    assert.match(source, /'GET \/public-total-color'/);
    assert.match(source, /'GET \/public-learning'/);
    assert.match(source, /practice: colorMemory\.practice\(market\)\.record, live: learningIsLive\(market\) \}/);
    assert.match(source, /permitted\.includes\(single \? 'bet49' : requested\)/, 'BetZero Single comes with Bet49');
    assert.match(source, /practice: colorMemory\.practice\(\)\.record, live: learningIsLive\('rainbow'\) \}/);
    const route = source.slice(source.indexOf("parsedUrl.pathname === '/account/analysis'"), source.indexOf("parsedUrl.pathname === '/public-optimizer'"));
    assert.ok(route.indexOf('status: 403') < 0 && route.indexOf('sendJson(res, 403, { error: \'This market') < route.indexOf('practicePick'));
});

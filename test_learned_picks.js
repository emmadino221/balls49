'use strict';
// Learning as a logic: the bot's own picks, tracked and playable like the others, and the same on the website.
const { test } = require('node:test'), assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const learned = require('./learned-picks'), rules = require('./adaptive-rules'), tracker = require('./logic-tracker'), play = require('./logic-play');
const stay = require('./stay-statistics'), { fromDraws } = require('./own-draw-statistics'), { createColorMemory } = require('./color-memory'), { totalColorWins } = require('./total-color');

const MIDNIGHT = Date.UTC(2026, 11, 22, 23);
function makeDraws(count, first = 1000, seed = 7) {
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    return Array.from({ length: count }, (_, i) => {
        const balls = new Set(); while (balls.size < 6) balls.add(1 + Math.floor(random() * 49));
        return { id: first + i, dr: [...balls].join(','), timestamp: new Date(MIDNIGHT + 1000 + i * 50000).toISOString() };
    });
}
const ballsOf = d => d.dr.split(',').map(Number);
const all = makeDraws(700);
// One bot step, as in bot.js: archive, memory, statistics, tracker.
function bot() {
    const memory = createColorMemory(new DatabaseSync(':memory:')); let state = null;
    return { memory, step(id) {
        const seen = all.filter(d => d.id < id), archive = stay.merge([], seen);
        memory.remember(learned.newRecords(archive, seen, memory.lastId()));
        const s = { ...fromDraws(seen, id), stays: stay.stays(archive, id), learned: learned.picksFor(memory, id) };
        state = tracker.track(state, id, s, archive, seen);
        return { state, s, board: tracker.summary(state, id) };
    } };
}

test('picks turn into the saved text and back, the result left out included', () => {
    for (const [market, text] of [['betzero', '3,14,22,41'], ['rainbow', 'blue'], ['totalColor', 'red'], ['totalColor', 'green'], ['totalColor', 'black'], ['bet49', '49'], ['betzeroSingle', '7'], ['totalColor1', 'green'], ['hilo', 'LOW']])
        assert.equal(learned.fromPick(market, learned.toPick(market, text)), text);
    assert.deepEqual(learned.toPick('totalColor', 'black'), ['red', 'blue', 'green']);
    for (const [market, bad] of [['betzero', [1, 2, 3]], ['betzero', [1, 1, 2, 3]], ['betzero', [0, 1, 2, 3]], ['rainbow', 'black'], ['rainbow', null], ['totalColor', ['red']], ['totalColor', ['red', 'red']], ['totalColor', null], ['bet49', [1, 2]], ['bet49', 7], ['betzeroSingle', [50]], ['totalColor1', 'black'], ['hilo', 'MID'], ['hilo', null]])
        assert.equal(learned.fromPick(market, bad), null, `${market} ${bad}`);
    assert.equal(learned.dayOf('2026-12-28T23:30:00Z'), '29-DEC-2026', 'the Nigeria day');
    assert.equal(learned.dayOf(undefined), null);
});

test('the bot learns only from draws before the one it picks for, and the tracker follows and judges the picks', () => {
    const b = bot(); let last;
    for (let id = 1600; id <= 1640; id++) {
        last = b.step(id);
        assert.equal(last.s.learned.drawId, id);
        assert.equal(b.memory.lastId(), id - 1);
        for (const { market, rule, game } of learned.LOGICS) assert.deepEqual(tracker.pickOf(last.state, id, market, rule), last.s.learned[game], `${game} #${id}`);
        const before = ballsOf(all.find(d => d.id === id - 1));
        assert.ok(last.s.learned.betzeroRepeat.length === 4 && last.s.learned.betzeroRepeat.every(n => before.includes(n)), 'Highest picks from the last draw');
    }
    for (const { market: m, rule, game } of learned.LOGICS) {
        const l = last.board.markets[m].find(x => x.rule === rule);
        assert.equal(l.short, rule === 'LEARNED' ? 'Learning' : 'Highest'); assert.equal(l.bets, 40);
        let losses = 0;
        for (let id = 1600; id < 1640; id++) if (rules.judge(m, tracker.pickOf(last.state, id, m, rule), ballsOf(all.find(d => d.id === id))) === 'L') losses++;
        assert.equal(l.losses, losses, m);
        // The bot's memory judged the same picks the same way.
        const real = b.memory.practice(game).record.real; assert.equal(real.played - real.won, losses, m);
    }
    assert.equal(rules.pick('rainbow', 'LEARNED', last.s, 1641), null, 'never a pick meant for another draw');
    assert.equal(rules.pick('rainbow', 'LEARNED', {}, 1640), null);
});

test('the website shows and records the bot\'s picks, saved before the result', () => {
    const b = bot(), site = createColorMemory(new DatabaseSync(':memory:'));
    // The website has other draws behind it, so on its own it can pick differently.
    site.remember(makeDraws(500, 100, 99).map(d => ({ drawId: d.id, result: { balls: ballsOf(d) } })));
    const picks = {};
    for (let id = 1600; id <= 1630; id++) {
        const { board, s } = b.step(id);
        const before = all.filter(d => d.id < id && d.id > site.lastId());
        site.remember(before.map(d => ({ drawId: d.id, result: { balls: ballsOf(d) } })));
        learned.adopt(site, board); learned.adopt(site, board);
        for (const { market, game } of learned.LOGICS) {
            const next = site.practice(game).next;
            assert.equal(Number(next.drawId), id); assert.equal(next.color, learned.fromPick(market, s.learned[game]), `${game} #${id}`);
            (picks[game] ||= []).push(next.color);
        }
    }
    for (const { game: m } of learned.LOGICS) {
        const mine = site.practice(m).record.real, bots = b.memory.practice(m).record.real;
        assert.equal(mine.played, 30); assert.deepEqual([mine.won, mine.longestLosing], [bots.won, bots.longestLosing], m);
    }
    // A pick for a finished draw is refused, and a board without Learning (an older bot) changes nothing.
    const kept = JSON.stringify(site.practice('rainbow'));
    site.adopt('rainbow', 1500, 'green'); learned.adopt(site, { drawId: 1631, markets: { rainbow: [{ rule: 'MOST_WINS', pick: 'red' }] } }); learned.adopt(site, null);
    assert.equal(JSON.stringify(site.practice('rainbow')), kept);
});

test('without the bot\'s picks the website goes on with its own', () => {
    const site = createColorMemory(new DatabaseSync(':memory:'));
    const feed = d => site.remember([{ drawId: d.id, result: { balls: ballsOf(d) } }]);
    all.slice(0, 400).forEach(feed);
    site.adopt('rainbow', 1400, 'green');
    assert.equal(site.practice('rainbow').next.color, 'green');
    for (const d of all.slice(400, 406)) { feed(d); assert.equal(site.practice('rainbow').next, null, 'waiting for the bot'); }
    feed(all[406]);
    assert.equal(Number(site.practice('rainbow').next.drawId), 1407);
});

test('Learning plays in the extension; a Total Color pick without the tie loses on the tie', () => {
    const shared = { totalColorPred: { status: 'SKIP', topColors: [] }, topColor: {} };
    const p = play.apply(shared, { logicPlay: { totalColor: 'LEARNED', betzero: 'LEARNED', rainbow: 'LEARNED' } }, m => ({ totalColor: ['red', 'blue', 'green'], betzero: [1, 2, 3, 4], rainbow: 'red' })[m]);
    assert.deepEqual([p.totalColorPred.topColors, p.totalColorPred.noWinColor, p.betzeroStatus, p.topColor.name], [['red', 'blue', 'green'], 'black', 'ACTIVE', 'red']);
    const tie = [1, 4, 2, 5, 3, 6], red = [1, 4, 7, 2, 3, 6];
    for (const [balls, w] of [[tie, false], [red, true]]) {
        assert.equal(play.won('totalColor', p.totalColorPred.topColors, balls), w);
        assert.equal(totalColorWins(p.totalColorPred, balls), w);
        assert.equal(rules.judge('totalColor', ['red', 'blue', 'green'], balls), w ? 'W' : 'L');
    }
    assert.equal(rules.judge('totalColor', ['red', 'blue'], tie), 'W', 'two colours still win on a tie');
});

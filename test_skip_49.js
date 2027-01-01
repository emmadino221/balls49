'use strict';
// Rainbow's Last win skips the draw after one with ball 49, and every place says why.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const adaptive = require('./adaptive-rules'), tracker = require('./logic-tracker'), logicPlay = require('./logic-play');
const { overlayPicks } = require('./overlay-picks');

const stats = last => ({ source: 'OWN_DRAWS', sourceDrawId: 100, available: true, reason: null,
    numberCounts: Array(49).fill(3), numberGaps: Array.from({ length: 49 }, (_, i) => last.includes(i + 1) ? 0 : 5),
    colourTotals: { red: 10, blue: 8, green: 12, black: 2, windowSize: 32 }, highLow: { h: 3, l: 2, drawsCounted: 32 }, highLowCounts: { h: 15, l: 12, m: 5 } });
const BLUE = [2, 5, 8, 3, 6, 1], BLUE49 = [2, 5, 8, 3, 6, 49], TIE49 = [2, 5, 3, 6, 1, 49];
const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8').replace(/\r\n/g, '\n');

test('49 in the last draw skips, with or without a winning colour', () => {
    assert.equal(adaptive.pick('rainbow', 'LAST_WINNER', stats(BLUE), 101), 'blue');
    assert.equal(adaptive.pick('rainbow', 'LAST_WINNER', stats(BLUE49), 101), null);
    assert.equal(adaptive.pick('rainbow', 'LAST_WINNER', stats(TIE49), 101), null);
});
test('only Rainbow\'s Last win skips', () => {
    assert.equal(adaptive.pick('totalColor1', 'LAST_WINNER', stats(BLUE49), 101), 'blue');
    assert.equal(adaptive.pick('rainbow', 'FEWEST_WINS', stats(BLUE49), 101), 'blue');
    assert.equal(adaptive.pick('rainbow', 'MOST_WINS', stats(BLUE49), 101), 'green');
});
test('a skipped draw neither counts nor ends a losing streak', () => {
    const at = tracker.KEYS.indexOf('rainbow:LAST_WINNER'), row = (id, pick, x) => [id, tracker.KEYS.map((_, i) => i === at ? pick : '').join('|'), tracker.KEYS.map((_, i) => i === at ? x : '-').join('')];
    const state = tracker.clean({ keys: tracker.KEYS, draws: [row(1, 'red', 'L'), row(2, '', '-'), row(3, 'red', 'L')] });
    assert.deepEqual([tracker.totals(state)['rainbow:LAST_WINNER'].bets, tracker.totals(state)['rainbow:LAST_WINNER'].longest], [2, 2]);
    const skips = tracker.summary(state, 3, null, 20, true).markets;
    assert.deepEqual(skips.rainbow.filter(l => l.skip).map(l => l.rule), ['LAST_WINNER']);
    assert.ok(Object.entries(skips).every(([m, list]) => m === 'rainbow' || list.every(l => !l.skip)));
    assert.ok(tracker.summary(state, 3).markets.rainbow.every(l => !('skip' in l)));
});

const compute = (() => {
    const start = source.indexOf('function computePredictions('), context = vm.createContext({ adaptiveRules: adaptive, ownPicks: require('./own-picks'), totalColor3WayPrediction: require('./total-color').totalColor3WayPrediction });
    vm.runInContext(source.slice(start, source.indexOf('\nfunction processUpdates', start)), context);
    return (last, rules) => context.computePredictions({ data: { draws: [] } }, stats(last), 101, rules);
})();
const publicLivePicks = new Function('betzeroSingle', 'bet49Numbers', `${source.slice(source.indexOf('function publicLivePicks('), source.indexOf('// Whether any game has a pick'))}\nreturn publicLivePicks;`)(require('./betzero-single'), v => Array.isArray(v) ? v : []);

test('the live prediction says it skipped because of 49, and only then', () => {
    const skipped = compute(BLUE49, { rainbow: 'LAST_WINNER' });
    assert.deepEqual([skipped.rainbowStatus, skipped.rainbowSkip49, skipped.rbSkipReason], ['SKIP', true, '49 came out in the last draw']);
    const picks = publicLivePicks(skipped);
    assert.deepEqual([picks.rainbow, picks.rainbowSkip], ['SKIP', '49']);
    assert.ok(!('rainbowSkip' in publicLivePicks(compute(BLUE, { rainbow: 'LAST_WINNER' }))));
    assert.ok(!('rainbowSkip' in publicLivePicks(compute(BLUE49, { rainbow: 'MOST_WINS' }))));
});
test('a member playing Last win in the extension sees the reason in the overlay', () => {
    const shared = compute(BLUE49, { rainbow: 'MOST_WINS' });
    assert.equal(shared.rainbowStatus, 'ACTIVE');
    const mine = logicPlay.apply(shared, { logicPlay: { rainbow: 'LAST_WINNER' } }, () => null);
    assert.deepEqual([mine.rainbowStatus, mine.rbSkipReason], ['SKIP', '49 came out in the last draw']);
    const session = { config: { enabledGames: { color: true, totalColor1: true } } };
    const rows = overlayPicks(session, 101, publicLivePicks(mine)).games;
    assert.deepEqual([rows[0].pick, rows[0].skip, 'skip' in rows[1]], [null, '49', false]);
    // The other way round: the live prediction skips, the member plays another logic.
    const other = logicPlay.apply(compute(BLUE49, { rainbow: 'LAST_WINNER' }), { logicPlay: { rainbow: 'MOST_WINS' } }, () => 'green');
    assert.ok(!('skip' in overlayPicks(session, 101, publicLivePicks(other)).games[0]));
});
test('the reason travels to the website and is kept with the draw', () => {
    assert.ok(source.includes('rainbowSkip49: pred.rainbowSkip49 === true'));
    assert.ok(source.includes("...(record.predicted.rainbowSkip === '49' && { rainbowSkip: '49' })"));
    assert.ok(fs.readFileSync(path.join(__dirname, 'balls49-extension/content.js'), 'utf8').includes("game.skip === '49'"));
});

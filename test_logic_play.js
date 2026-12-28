'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('fs'), path = require('path'), vm = require('vm');
const tracker = require('./logic-tracker');
const play = require('./logic-play');
const rules = require('./adaptive-rules');
const stay = require('./stay-statistics');
const { fromDraws } = require('./own-draw-statistics');
const control = require('./automation-control');
const extension = require('./balls49-extension/logics.js');

// Repeatable made-up draws from just after a Nigeria midnight, 50 seconds apart.
const MIDNIGHT = Date.UTC(2026, 11, 22, 23);
function makeDraws(count, first = 1000) {
    let seed = 7; const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    return Array.from({ length: count }, (_, i) => {
        const balls = new Set(); while (balls.size < 6) balls.add(1 + Math.floor(random() * 49));
        return { id: first + i, dr: [...balls].join(','), timestamp: new Date(MIDNIGHT + 1000 + i * 50000).toISOString() };
    });
}
const statsFor = (draws, archive, id) => ({ ...fromDraws(draws.filter(d => d.id < id), id), stays: stay.stays(archive, id) });
const row = (state, id) => state.draws.find(r => r[0] === id);

test('every logic of every market is followed: 22 rules and Bet49 4 numbers', () => {
    assert.equal(tracker.KEYS.length, 23);
    for (const market of rules.MARKETS) for (const rule of rules.RULES[market]) assert.ok(tracker.KEYS.includes(`${market}:${rule}`));
    assert.ok(tracker.KEYS.includes('bet49:FAST_FOUR'));
});

test('draw by draw: each logic saves the pick its rule makes before the draw, and is judged on the balls', () => {
    const all = makeDraws(620); let state = null;
    for (let id = 1600; id <= 1619; id++) {
        const seen = all.filter(d => d.id < id), archive = stay.merge([], seen);
        state = tracker.track(state, id, statsFor(all, archive, id), archive, seen);
    }
    const archive = stay.merge([], all); state = tracker.track(state, 1620, statsFor(all, archive, 1620), archive, all);
    for (let id = 1600; id < 1620; id++) {
        const s = statsFor(all, stay.merge([], all.filter(d => d.id < id)), id), balls = all.find(d => d.id === id).dr.split(',').map(Number);
        tracker.LOGICS.forEach((l, i) => {
            const pick = l.rule === tracker.FOUR ? rules.pick('betzero', 'FAST_STAY', s, id) : rules.pick(l.market, l.rule, s, id);
            assert.deepEqual(tracker.pickOf(state, id, l.market, l.rule), pick, `${l.key} #${id}`);
            assert.equal(row(state, id)[2][i], pick ? rules.judge(l.market, pick, balls) : '-', `${l.key} #${id}`);
        });
    }
    // Opposites on the same numbers.
    const fast = tracker.KEYS.indexOf('betzero:FAST_STAY'), four = tracker.KEYS.indexOf('bet49:FAST_FOUR');
    for (const r of state.draws.filter(r => r[2])) if (r[2][fast] !== '-') assert.notEqual(r[2][fast], r[2][four]);
});

test('missed draws are filled in with what the logic would have picked then, never using later draws', () => {
    const all = makeDraws(300), archive = stay.merge([], all), target = 1300;
    const state = tracker.track(null, target, statsFor(all, archive, target), archive, all);
    assert.equal(state.draws.length, 101, 'the last 100 draws and the next one');
    const s = statsFor(all, stay.merge([], all.filter(d => d.id < 1250)), 1250);
    for (const l of tracker.LOGICS.filter(l => l.rule !== tracker.FOUR)) assert.deepEqual(tracker.pickOf(state, 1250, l.market, l.rule), rules.pick(l.market, l.rule, s, 1250));
    assert.equal(row(state, target)[2], null, 'the next draw is still open');
    // A saved pick is never changed afterwards.
    const kept = JSON.stringify(state.draws.slice(0, 100));
    assert.equal(JSON.stringify(tracker.track(state, target, null, archive, all).draws.slice(0, 100)), kept);
});

test('the first run carries over the saved Fast and Slow record; Bet49 4 numbers is Fast turned round', () => {
    const saved = { picks: [[10, [1, 2, 3, 4], [5, 6, 7, 8], 'WL'], [11, [1, 2, 3, 4], null, 'L-'], [12, [1, 2, 3, 4], [5, 6, 7, 8], null]] };
    const state = tracker.track(null, 13, null, [[12, [1, 20, 21, 22, 23, 24]]], [], saved);
    const board = tracker.summary(state, 13), get = (m, r) => board.markets[m].find(l => l.rule === r);
    assert.deepEqual([get('betzero', 'FAST_STAY').bets, get('betzero', 'FAST_STAY').losses, get('betzero', 'FAST_STAY').recent], [3, 2, 'WLL']);
    assert.equal(get('betzero', 'SLOW_STAY').recent, 'L-W');
    assert.equal(get('bet49', 'FAST_FOUR').recent, 'LWW');
    assert.equal(get('betzero', 'COLDEST').bets, 0);
});

test('the board: win and loss counts, runs that skips do not end, and the live logic marked', () => {
    const only = (key, x) => tracker.KEYS.map(k => k === key ? x : '-').join('');
    const blank = tracker.KEYS.map(() => '').join('|');
    const state = tracker.clean({ keys: tracker.KEYS, draws: [...'LL-LWWL'].map((x, i) => [i + 1, blank, only('hilo:MINORITY', x)]) });
    const board = tracker.summary(state, 8, { hilo: 'MAJORITY' }), l = board.markets.hilo.find(x => x.rule === 'MINORITY');
    assert.deepEqual({ bets: l.bets, losses: l.losses, run: l.run, longest: l.longest, winRun: l.winRun, longestWin: l.longestWin }, { bets: 6, losses: 4, run: 1, longest: 3, winRun: 0, longestWin: 2 });
    assert.equal(l.live, false);
    assert.equal(board.markets.hilo.find(x => x.rule === 'MAJORITY').live, true);
    assert.equal(board.ready, false, 'no picks for draw 8 yet');
    for (const m of rules.MARKETS) for (const x of board.markets[m]) assert.ok(x.luck > 0 && x.luck < 1, `${m} ${x.rule}`);
});

test('luck: the chance shown matches what random draws really give', () => {
    const all = makeDraws(20000).map(d => d.dr.split(',').map(Number));
    const pick = { betzero: [1, 2, 3, 4], betzeroSingle: [1], bet49: [1], rainbow: 'red', totalColor1: 'blue', totalColor: ['red', 'green'], hilo: 'LOW' };
    for (const { market, rule } of tracker.LOGICS) {
        const p = rule === tracker.FOUR ? [1, 2, 3, 4] : pick[market];
        const rate = all.filter(b => rules.judge(market, p, b) === 'W').length / all.length;
        assert.ok(Math.abs(rate - tracker.luck(market, rule)) < 0.015, `${market} ${rule}: ${rate} against ${tracker.luck(market, rule)}`);
    }
});

test('a saved file with other columns is lined up again; damaged rows are dropped', () => {
    const state = tracker.clean({ keys: ['hilo:MAJORITY', 'gone:X'], draws: [[5, 'HIGH|z', 'W-'], [6, 'HIGH', 'W'], ['x', 'HIGH|z', null]] });
    assert.equal(state.draws.length, 1);
    assert.equal(tracker.pickOf(state, 5, 'hilo', 'MAJORITY'), 'HIGH');
    assert.equal(row(state, 5)[2][tracker.KEYS.indexOf('hilo:MAJORITY')], 'W');
    assert.deepEqual(tracker.clean(null).draws, []);
});

test('settings: known logics only; older extensions keep working and change only their own game', () => {
    assert.deepEqual(play.normalize({ betzero: 'HOTTEST', bet49: 'FAST_FOUR', hilo: 'NOPE', betzeroSingle: 'HOTTEST', x: 'y' }), { betzero: 'HOTTEST', bet49: 'FAST_FOUR' });
    assert.deepEqual(play.of({ logicTest: 'SLOW_STAY', bet49Test: true }), { betzero: 'SLOW_STAY', bet49: 'FAST_FOUR' }, 'a session saved before this version');
    assert.deepEqual(play.of({}), {});
    const config = { logicPlay: { betzero: 'HOTTEST', hilo: 'MINORITY', bet49: 'COLDEST' } };
    assert.deepEqual(play.saved(config, { logicPlay: {} }), {}, 'all live again');
    assert.deepEqual(play.saved(config, { logicTest: 'FAST_STAY', bet49Test: false }), { betzero: 'FAST_STAY', hilo: 'MINORITY', bet49: 'COLDEST' });
    assert.deepEqual(play.saved(config, { logicPlay: { hilo: 'LAST_SIDE' }, logicTest: 'FAST_STAY', bet49Test: true }), { hilo: 'LAST_SIDE' }, 'the new setting wins');
});

test('the extension offers exactly the logics the bot can play', () => {
    for (const g of extension.GAMES) assert.deepEqual(extension.playable(g.market), tracker.rulesOf(g.market).map(tracker.tagOf));
    assert.deepEqual(extension.plays({ logicTest: 'FAST_STAY', bet49Test: true }), { betzero: 'FAST_STAY', bet49: 'FAST_FOUR' });
    assert.deepEqual(extension.plays({ logicPlay: { hilo: 'MINORITY', rainbow: 'X' }, logicTest: 'FAST_STAY' }), { hilo: 'MINORITY' });
    assert.equal(extension.samePlays({ hilo: 'MINORITY' }, { hilo: 'MINORITY' }), true);
    assert.equal(extension.samePlays({ hilo: 'MINORITY' }, { betzero: '' }), false);
});

const shared = { betzeroStatus: 'SKIP', unlikely4: [], bet49Pick: [26], rainbowStatus: 'SKIP', topColor: { name: null, freq: 0 }, hiloStatus: 'SKIP', sumRange: null,
    totalColorPred: { status: 'SKIP', topColors: [] }, totalColor1Pred: { status: 'SKIP', top1: [] } };
const PICKS = { betzero: [1, 2, 3, 4], bet49: [9], rainbow: 'red', hilo: 'LOW', totalColor: ['red', 'blue'], totalColor1: 'green' };
const ALL = { betzero: 'HOTTEST', bet49: 'COLDEST', rainbow: 'MOST_WINS', hilo: 'MINORITY', totalColor: 'MOST_PAIR', totalColor1: 'LAST_WINNER' };

test('each game bets its chosen logic, even when the live prediction skips; the shared one is untouched', () => {
    const before = JSON.stringify(shared), p = play.apply(shared, { logicPlay: ALL }, market => PICKS[market]);
    assert.deepEqual([p.betzeroStatus, p.unlikely4.map(x => x.number), p.bet49Pick], ['ACTIVE', [1, 2, 3, 4], [9]]);
    assert.deepEqual([p.rainbowStatus, p.topColor.name, p.hiloStatus, p.sumRange], ['ACTIVE', 'red', 'ACTIVE', 'LOW']);
    assert.deepEqual([p.totalColorPred.status, p.totalColorPred.topColors, p.totalColorPred.noWinColor, p.totalColor1Pred.top1], ['ACTIVE', ['red', 'blue', 'black'], 'green', ['green']]);
    assert.equal(JSON.stringify(shared), before);
    assert.equal(play.apply(shared, {}, () => null), shared, 'nothing chosen: the live prediction itself');
    const none = play.apply({ ...shared, bet49Pick: [26] }, { logicPlay: ALL }, () => null);
    assert.deepEqual([none.betzeroStatus, none.bet49Pick, none.rainbowStatus, none.hiloStatus, none.totalColorPred.status, none.totalColor1Pred.status], ['SKIP', [], 'SKIP', 'SKIP', 'SKIP', 'SKIP'], 'no pick: the game waits');
    assert.equal(play.apply(shared, { logicPlay: { hilo: 'MINORITY' } }, m => PICKS[m]).bet49Pick, shared.bet49Pick, 'other games stay live');
});

// The worker's own settlement, on a draw where every shared result is the opposite of the member's.
const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8').replace(/\r\n/g, '\n');
const cut = name => { const start = source.indexOf(`function ${name}(`); assert.ok(start >= 0, name); return source.slice(start, source.indexOf('\n}\n', start) + 3); };
const nums = v => [...new Set((Array.isArray(v) ? v : v == null ? [] : [v]).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 49))];
const KEYS = { u4: ['betzero', [1, 2, 3, 4]], color: ['rainbow', 'red'], sum: ['hilo', 'LOW'], totalColor: ['totalColor', ['red', 'blue', 'black']], totalColor1: ['totalColor1', ['green']] };
function settle(key, own, balls, result) {
    const noop = new Proxy(function () {}, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : noop, apply: () => undefined });
    const states = Object.fromEntries(['u4', 'bet49', 'sum', 'color', 'totalColor', 'totalColor2', 'totalColor1'].map(k => [k, { active: true, localStep: 1 }]));
    const s = { balanceVerification: {}, wallets: Object.fromEntries(Object.keys(states).map(k => [k, { odds: 2 }])), userTracker: Object.fromEntries(Object.keys(states).map(k => [k, { step: 1 }])),
        cooldowns: {}, sniperState: {}, masterState: {}, martingaleState: states, config: { enabledGames: { [key]: true }, initialStakes: { [key]: 100 }, maxSteps: {} },
        stats: { virtualBalance: 1000, initialVirtualBalance: 1000, wins: 0, losses: 0 }, lastBetDrawId: '1',
        lastBetDetails: { drawId: '1', stakes: { [key]: 100 }, odds: { [key]: 2 }, games: [key], colorSelections: null, ...(own ? { ownPicks: { [key]: KEYS[key][1] } } : {}) } };
    const known = { bet49Numbers: nums, Math, Number, Object, Array, String, JSON, Set, Date, console, dailyPendingSettlements: [], getSniperSettings: () => ({ enabled: false }), logicPlay: play,
        getTotalColorOutcome: require('./total-color').getTotalColorOutcome, getMartingaleStake: () => ({ stake: 100, odds: 2 }), automationControl: control, accumulatingProfit: { settle() {} } };
    const scope = new Proxy(known, { has: (t, k) => typeof k === 'string', get: (t, k) => k === Symbol.unscopables ? undefined : k in t ? t[k] : k in globalThis ? globalThis[k] : noop });
    const market = KEYS[key][0];
    control.record(s, 1, s.lastBetDetails, { [market]: KEYS[key][1] });
    const sharedPick = result === 'SKIP' ? 'SKIP' : 'x', status = { status: result === 'SKIP' ? 'SKIP' : 'ACTIVE' };
    new Function('scope', `with (scope) { return (${cut('evaluateSessionBets')}); }`)(scope)('x', s, { drawId: '1', steps: {},
        predicted: { betzero: sharedPick, rainbow: sharedPick, hilo: sharedPick, bet49: [], totalColor: status, totalColor1: status }, result: { balls, [market]: result } });
    return { won: s.stats.wins, lost: s.stats.losses, step: states[key].localStep, history: s.automationHistory[0].games[0].result };
}
test('worker: a chosen logic is settled on the pick it placed, in every game, whatever the live prediction did', () => {
    const WIN = { won: 1, lost: 0, step: 1, history: 'WIN' }, LOSS = { won: 0, lost: 1, step: 2, history: 'LOSS' };
    // Red wins with three balls, two green; total 57 (LOW); 1 comes out. Then green wins with a total of 219 (HIGH).
    const low = [1, 7, 10, 5, 9, 25], high = [30, 33, 36, 39, 42, 38];
    const wins = { u4: high, color: low, sum: low, totalColor: low, totalColor1: high }, losses = { u4: low, color: high, sum: high, totalColor: high, totalColor1: low };
    for (const key of Object.keys(KEYS)) {
        for (const live of ['LOSS', 'SKIP']) assert.deepEqual(settle(key, true, wins[key], live), WIN, `${key} wins, live ${live}`);
        for (const live of ['WIN', 'SKIP']) assert.deepEqual(settle(key, true, losses[key], live), LOSS, `${key} loses, live ${live}`);
        if (key === 'totalColor') continue;     // its history row is always settled on the colours placed
        assert.deepEqual(settle(key, false, low, 'WIN'), WIN, `${key} live, as before`);
        assert.deepEqual(settle(key, false, low, 'LOSS'), LOSS);
    }
});

test('worker: Bet49 on one chosen number is staked as one number, and as none only when live has no pick', () => {
    const ctx = pick => { const c = vm.createContext({ logicPlay: play, Bet49Staking: require('./balls49-extension/bet49-staking'), automationStrategy: { stake: () => null }, accumulatingProfit: { quote: () => null },
        bet49Numbers: nums, lastPrediction: { pred: { bet49Pick: [] } }, getSession: () => ({ stats: {}, wallets: { bet49: { bankroll: 0, odds: 7.8 } }, masterState: {}, martingaleState: { bet49: {} },
            config: { initialStakes: { bet49: 100 }, maxSteps: {}, bet49ProfitMode: 'fixed', logicPlay: pick ? { bet49: pick } : {} } }) }); vm.runInContext(cut('getMartingaleStake'), c); return c.getMartingaleStake('x', 'bet49', 1).stake; };
    assert.equal(ctx('COLDEST'), 100);
    assert.equal(ctx('FAST_FOUR'), 100);
    assert.equal(ctx(null), 0);
});

test('the receipt keeps the chosen logic\'s picks, the overlay names it, and the records are owner only', () => {
    assert.match(source, /logicPlay: automationStrategy\.enabled\(session\) \? \{\} : logicPlay\.of\(session\.config\),\n/);
    assert.match(source, /if \(placed\[key\] && payload\.logicPlay\?\.\[logicFilter\.KEY_MARKET\[key\]\]\) \(details\.ownPicks \|\|= \{\}\)\[key\] = placed\[key\];/);
    assert.deepEqual(play.tags({ logicPlay: { hilo: 'MINORITY' } }, () => 6), { hilo: { short: 'Your logic: Minority', long: 'Less frequent side, every draw', tone: 'least', worst: 6 } });
    const at = source.indexOf("parsedUrl.pathname === '/admin/logic-statistics'");
    assert.match(source.slice(at, at + 220), /!siteSession\(req\)\?\.admin\) return sendJson\(res, 401/);
});

test('the owner boards stay between draws, when there is no current prediction yet', () => {
    const at = source.indexOf('const ownerBoards = '), ctx = vm.createContext({});
    vm.runInContext('var lastPrediction = null;' + source.slice(at, source.indexOf('\n}\n', at) + 3).replace('const ownerBoards', 'var ownerBoards'), ctx);
    ctx.lastPrediction = { drawId: '7', logicStats: { drawId: 7 }, stayStats: { draws: 600 } }; ctx.keepOwnerBoards();
    ctx.lastPrediction = null; ctx.keepOwnerBoards();
    assert.equal(ctx.ownerBoards.logic.drawId, 7);
    assert.equal(ctx.ownerBoards.stay.drawId, '7');
    assert.match(source, /lastPrediction\?\.logicStats \|\| \(lastPrediction \? null : ownerBoards\.logic\)/);
});

test('the totals never reset: thousands of draws, restarts and older files keep adding up', () => {
    const blank = tracker.KEYS.map(() => '1,2,3,4').join('|').split('|').map((_, i) => tracker.KEYS[i] === 'betzero:HOTTEST' ? '1,2,3,4' : '').join('|');
    let state = tracker.clean({ keys: tracker.KEYS, draws: [] }), bets = 0, losses = 0, run = 0, longest = 0;
    // A file saved before running totals existed has no `past`.
    delete state.past;
    for (let id = 1; id <= 5000; id++) {
        const lost = id % 7 < 3, balls = lost ? [1, 20, 21, 22, 23, 24] : [20, 21, 22, 23, 24, 25];
        state.draws.push([id, blank, null]);
        state = tracker.track(state, 0, null, [[id, balls]]);
        if (id % 1500 === 0) state = tracker.clean(JSON.parse(JSON.stringify(state)));     // a restart
        bets++; if (lost) { losses++; run++; longest = Math.max(longest, run); } else run = 0;
    }
    const board = tracker.summary(state, 5001), hot = board.markets.betzero.find(l => l.rule === 'HOTTEST');
    assert.equal(state.draws.length, 2000);
    assert.deepEqual([hot.bets, hot.losses, hot.run, hot.longest], [bets, losses, run, longest]);
    assert.deepEqual([board.since, board.settled], [1, 5000]);
});

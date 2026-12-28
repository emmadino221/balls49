'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path'), vm = require('vm');
const wf = require('./win-follow'), control = require('./automation-control');
const R = { W: 'WIN', L: 'LOSS', '-': 'SKIP' };
// Which draws of a line of results (oldest first) would be bet.
const bets = (line, wins, losses = 1) => [...line].map((_, i) => wf.waiting({ on: true, wins, losses }, [...line.slice(0, i)].reverse().map(x => R[x])) ? '.' : 'B').join('');

test('starts after the wins, stops at a loss and waits for the wins again', () => {
    assert.equal(bets('LWLWWWLWLWWL', 1), '..B.BBB.B.BB');
    assert.equal(bets('LWLWWWLWLWWL', 2), '.....BB....B');
    assert.equal(bets('WWWWLWWW', 3), '...BB...');
    assert.equal(bets('W-WL', 2), '...B', 'a draw without a result neither counts nor ends the run');
});
test('a member can allow more losses in a row before it waits again', () => {
    assert.equal(bets('WWLWLLWLWW', 2, 2), '..BBBB....');
    assert.equal(bets('WWLLLWW', 2, 3), '..BBB..');
});
test('matches a plain draw-by-draw replay on random results', () => {
    let seed = 5; const rnd = n => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    for (let round = 0; round < 300; round++) {
        const wins = 1 + rnd(4), losses = 1 + rnd(3), line = Array.from({ length: 60 }, () => 'WL-'[(rnd(1000) / 7 | 0) % 3]).join('');
        let on = false, w = 0, l = 0, want = '';
        for (const x of line) {
            want += on ? 'B' : '.';
            if (x === 'W') { w++; l = 0; if (w >= wins) on = true; }
            if (x === 'L') { l++; w = 0; if (l >= losses) on = false; }
        }
        assert.equal(bets(line, wins, losses), want, `${line} ${wins} ${losses}`);
    }
});
test('says how many wins it has so far', () => {
    const at = line => wf.waiting({ on: true, wins: 3, losses: 1 }, [...line].reverse().map(x => R[x]));
    assert.deepEqual([at(''), at('L'), at('LWW'), at('WW'), at('W-')], [0, 0, 2, 2, 1].map(won => ({ won, wins: 3 })));
    const two = line => wf.waiting({ on: true, wins: 3, losses: 2 }, [...line].reverse().map(x => R[x]));
    assert.equal(two('LLWWL').won, 0); assert.equal(two('LLWLWW').won, 2);
    assert.equal(wf.waiting({ on: false, wins: 3, losses: 1 }, []), null);
});
test('settings are cleaned', () => {
    const n = wf.normalize({ u4: { on: true, wins: '2', losses: 0 }, sum: { on: 'yes', wins: 99, losses: 2.5 }, junk: 1 });
    assert.deepEqual(Object.keys(n), ['u4', 'bet49', 'color', 'sum', 'totalColor', 'totalColor1']);
    assert.deepEqual([n.u4, n.sum, n.color], [{ on: true, wins: 2, losses: 1 }, { on: false, wins: 50, losses: 1 }, { on: false, wins: 1, losses: 1 }]);
});

const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8').replace(/\r\n/g, '\n');
function worker() {
    const at = source.indexOf('function followWait('), context = vm.createContext({ automationStrategy: require('./automation-strategy'), tipFollow: require('./tip-follow'), logicPlay: require('./logic-play'), winFollow: wf, logicState: null, predictionLog: [], followTail: [], lastPrediction: null });
    vm.runInContext(source.slice(at, source.indexOf('\n}\n', at) + 3), context);
    return context;
}
test('worker: the live prediction uses earlier draws of that game only', () => {
    const c = worker(), s = { config: { winFollow: wf.normalize({ u4: { on: true, wins: 2 } }) } };
    c.predictionLog.push({ drawId: '5' }, { drawId: '4', result: { betzero: 'WIN', hilo: 'LOSS' } }, { drawId: '3', result: { betzero: 'WIN' } }, { drawId: '2', result: { betzero: 'LOSS' } });
    assert.equal(c.followWait(s, 'u4', { drawId: 5 }), null);
    assert.deepEqual({ ...c.followWait(s, 'u4', { drawId: 4 }) }, { won: 1, wins: 2 });
    assert.equal(c.followWait(s, 'sum', { drawId: 5 }), null, 'off for that game');
    assert.equal(c.followWait({ config: {} }, 'u4', { drawId: 5 }), null, 'a session saved before the update');
});
test('worker: a game playing one chosen logic goes by that logic', () => {
    const c = worker(), { KEYS } = require('./logic-tracker'), at = KEYS.indexOf('betzero:FAST_STAY');
    const row = (id, x) => [id, '', x && KEYS.map((_, i) => i === at ? x : 'L').join('')];
    c.logicState = { keys: KEYS, draws: [row(1, 'L'), row(2, 'W'), row(3, 'W'), row(4, null)] };
    c.predictionLog.push({ drawId: 3, result: { betzero: 'LOSS' } });
    const s = rule => ({ config: { logicPlay: { betzero: rule }, winFollow: wf.normalize({ u4: { on: true, wins: 2 } }) } });
    assert.equal(c.followWait(s('FAST_STAY'), 'u4', { drawId: 4 }), null);
    assert.equal(c.followWait(s('SLOW_STAY'), 'u4', { drawId: 4 }).won, 0);
});
test('worker: every bet passes the gate, and the settings are saved and sent back', () => {
    assert.ok(source.includes('if (isActivePrediction && (followWait(session, key) || warningRest(session, key))) {'));
    assert.ok(source.includes('session.config.winFollow = winFollow.normalize({ ...session.config.winFollow, ...cfg.winFollow });'));
    assert.ok(source.includes('winFollow: winFollow.normalize(session.config.winFollow),'));
    assert.deepEqual(control.settings({ config: { initialStakes: {}, maxSteps: {}, enabledGames: {}, winFollow: { sum: { on: true, wins: 3 } } } }).winFollow.sum, { on: true, wins: 3, losses: 1 });
});
test('a Sniper step it can never reach is refused', () => {
    const c = (step, losses, enabled = true) => control.conflict({ winFollow: { u4: { on: true, wins: 2, losses } }, sniperSettings: { betzero: { enabled, step, resetLosses: 3 } } });
    assert.match(c(2, 1), /Follow wins and Sniper/);
    assert.deepEqual([c(2, 2), c(1, 1), c(5, 1, false)], [null, null, null]);
    const s = { stats: {}, martingaleState: {}, config: { sniperSettings: { betzero: { enabled: true, step: 4, resetLosses: 2 } } } };
    assert.throws(() => control.command(s, { winFollow: { u4: { on: true, wins: 1, losses: 1 } } }), /Follow wins and Sniper/);
});

// Follow losses: the same rule the other way round.
const lossBets = (line, losses, wins = 1) => [...line].map((_, i) => wf.waitingLosses({ on: true, wins, losses }, [...line.slice(0, i)].reverse().map(x => R[x])) ? '.' : 'B').join('');
test('Follow losses: starts after the losses, plays until it wins, then waits for the losses again', () => {
    assert.equal(lossBets('WLWLLLWLWLLW', 1), '..B.BBB.B.BB');
    assert.equal(lossBets('LLWLLLLWLW', 2), '..B..BBB..');
    assert.equal(lossBets('LLWLWWLW', 2, 2), '..BBBB..', 'two wins in a row before it waits again');
    const at = line => wf.waitingLosses({ on: true, wins: 1, losses: 3 }, [...line].reverse().map(x => R[x]));
    assert.deepEqual([at('WLL'), at('W'), at('L-L')], [2, 0, 2].map(lost => ({ lost, losses: 3 })));
    assert.equal(at('LLL'), null);
    const flip = line => line.replace(/[WL]/g, x => x === 'W' ? 'L' : 'W');
    for (const line of ['WWLWLLWWWLLLWL', 'LLLWWWLWLW-LLWW']) for (const a of [1, 2, 3]) for (const b of [1, 2]) assert.equal(lossBets(flip(line), a, b), bets(line, a, b));
});
test('worker: Follow losses waits and starts on that game\'s own results', () => {
    const c = worker(), s = { config: { lossFollow: wf.normalize({ u4: { on: true, losses: 2 } }), winFollow: wf.normalize() } };
    c.predictionLog.push({ drawId: '4', result: { betzero: 'WIN' } }, { drawId: '3', result: { betzero: 'LOSS' } }, { drawId: '2', result: { betzero: 'LOSS' } }, { drawId: '1', result: { betzero: 'WIN' } });
    assert.deepEqual({ ...c.followWait(s, 'u4', { drawId: 3 }) }, { lost: 1, losses: 2 });
    assert.equal(c.followWait(s, 'u4', { drawId: 4 }), null);
    assert.deepEqual({ ...c.followWait(s, 'u4', { drawId: 5 }) }, { lost: 0, losses: 2 }, 'it won: waits again');
    assert.equal(c.followWait(s, 'sum', { drawId: 4 }), null);
});
test('Follow losses: saved, sent back, and refused where it could never bet', () => {
    assert.ok(source.includes('session.config.lossFollow = winFollow.normalizeLosses({ ...session.config.lossFollow, ...cfg.lossFollow });'));
    assert.ok(source.includes('lossFollow: winFollow.normalizeLosses(session.config.lossFollow),'));
    assert.deepEqual(control.settings({ config: { initialStakes: {}, maxSteps: {}, enabledGames: {}, lossFollow: { sum: { on: true, losses: 3 } } } }).lossFollow.sum, { on: true, wins: 1, losses: 3, stop: 0 });
    const on = { on: true, wins: 1, losses: 2 };
    assert.match(control.conflict({ winFollow: { u4: on }, lossFollow: { u4: on } }), /cannot both be on/);
    assert.equal(control.conflict({ winFollow: { u4: on }, lossFollow: { sum: on } }), null);
    assert.match(control.conflict({ lossFollow: { u4: on }, tipFollow: 'chosen', tipPause: true }), /Pause at the usual losses/);
    assert.equal(control.conflict({ lossFollow: { u4: on }, tipFollow: 'off', tipPause: true }), null);
    const s = { stats: {}, martingaleState: {}, config: { winFollow: { u4: on } } };
    assert.throws(() => control.command(s, { lossFollow: { u4: on } }), /cannot both be on/);
    assert.equal(control.command(s, { winFollow: { u4: { ...on, on: false } }, lossFollow: { u4: on } }), null);
});

const stopBets = (line, losses, stop, wins = 1) => [...line].map((_, i) => wf.waitingLosses({ on: true, wins, losses, stop }, [...line.slice(0, i)].reverse().map(x => R[x])) ? '.' : 'B').join('');
test('Follow losses: after its losses it stays stopped until a win, then waits for new losses', () => {
    assert.equal(stopBets('WLLLLLLLLLLW', 2, 3), '...BBB......', 'start after 2, play 3, stop: the same losing run never starts it again');
    assert.equal(stopBets('LLLLLLWLLLLL', 1, 2), '.BB.....BB..', 'a win, then one new loss, and it plays and stops again');
    assert.equal(stopBets('LLLLWWLWLL', 1, 2), '.BB....B.B');
    assert.equal(stopBets('LLL-LLWLL', 1, 2), '.BB.....B', 'a skipped draw neither ends the run nor starts it');
    const at = line => wf.waitingLosses({ on: true, wins: 1, losses: 2, stop: 2 }, [...line].reverse().map(x => R[x]));
    assert.deepEqual([at('LLLL'), at('LLLLLLL'), at('LLLLLW'), at('LLLLLWL')], [{ lost: 0, losses: 2, stopped: true }, { lost: 0, losses: 2, stopped: true }, { lost: 0, losses: 2 }, { lost: 1, losses: 2 }]);
    assert.equal(at('LLLLLWLL'), null);
    assert.equal(stopBets('LLLWLLLLL', 1, 3, 2), '.BBBBBB..', 'two wins in a row to wait again: one win only restarts the losses it may play');
    assert.equal(stopBets('LLLLLL', 2, 0), '..BBBB', '0 never stops on losses');
});
test('Follow losses with a stop matches a plain draw-by-draw replay', () => {
    let seed = 9; const rnd = n => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    for (let round = 0; round < 300; round++) {
        const losses = 1 + rnd(4), stop = rnd(4), wins = 1 + rnd(3), line = Array.from({ length: 70 }, () => 'WLL-'[(rnd(1000) / 7 | 0) % 4]).join('');
        let on = false, stopped = false, count = 0, more = 0, good = 0, want = '';
        for (const x of line) {
            want += on ? 'B' : '.';
            if (stopped) { if (x === 'W') stopped = false; }
            else if (!on) { if (x === 'L') count++; if (x === 'W') count = 0; if (count >= losses) { on = true; count = more = good = 0; } }
            else if (x === 'L') { good = 0; more++; if (stop && more >= stop) { on = false; stopped = true; } }
            else if (x === 'W') { more = 0; good++; if (good >= wins) on = false; }
        }
        assert.equal(stopBets(line, losses, stop, wins), want, `${line} ${losses} ${stop} ${wins}`);
    }
});
test('worker: a stopped game stays stopped when the history is cleared at midnight', () => {
    const c = worker(), s = { config: { lossFollow: wf.normalizeLosses({ u4: { on: true, losses: 1, stop: 2 } }) } };
    const day = [5, 4, 3, 2].map(drawId => ({ drawId, result: { betzero: 'LOSS' } }));
    c.followTail.push(...day);
    assert.deepEqual({ ...c.followWait(s, 'u4', { drawId: 6 }) }, { lost: 0, losses: 1, stopped: true });
    c.predictionLog.unshift({ drawId: 6, result: { betzero: 'LOSS' } });
    assert.equal(c.followWait(s, 'u4', { drawId: 7 }).stopped, true, 'the same losing run goes on after midnight');
    c.predictionLog.unshift({ drawId: 8, result: { betzero: 'LOSS' } }, { drawId: 7, result: { betzero: 'WIN' } });
    assert.equal(c.followWait(s, 'u4', { drawId: 9 }), null, 'a win and a new loss: it plays');
    assert.ok(source.includes('followTail = [...predictionLog, ...followTail].slice(0, 200);\n    predictionLog = [];'));
});
test('the stop is cleaned and saved', () => {
    const n = wf.normalizeLosses({ u4: { on: true, losses: 2, stop: '3' }, sum: { stop: -1 }, color: { stop: 99 } });
    assert.deepEqual([n.u4, n.sum.stop, n.color.stop, n.bet49.stop], [{ on: true, wins: 1, losses: 2, stop: 3 }, 0, 50, 0]);
    assert.equal(control.settings({ config: { initialStakes: {}, maxSteps: {}, enabledGames: {}, lossFollow: n } }).lossFollow.u4.stop, 3);
});

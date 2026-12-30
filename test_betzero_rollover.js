'use strict';
// BetZero Single Number Rollover (SINGLE_CONTINUOUS_WIN_GAPS_V3, since 7cb3e3a / 53b8a93 / b9c2581):
// plays the BetZero Single pick, which wins when its number is NOT drawn. Any eligible pick can
// start a run; every win rolls the whole return at 1.10; the run collects after its window length.
// A loss ends the run and multiplies the next starting stake; the last loss step pauses.
const test = require('node:test'), assert = require('node:assert/strict');
const rollover = require('./betzero-rollover');

// History: draws 1..40 playing 7, which is drawn every fifth draw (a BetZero Single loss), so the
// Single winning runs start 5 draws apart and the automatic window is 5 draws.
const NUMBER = 7, OTHER = [1, 2, 3, 4, 5, 6], WITH = [7, 2, 3, 4, 5, 6];
function record(id, drawn, number = NUMBER) {
    const balls = drawn ? WITH : OTHER;
    return { drawId: String(id), predicted: { betzeroSingle: number ?? 'SKIP' },
        result: { balls, betzeroSingle: number == null ? 'SKIP' : balls.includes(number) ? 'LOSS' : 'WIN' } };
}
function setup(cfg = {}) {
    const s = { config: { rollover: rollover.normalize({ enabled: true, baseStake: 100, lossSteps: 3, ...cfg }) } };
    const records = Array.from({ length: 40 }, (_, i) => record(i + 1, (i + 1) % 5 === 0)).reverse();
    rollover.observe(s, records);                       // first look: a baseline, nothing replayed
    // One draw of the session: decide, the extension places, the result settles.
    const play = (id, { drawn = false, number = NUMBER, place = true, tipSkip = null } = {}) => {
        const bet = rollover.decide(s, id, { betzeroSinglePick: number == null ? [] : [number] }, records, tipSkip);
        if (bet && place) rollover.placed(s, id, bet.number, bet.stake);
        records.unshift(record(id, drawn, number));
        rollover.observe(s, records);
        return bet;
    };
    return { s, records, play, st: () => rollover.state(s) };
}

test('automatic window: the average gap between BetZero Single winning runs, rounded up', () => {
    const { s, records } = setup();
    const size = rollover.windowLength(records, 40);
    assert.equal(size.length, 5);
    assert.equal(size.average, 5);
    assert.ok(size.samples >= 2);
    // Shown while waiting, before any run starts.
    assert.equal(rollover.view(s).estimate.length, 5);
    assert.equal(rollover.view(s).estimate.through, 40);
    // Fewer than two gaps: no window, so no run can start.
    assert.equal(rollover.windowLength(records.filter(r => Number(r.drawId) <= 6), 6), null);
});

test('any eligible pick starts a run; every win rolls the return; the run collects at its length', () => {
    const { play, st } = setup();
    assert.equal(st().phase, 'WAITING');
    const stakes = [41, 42, 43, 44, 45].map(id => play(id).stake);
    assert.deepEqual(stakes, [100, 110, 121, 133, 146]);        // floor(stake x 1.10) each win
    assert.equal(st().phase, 'WAITING');
    assert.equal(st().completed, 1);
    const run = st().history[0];
    assert.deepEqual([run.result, run.length, run.bets, run.stakeStart, run.collected, run.profit], ['COMPLETE', 5, 5, 100, 160.6, 60.6]);
    assert.equal(st().profit, 60.6);
    assert.equal(st().history[0].sourcePolicy, 'SINGLE_CONTINUOUS_WIN_GAPS_V3');
});

test('a loss ends the run; the next run starts at base x multiplier; a completed run resets to base', () => {
    const { play, st } = setup();
    play(41);
    assert.equal(play(42, { drawn: true }).stake, 110);         // the rolled stake is lost
    assert.deepEqual([st().history[0].result, st().history[0].collected, st().history[0].profit], ['LOST', 0, -100]);
    assert.equal(st().lost, 1);
    assert.equal(st().doublings, 1);
    assert.equal(rollover.view({ config: { rollover: rollover.config({ config: { rollover: { enabled: true, baseStake: 100, lossSteps: 3 } } }) }, rollover: st() }).nextStartStake, 200);
    const length = (() => { const first = play(43); assert.equal(first.stake, 200); return st().run.length; })();
    for (let id = 44; id < 43 + length; id++) play(id);
    assert.equal(st().history[0].result, 'COMPLETE');
    assert.equal(st().doublings, 0);
    assert.equal(play(43 + length).stake, 100);
});

test('the last loss step pauses; saving the settings starts again from step 1', () => {
    const { s, play, st } = setup({ lossSteps: 3 });
    assert.equal(play(41, { drawn: true }).stake, 100);
    assert.equal(play(42, { drawn: true }).stake, 200);
    assert.equal(play(43, { drawn: true }).stake, 400);
    assert.equal(st().phase, 'PAUSED');
    assert.match(st().reason, /all 3 loss steps lost/);
    assert.equal(rollover.decide(s, 44, { betzeroSinglePick: [NUMBER] }, []), null);
    rollover.configure(s, rollover.normalize({ enabled: true, baseStake: 100, lossSteps: 3 }));
    assert.equal(st().phase, 'WAITING');
    assert.equal(st().doublings, 0);
    assert.equal(st().lost, 3);                                // counters are kept
    assert.equal(play(44).stake, 100);
});

test('a custom recovery multiplier sets each loss step (rounded up)', () => {
    const { play } = setup({ lossSteps: 4, recoveryMultiplier: 1.5 });
    assert.deepEqual([41, 42, 43].map(id => play(id, { drawn: true }).stake), [100, 150, 225]);
    assert.equal(play(44).stake, 338);                          // ceil(100 x 1.5^3)
});

test('a draw without a BetZero Single number is not bet but counts toward a running window', () => {
    const { play, st } = setup();
    assert.equal(play(41, { number: null }), null);             // no pick: no run starts
    assert.equal(st().phase, 'WAITING');
    assert.equal(play(42).stake, 100);                          // a pick starts the run
    assert.equal(play(43, { number: null }), null);             // inside the run: counted, not bet
    assert.deepEqual([st().run.played, st().run.bets], [2, 1]);
    assert.equal(play(44).stake, 110);                          // the stake did not change on the skip
});

test('a bet that was not placed ends the run and keeps the loss step', () => {
    const { play, st } = setup();
    play(41, { drawn: true });                                  // step 1 lost
    play(42, { place: false });
    assert.deepEqual([st().history[0].result, st().history[0].collected, st().history[0].profit], ['STOPPED', 200, 0]);
    assert.equal(st().doublings, 1);
    assert.equal(play(43).stake, 200);
});

test('manual window: the run lasts the chosen number of draws', () => {
    const { play, st } = setup({ windowMode: 'manual', manualDraws: 3 });
    [41, 42, 43].forEach(id => play(id));
    assert.deepEqual([st().history[0].result, st().history[0].length, st().history[0].windowMode], ['COMPLETE', 3, 'manual']);
});

test('settled draws are never replayed as new bets', () => {
    const { s } = setup();
    assert.equal(rollover.decide(s, 40, { betzeroSinglePick: [NUMBER] }, []), null);
    assert.equal(rollover.decide(s, 12, { betzeroSinglePick: [NUMBER] }, []), null);
});

test('settings are validated; the old doubling limit becomes loss steps', () => {
    assert.throws(() => rollover.normalize({ enabled: true, baseStake: 0 }), /base stake/);
    assert.throws(() => rollover.normalize({ baseStake: 100, lossSteps: 21 }), /loss steps/);
    assert.throws(() => rollover.normalize({ baseStake: 100, recoveryMultiplier: 1 }), /greater than 1/);
    assert.throws(() => rollover.normalize({ baseStake: 100, windowMode: 'sometimes' }), /window mode/);
    assert.throws(() => rollover.normalize({ baseStake: 100, windowMode: 'manual', manualDraws: 0 }), /1 to 100/);
    assert.throws(() => rollover.normalize({ baseStake: 50000, lossSteps: 20, recoveryMultiplier: 10 }), /supported stake range/);
    assert.equal(rollover.normalize({ baseStake: 100, maxDoublings: 5 }).lossSteps, 6);
    const saved = { config: { rollover: { enabled: true, baseStake: 100, maxDoublings: 2 } } };
    assert.equal(rollover.config(saved).lossSteps, 3);
    assert.equal(saved.config.rollover.maxDoublings, undefined);
});

test('dashboard: save, start with only the rollover, status and activity rows', () => {
    const control = require('./automation-control');
    const games = ['betzero', 'bet49', 'rainbow', 'hilo', 'totalColor', 'totalColor1'];
    const s = { config: { initialStakes: {}, maxSteps: {}, enabledGames: {}, gapEntry: {} }, stats: { isHalted: true },
        martingaleState: {}, masterState: { step: 1 }, automationControl: { controller: 'website', revision: 1, executorAt: Date.now(), executorToken: '' } };
    const settings = { stakes: Object.fromEntries(games.map(g => [g, 0])), gameSteps: Object.fromEntries(games.map(g => [g, 0])), enabledGames: {},
        takeProfit: 0, stopLoss: 0, hiloMultiplier: 2, sniperSettings: {}, gapEntry: {}, rollover: { enabled: true, baseStake: 100, lossSteps: 8 } };
    const saved = control.command(s, { dashboardAction: 'save', revision: 1, settings }, false, []);
    assert.equal(saved.config.rollover, undefined);          // applied directly, not via the generic config copy
    assert.deepEqual(s.config.rollover, { ...rollover.normalize({ enabled: true, baseStake: 100, lossSteps: 8 }), logic: '' });
    assert.deepEqual(control.settings(s).rollover, s.config.rollover);
    assert.deepEqual(control.command(s, { dashboardAction: 'start', revision: 2 }, false, []), { config: { running: true } });
    assert.throws(() => control.command(s, { dashboardAction: 'save', revision: 3, settings: { ...settings, rollover: { enabled: true, baseStake: 0 } } }, false, []), /base stake/);
    s.stats = { isHalted: false, wins: 0, losses: 0 };
    const v = control.view(s).rollover;
    assert.equal(v.phase, 'WAITING'); assert.equal(v.odds, 1.1); assert.equal(v.nextStartStake, 100);
    control.record(s, 41, { games: [], stakes: {}, rollover: { number: 7, stake: 110 } }, {});
    assert.deepEqual(s.automationHistory[0].games, [{ game: 'betzeroSingle', unitStake: 110, stake: 110, selections: [7], result: 'PENDING' }]);
    control.settle(s, { drawId: '41', result: { balls: [1, 2, 3, 4, 5, 6] } });
    assert.equal(s.automationHistory[0].games[0].result, 'WIN');
});

// Recovery choice: multiplier (default), normal martingale, or accumulating profit.
// Martingale / accumulating size the next run so that collecting it pays back every lost run since
// the last collected one plus a base run's profit (accumulating: plus one base stake per loss).
test('recovery mode defaults to multiplier, and an unknown mode is refused', () => {
    assert.equal(rollover.normalize({ baseStake: 100 }).recoveryMode, 'multiplier');
    assert.equal(rollover.config({ config: { rollover: { enabled: true, baseStake: 100 } } }).recoveryMode, 'multiplier');
    assert.throws(() => rollover.normalize({ baseStake: 100, recoveryMode: 'double' }), /recovery mode/);
    // The multiplier range check does not apply to the other modes.
    assert.equal(rollover.normalize({ baseStake: 50000, lossSteps: 20, recoveryMultiplier: 10, recoveryMode: 'martingale' }).recoveryMode, 'martingale');
});

for (const [mode, extra] of [['martingale', 0], ['accumulating', 100]]) {
    test(`${mode} recovery: the smallest start stake whose collected run covers the losses`, () => {
        const { play, st } = setup({ recoveryMode: mode, windowMode: 'manual', manualDraws: 5, lossSteps: 4 });
        const baseProfit = rollover.collect(100, 5) - 100;                  // 60.6
        assert.equal(play(41, { drawn: true }).stake, 100);
        assert.equal(st().recoveryLosses, 100);
        const second = play(42, { drawn: true }).stake;
        const need1 = 100 + baseProfit + extra;
        assert.ok(rollover.collect(second, 5) - second >= need1);
        assert.ok(rollover.collect(second - 1, 5) - (second - 1) < need1);
        assert.match(st().reason, mode === 'martingale' ? /normal martingale stake/ : /accumulating profit stake/);
        // Step 3 covers both lost runs, then collecting returns to the base.
        const third = play(43).stake;
        assert.ok(rollover.collect(third, 5) - third >= 100 + second + baseProfit + 2 * extra);
        [44, 45, 46, 47].forEach(id => play(id));
        assert.equal(st().history[0].result, 'COMPLETE');
        assert.ok(st().profit >= baseProfit + 2 * extra - 0.001);          // everything lost came back
        assert.deepEqual([st().doublings, st().recoveryLosses], [0, 0]);
        assert.equal(play(48).stake, 100);
    });
}

test('changing the recovery mode starts over from step 1', () => {
    const { s, play, st } = setup({ recoveryMode: 'martingale' });
    play(41, { drawn: true });
    assert.equal(st().doublings, 1);
    rollover.configure(s, rollover.normalize({ enabled: true, baseStake: 100, lossSteps: 3, recoveryMode: 'accumulating' }));
    assert.deepEqual([st().doublings, st().recoveryLosses], [0, 0]);
});

test('view: martingale needs a window length to price the next run', () => {
    const cfg = { baseStake: 100, recoveryMultiplier: 2, recoveryMode: 'martingale' };
    assert.equal(rollover.startStake(cfg, { doublings: 0 }, null), 100);   // step 1 is always the base
    assert.equal(rollover.startStake(cfg, { doublings: 1, recoveryLosses: 100 }, null), null);
    assert.equal(rollover.startStake({ ...cfg, recoveryMode: 'multiplier' }, { doublings: 2 }, null), 400);
});

test('settled rollover bets are counted won / lost, and old states are seeded from their runs', () => {
    const { play, st } = setup();
    play(41); play(42); play(43, { drawn: true });            // 2 wins, then a loss
    play(44, { number: null });                                // no pick: not a bet
    assert.deepEqual([st().betWins, st().betLosses], [2, 1]);
    assert.deepEqual(rollover.view({ config: { rollover: rollover.config({ config: { rollover: { enabled: true, baseStake: 100 } } }) }, rollover: st() }).betWins, 2);
    // A state saved before the counters: 1 collected run of 5 bets, 1 lost run of 3 bets, 2 bets into the current run.
    const old = { history: [{ result: 'COMPLETE', bets: 5 }, { result: 'LOST', bets: 3 }, { result: 'STOPPED', bets: 1 }], run: { bets: 2 } };
    assert.deepEqual(rollover.betCounts(old), { wins: 5 + 2 + 1 + 2, losses: 1 });
    assert.equal(old.betWins, undefined);                      // counting does not change the state
});

test('Follow the auto tip: a skipped draw starts no run, and inside a run it counts with the stake held', () => {
    const { play, st } = setup();
    assert.equal(play(41, { tipSkip: 'chosen' }), null, 'no run starts while the tip says WAIT');
    assert.equal(st().phase, 'WAITING');
    assert.match(st().reason, /auto tip to say PLAY/);
    assert.equal(play(42).stake, 100, 'the tip says PLAY: the run starts');
    assert.equal(play(43, { tipSkip: 'wait' }), null, 'WAIT draws only, the tip says PLAY: no bet');
    assert.equal(st().run.played, 2, 'the skipped draw counts toward the run');
    assert.equal(st().run.bets, 1);
    assert.equal(play(44).stake, 110, 'the stake was held through the skip');
});

test('rollover follows its own BetZero Single tip: PLAY for chosen and all, WAIT for wait', () => {
    const tipFollow = require('./tip-follow');
    const play = { betzeroSingle: { call: 'PLAY', score: 2, why: [] } }, wait = { betzeroSingle: { call: 'WAIT', score: 0, why: [] } };
    assert.equal(tipFollow.rolloverAllows('off', null), true);
    assert.equal(tipFollow.rolloverAllows('chosen', play), true);
    assert.equal(tipFollow.rolloverAllows('all', wait), false);
    assert.equal(tipFollow.rolloverAllows('wait', wait), true);
    assert.equal(tipFollow.rolloverAllows('wait', play), false);
    assert.equal(tipFollow.rolloverAllows('chosen', {}), false, 'no saved call: no bet');
});

// Its own logic (extension 4.5): the number and the run length come from that logic, not the live prediction.
test('plays one chosen logic, sized from that logic\'s own wins, and settles on its number', () => {
    const { single } = require('./logic-play'), tracker = require('./logic-tracker');
    // Learning picks 9 on every draw. 9 comes out every fourth draw; the live pick 7 every fifth.
    const picks = tracker.KEYS.map(k => k === 'betzeroSingle:LEARNED' ? '9' : '').join('|'), balls = id => id % 4 ? OTHER : [9, 1, 2, 3, 4, 5];
    const rec = id => ({ drawId: String(id), predicted: { betzeroSingle: 7 }, result: { balls: balls(id), betzeroSingle: id % 5 ? 'WIN' : 'LOSS' } });
    const state = { draws: Array.from({ length: 44 }, (_, i) => [i + 1, picks, null]) }, live = { betzeroSinglePick: 7, bet49Pick: [3] };
    const records = Array.from({ length: 40 }, (_, i) => rec(i + 1)).reverse(), s = { config: { rollover: rollover.normalize({ enabled: true, baseStake: 100, logic: 'LEARNED' }) } };
    const mine = () => single.records(records, 'LEARNED', state);
    assert.equal(single.records(records, '', state), records); assert.equal(single.pred(live, '', state, 41), live);
    assert.deepEqual(single.pred(live, 'LEARNED', state, 41), { ...live, betzeroSinglePick: 9 });
    assert.equal(single.pred(live, 'LEARNED', state, 99).betzeroSinglePick, 'SKIP', 'no pick for a draw it has none for');
    rollover.observe(s, mine());
    assert.deepEqual([rollover.view(s).estimate.length, rollover.windowLength(records, 40).length], [4, 5]);
    for (const [id, stake] of [[41, 100], [42, 110], [43, 121], [44, 133]]) {
        const bet = rollover.decide(s, id, single.pred(live, 'LEARNED', state, id), mine());
        assert.deepEqual(bet, { number: 9, stake });
        rollover.placed(s, id, bet.number, bet.stake); records.unshift(rec(id)); rollover.observe(s, mine());
    }
    assert.deepEqual([rollover.state(s).lost, rollover.state(s).history[0].number], [1, 9], '9 came out in draw 44');
});
test('the chosen logic is checked, kept when an older page does not send it, and changing it starts over', () => {
    assert.equal(rollover.normalize({ logic: 'FAST_STAY' }).logic, '', 'not a logic of BetZero Single');
    const old = rollover.normalize({ enabled: true, baseStake: 100, lossSteps: 3 });
    assert.ok(!('logic' in old));
    const { s, play, st } = setup({ logic: 'LEARNED' });
    play(41);
    rollover.configure(s, old);
    assert.deepEqual([rollover.config(s).logic, st().phase], ['LEARNED', 'PLAYING']);
    rollover.configure(s, { ...old, logic: '' });
    assert.deepEqual([rollover.config(s).logic, st().phase, st().run], ['', 'WAITING', null]);
    const source = require('fs').readFileSync(require('path').join(__dirname, 'bot.js'), 'utf8');
    assert.match(source, /Object\.keys\(rolloverSettings\)\.some\(key => current\[key\] !== rolloverSettings\[key\]\)/, 'not in the middle of a run');
    assert.equal(source.split('betzeroRollover.observe(session, predictionLog)').length, 1);
});
// Play normally (extension 4.5): a run of one draw, so a win goes back to the base stake and a loss multiplies the next one.
test('play normally: the base stake every draw, multiplied by the chosen number after each loss', () => {
    const { s, play, st } = setup({ windowMode: 'manual', manualDraws: 1, recoveryMultiplier: 10, lossSteps: 3 });
    const stake = (id, opts) => play(id, opts)?.stake;
    assert.deepEqual([stake(41), stake(42), stake(43, { drawn: true }), stake(44, { drawn: true }), stake(45), stake(46)], [100, 100, 100, 1000, 10000, 100]);
    assert.equal(stake(47, { drawn: true }), 100);
    // A draw without a pick, or one the tip skips, places no bet and keeps the step.
    assert.deepEqual([stake(48, { number: null }), stake(49, { tipSkip: 'play' }), stake(50, { drawn: true }), st().phase], [undefined, undefined, 1000, 'WAITING']);
    assert.equal(stake(51, { place: false }), 10000, 'not placed');
    assert.equal(stake(52, { drawn: true }), 10000, 'an unplaced bet keeps the step');
    assert.deepEqual([st().phase, play(53)], ['PAUSED', null], 'the last loss step pauses');
    assert.match(rollover.view(s).reason, /all 3 loss steps/);
});
test('the bot plays the chosen logic: number, run length and nothing else changed', () => {
    const source = require('fs').readFileSync(require('path').join(__dirname, 'bot.js'), 'utf8'), tracker = require('./logic-tracker');
    const lines = source.match(/^const rollover(Logic|Pred|Records) = .*$/gm);
    assert.equal(lines.length, 3);
    const logicState = { draws: [[7, tracker.KEYS.map(k => k === 'betzeroSingle:LEARNED' ? '9' : '').join('|'), null]] };
    const predictionLog = [{ drawId: '7', result: { balls: [9, 1, 2, 3, 4, 5], betzeroSingle: 'WIN' } }, { drawId: '8' }];
    const bot = new Function('betzeroRollover', 'logicPlay', 'logicState', 'predictionLog', `${lines.join('\n')}; return { rolloverPred, rolloverRecords };`)(rollover, require('./logic-play'), logicState, predictionLog);
    const s = logic => ({ config: { rollover: rollover.normalize({ enabled: true, baseStake: 100, logic }) } }), pred = { betzeroSinglePick: 7, u4: 1 };
    assert.deepEqual([bot.rolloverPred(s('LEARNED'), pred, 7), bot.rolloverPred(s(''), pred, 7)], [{ betzeroSinglePick: 9, u4: 1 }, pred]);
    assert.deepEqual(bot.rolloverRecords(s('LEARNED')).map(r => r.result?.betzeroSingle), ['LOSS', undefined]);
    assert.equal(bot.rolloverRecords(s('')), predictionLog);
    assert.equal(predictionLog[0].result.betzeroSingle, 'WIN', 'the saved records are not touched');
});

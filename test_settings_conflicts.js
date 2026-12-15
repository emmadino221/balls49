'use strict';
// Settings that cannot work together are refused on every save, website or extension.
const assert = require('assert');
const control = require('./automation-control');
const { conflict } = control;
const base = { gapEntry: {}, shadowMode: false, cbMaxLosses: 0, cbCooldown: 0, bzRbRollover: false, hiloRollover: false, tc3Rollover: false, enabledGames: {}, rollover: { enabled: false } };
const check = extra => conflict({ ...base, ...extra });

assert.equal(check({}), null, 'defaults are fine');
for (const flag of ['shadowMode', 'bzRbRollover', 'hiloRollover', 'tc3Rollover'])
    assert.match(check({ gapEntry: { betzero: { enabled: true } }, [flag]: true, cbMaxLosses: 3 }) || '', /Gap playing windows/, `gap windows + ${flag}`);
assert.equal(check({ gapEntry: { betzero: { enabled: true } } }), null, 'gap windows alone are fine');
assert.match(check({ shadowMode: true }), /Shadow mode needs/);
assert.equal(check({ shadowMode: true, cbMaxLosses: 3 }), null, 'shadow with circuit-breaker losses');
assert.match(check({ cbMaxLosses: 3 }), /Cooldown draws/);
assert.equal(check({ cbMaxLosses: 3, cbCooldown: 5 }), null);
// Since 7cb3e3a the rollover plays the BetZero Single pick, not the Bet49 number, so the two can run together.
assert.equal(check({ enabledGames: { bet49: true }, rollover: { enabled: true } }), null, 'Bet49 with the BZ Single Rollover');
assert.equal(check({ enabledGames: { bet49: true } }), null);
assert.equal(check({ rollover: { enabled: true } }), null);

// The extension's save path runs the same check, merged with what is already saved.
const session = () => ({ stats: { isHalted: true }, martingaleState: {}, config: { enabledGames: { bet49: true }, rollover: { enabled: false, baseStake: 0, lossSteps: 4 } }, automationControl: { revision: 3 } });
let s = session();
assert.equal(control.command(s, { revision: 3, rollover: { enabled: true, baseStake: 100, lossSteps: 4 } }), null, 'popup turns on BZ Single while Bet49 is saved on');
s = session(); s.config.gapEntry = { betzero: { enabled: true } };
assert.throws(() => control.command(s, { revision: 3, bzRbRollover: true }), /Gap playing windows/, 'popup cannot add a rollover under gap windows');
assert.throws(() => control.command(s, { revision: 3, shadowMode: true }), /Gap playing windows|Shadow mode needs/);
s = session();
assert.throws(() => control.command(s, { revision: 3, cbMaxLosses: 4 }), /Cooldown draws/);
assert.equal(control.command(s, { revision: 3, cbMaxLosses: 4, cbCooldown: 10 }), null);
assert.equal(control.command(s, { running: true }), null, 'start/stop is never blocked by settings checks');
// Follow best against luck sets its own stakes and picks the game, so it refuses settings that do either.
assert.equal(check({ followBestLuck: true }), null, 'Follow best against luck alone');
assert.equal(check({ followBestLuck: true, cbMaxLosses: 3, cbCooldown: 5 }), null, 'with the circuit breaker');
for (const extra of [{ bzRbRollover: true }, { hiloRollover: true }, { tc3Rollover: true }, { shadowMode: true, cbMaxLosses: 3 }, { weightedStaking: true },
    { gapEntry: { betzero: { enabled: true } } }, { tipFollow: 'all' }, { rollover: { enabled: true } }, { accumulatingProfit: { hilo: true } }])
    assert.match(check({ followBestLuck: true, ...extra }) || '', /Follow best against luck sets its own stakes/, JSON.stringify(extra));
assert.match(check({ followBestLuck: true, hiloRollover: true, shadowMode: true, cbMaxLosses: 3 }), /Turn off the High \/ Low rollover, Shadow mode,/);
s = session();
assert.throws(() => control.command(s, { revision: 3, followBestLuck: true, bzRbRollover: true }), /Follow best against luck/, 'popup cannot turn it on with a rollover');
s = session(); s.config.hiloRollover = true;
assert.throws(() => control.command(s, { revision: 3, followBestLuck: true }), /High \/ Low rollover/, 'nor under a saved rollover');
console.log('settings conflict tests passed');

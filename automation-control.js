"use strict";
const accumulatingProfit = require('./accumulating-profit');
const strategy = require('./automation-strategy');
const gapEntry = require('./automation-gap-entry');
const tipFollow = require('./tip-follow');
const logicFilter = require('./logic-filter');
const winFollow = require('./win-follow');
const warningPause = require('./warning-pause');
const logicPlay = require('./logic-play');
const rollover = require('./betzero-rollover');
const { getTotalColorOutcome } = require('./total-color');
const { presetSessionBusy } = require('./preset-history');
const aliases = { u4: 'betzero', bet49: 'bet49', color: 'rainbow', sum: 'hilo', totalColor: 'totalColor', totalColor1: 'totalColor1' };
const fail = message => Object.assign(new Error(message), { status: 409 });
function state(s) { return s.automationControl ||= { controller: 'extension', revision: 0, executorAt: 0, executorToken: '' }; }
function stop(s, reason = 'Stopped by user') { s.stats.isHalted = true; s.stats.haltReason = reason; if (!s.betExecutionClaim) s.pendingBetPayload = null; s.failedBetRecovery = null; }
function guard(s) { const c = state(s); if (c.controller === 'website' && !s.stats.isHalted && Date.now() - c.executorAt > 15000) stop(s, 'Extension connection expired. Reconnect your betting site, then start again.'); }
function heartbeat(s, token, runtimeStartedAt = null) {
 const c = state(s), now = Date.now();
 if (/^[a-f0-9]{32}$/.test(token) && (!c.executorToken || c.executorToken === token || now - c.executorAt > 15000)) {
  c.executorToken = token; c.executorAt = now;
  // Read-only overlay telemetry; never used by execution or staking decisions.
  const start = runtimeStartedAt === null ? NaN : Number(runtimeStartedAt);
  c.runtimeStartedAt = Number.isSafeInteger(start) && start >= 0 && start <= now + 60000
   ? (start && start < (c.resetAt || 0) ? 0 : start) : null;
 }
}
function settings(s) {
 const out = { stakes: {}, gameSteps: {}, enabledGames: {} };
 for (const [key, name] of Object.entries(aliases)) { out.stakes[name] = s.config.initialStakes[key]; out.gameSteps[name] = s.config.maxSteps[key]; out.enabledGames[name] = !!s.config.enabledGames[key]; }
 for (const key of ['takeProfit','stopLoss','hiloMultiplier','tc1ProfitMode','bet49ProfitMode','flatBetting','unifiedMode','gapEntry','sniperSettings','summaryModelMarkets','summaryModelTargets','optimizerGate','optimizerLossPlay','tipFollow','bzRbRollover','hiloRollover','tc3Rollover','tc3RolloverTarget','cbMaxLosses','cbCooldown','shadowMode','weightedStaking','followBestLuck']) out[key] = s.config[key];
 out.followBestLuck = s.config.followBestLuck === true;
 out.tipPause = s.config.tipPause === true;
 out.warningPause = s.config.warningPause === true;
 out.winFollow = winFollow.normalize(s.config.winFollow);
 out.lossFollow = winFollow.normalizeLosses(s.config.lossFollow);
 out.logicPlay = logicPlay.of(s.config);
 out.logicFilter = logicFilter.normalize(s.config.logicFilter); out.logicFilterV = 4;
 out.accumulatingProfit = accumulatingProfit.normalize(s.config.accumulatingProfit);
 out.rollover = { ...rollover.config(s) };
 return out;
}
// Follow best against luck: the shared shortfall, the game chosen for the next draw and the last one.
function bestLuckView(s) {
 if (s.config.followBestLuck !== true) return null;
 const b = s.bestLuck || {}, name = key => key ? aliases[key] || key : null;
 return { deficit: b.deficit || 0, lossesInARow: Math.max(0, (b.step || 1) - 1), next: name(b.pending?.key), nextStake: b.pending?.stake || 0, last: name(b.lastKey), note: b.note || null };
}
function view(s) { guard(s); const c = state(s); return { warningFrom: warningPause.FROM, journalRuns: require('./trading-runs').pending(s), rollover: rollover.view(s), gapEntry: gapEntry.view(s), suggestionStrategy: s.config.suggestionStrategy || null, controller: c.controller, revision: c.revision, resetAt: c.resetAt || null, runtimeStartedAt: c.runtimeStartedAt != null && c.runtimeStartedAt < (c.resetAt || 0) ? 0 : c.runtimeStartedAt ?? null, online: Date.now() - c.executorAt < 15000, ownerPaused: !!s.ownerHold, lastSeen: c.executorAt || null, running: !s.stats.isHalted, reason: s.stats.haltReason || (s.lastBetDetails ? 'Waiting for settlement' : s.pendingBetPayload ? 'Bet queued' : 'Waiting for next eligible draw'), settings: settings(s), busy: presetSessionBusy(s) || strategy.recovery(s), balanceAt: s.stats.balanceAt || null, liveBalance: s.stats.balanceAt ? s.stats.liveAccountBalance : null, virtualBalance: s.stats.virtualBalance, profit: s.stats.totalReturned, settledDraws: s.stats.settledDraws || 0, currentLossStreak: s.stats.currentLossStreak || 0, maxLossStreak: s.stats.maxLossStreak || 0, wins: s.stats.wins, losses: s.stats.losses, steps: Object.fromEntries(Object.entries(s.martingaleState).map(([key,value]) => [aliases[key] || key, (s.config.unifiedMode ? s.masterState.step : value.localStep)])), bestLuck: bestLuckView(s), history: s.automationHistory || [] }; }
// Settings that cannot work together. Checked on every save, from the website or the extension,
// so neither can store a combination that silently stops a game or makes two bets cancel out.
// c: { gapEntry, shadowMode, cbMaxLosses, cbCooldown, bzRbRollover, hiloRollover, tc3Rollover, enabledGames, rollover, followBestLuck }
function conflict(c) {
 const accumulated = Object.values(accumulatingProfit.normalize(c.accumulatingProfit)).some(Boolean);
 // Follow best against luck sets the stake itself (one shared recovery across markets) and picks
 // the market every draw, so settings that change the stake or decide when to bet cannot join it.
 if (c.followBestLuck === true) {
  const clash = [[accumulated, 'accumulating profit'], [c.weightedStaking, 'weighted staking'], [c.bzRbRollover, 'the BetZero / Rainbow rollover'], [c.hiloRollover, 'the High / Low rollover'], [c.tc3Rollover, 'the 3-way rollover'], [c.shadowMode, 'Shadow mode'], [Object.values(c.gapEntry || {}).some(v => v?.enabled), 'gap playing windows'], [tipFollow.isOn(c.tipFollow), 'Follow the auto tip'], [c.rollover?.enabled, 'the BetZero Single rollover']].filter(([on]) => on).map(([, name]) => name);
  if (clash.length) return `Follow best against luck sets its own stakes and picks the game each draw. Turn off ${clash.join(', ')}, or turn off Follow best against luck.`;
 }
 if (accumulated && (c.flatBetting || c.weightedStaking || c.bzRbRollover || (c.accumulatingProfit?.hilo && c.hiloRollover))) return 'Accumulating profit requires ordinary recovery: turn off flat betting, weighted staking and the affected market rollover.';
 const gap = Object.values(c.gapEntry || {}).some(v => v?.enabled);
 if (gap && (c.shadowMode || c.bzRbRollover || c.hiloRollover || c.tc3Rollover)) return 'Gap playing windows cannot be used with Shadow mode or the BetZero / Rainbow, High / Low or 3-way rollovers: a game with gap windows would never play. Turn those off, or turn gap windows off.';
 if (tipFollow.isOn(c.tipFollow) && Object.values(c.optimizerGate || {}).some(v => v === true)) return 'Follow the auto tip and AI Optimize entry both decide when to bet. Untick AI Optimize entry on every game, or set Follow the auto tip to Off.';
 if (tipFollow.isOn(c.tipFollow) && gap) return 'Follow the auto tip and gap playing windows both decide when to bet. Turn gap windows off, or set Follow the auto tip to Off.';
 if (winFollow.both(c.winFollow, c.lossFollow)) return 'Follow wins and Follow losses cannot both be on for the same game. Untick one of them on that game.';
 if (c.tipPause === true && tipFollow.isOn(c.tipFollow) && winFollow.anyOn(c.lossFollow)) return 'Follow losses starts after losses in a row, and Pause at the usual losses stops there, so a game could never bet. Untick one of them.';
 if (c.warningPause === true) { const stuck = warningPause.neverBets(c); if (stuck) return stuck; }
 if (winFollow.neverBets(c.winFollow, c.sniperSettings)) return 'Follow wins and Sniper cannot work together on the same game here: Follow wins stops before the losing step Sniper waits for, so the game would never bet. Untick one of them on that game.';
 if (c.shadowMode && !(Number(c.cbMaxLosses) > 0)) return 'Shadow mode needs Circuit-breaker losses above 0: it starts after that many losses in a row, so with 0 it never starts.';
 if (Number(c.cbMaxLosses) > 0 && !c.shadowMode && !(Number(c.cbCooldown) > 0)) return 'The circuit breaker needs Cooldown draws above 0 (or Shadow mode on): with 0 cooldown draws it never pauses anything.';
 return null;
}
function normalize(input) {
 // Total Color 2-way and Unified are retired. The dashboard sends back whatever settings()
 // returned, including an old enabled flag the page has no control for, so a save switches
 // them off rather than refusing (which left no way to clear them).
 input = { ...input, unifiedMode: false, enabledGames: { ...(input.enabledGames || {}), totalColor2: false } };
 const out = {};
 for (const [field,max] of [['stakes',50000],['gameSteps',1000]]) { out[field] = {}; for (const key of Object.values(aliases)) { const n = Number(input[field]?.[key]); if (!Number.isSafeInteger(n) || n < 0 || n > max) throw fail(`Invalid ${field} for ${key}.`); out[field][key] = n; } }
 out.enabledGames = {}; for (const key of Object.values(aliases)) out.enabledGames[key] = input.enabledGames?.[key] === true;
 for (const [field,min,max] of [['takeProfit',0,10000000],['stopLoss',-10000000,0],['cbMaxLosses',0,50],['cbCooldown',0,300],['tc3RolloverTarget',2,10]]) { const n = Number(input[field] ?? (field === 'tc3RolloverTarget' ? 3 : 0)); if (!Number.isSafeInteger(n) || n < min || n > max) throw fail(`Invalid ${field}.`); out[field] = n; }
 out.hiloMultiplier = Number(input.hiloMultiplier); if (![1.4,2].includes(out.hiloMultiplier)) throw fail('Choose a supported High/Low multiplier.');
 out.accumulatingProfit = accumulatingProfit.normalize(input.accumulatingProfit);
 out.tc1ProfitMode = input.tc1ProfitMode === 'accumulating' ? 'accumulating' : 'fixed';
 out.bet49ProfitMode = input.bet49ProfitMode === 'accumulating' ? 'accumulating' : 'fixed';
 for (const key of ['flatBetting','unifiedMode','bzRbRollover','hiloRollover','tc3Rollover','shadowMode','weightedStaking','followBestLuck']) out[key] = input[key] === true;
 out.sniperSettings = {};
 for (const key of [...Object.values(aliases),'unified']) { const v = input.sniperSettings?.[key] || {}; const step = Number(v.step || 0), resetLosses = Number(v.resetLosses || 0); if (!Number.isInteger(step) || step < 0 || step > 10 || !Number.isInteger(resetLosses) || resetLosses < 0 || resetLosses > 50 || (v.enabled && (!step || !resetLosses))) throw fail('Sniper needs step 1-10 and reset losses 1-50.'); out.sniperSettings[key] = { enabled: v.enabled === true, step, resetLosses }; }
 out.gapEntry = gapEntry.normalize(input.gapEntry);
 if (Object.values(out.gapEntry).some(v => v.enabled && v.policy !== 'CONTINUOUS_GAP_WINDOWS_V2')) throw fail('Review and confirm continuous gap windows on the updated website before saving.');
 out.rollover = rollover.normalize(input.rollover || {});
 if (input.tipFollow !== undefined && !tipFollow.MODES.includes(input.tipFollow)) throw fail('Choose Off, Chosen games, All games, WAIT draws only or PLAY and WAIT draws for Follow the auto tip.');
 out.tipFollow = tipFollow.normalizeMode(input.tipFollow);
 // Left out when an older page did not send it, so the saved choice is kept.
 if (input.tipPause !== undefined) out.tipPause = input.tipPause === true;
 if (input.winFollow !== undefined) out.winFollow = winFollow.normalize(input.winFollow);
 if (input.lossFollow !== undefined) out.lossFollow = winFollow.normalizeLosses(input.lossFollow);
 // Left out when the page did not send it, so the saved logics are kept.
 if (input.logicFilter !== undefined) out.logicFilter = logicFilter.normalize(input.logicFilter);
 out.optimizerGate = require('./prediction-optimizer').normalizeGate(input.optimizerGate);
 const problem = conflict(out); if (problem) throw fail(problem);
 out.summaryModelMarkets = {}; out.summaryModelTargets = {};
 for (const key of ['u4','color','sum','totalColor']) { out.summaryModelMarkets[key] = input.summaryModelMarkets?.[key] === true; out.summaryModelTargets[key] = input.summaryModelTargets?.[key] === 'HOLD' ? 'HOLD' : 'ENTER'; }
 out.optimizerLossPlay = require('./prediction-optimizer').normalizeLossPlay(input.optimizerLossPlay);
 return out;
}
// A placed bet the bot is still waiting on (or a bet slip being confirmed).
function unsettled(s) { return Boolean(s.pendingBetPayload || s.betExecutionClaim || s.lastBetDetails || s.failedBetRecovery || s.balanceVerification?.pendingWinSync); }
function command(s, cfg, busy, records = [], older = null) {
 // A checkbox change takes effect next cycle; do not let other modes override a frozen recovery.
 const requested = cfg.dashboardAction === 'save' ? (cfg.settings || {}) : cfg;
 const activeAccumulation = Object.fromEntries(Object.entries({ u4: 'betzero', color: 'rainbow', sum: 'hilo' }).map(([key, market]) => [market, !!s.martingaleState[key]?.accumulatingCycle]));
 if (Object.values(activeAccumulation).some(Boolean) && ['flatBetting','weightedStaking','bzRbRollover','hiloRollover'].some(key => requested[key] === true)) {
   const problem = conflict({ ...s.config, ...requested, accumulatingProfit: activeAccumulation });
   if (problem) throw fail('Finish or explicitly reset the accumulating-profit recovery before changing to that staking mode.');
 }

 const c = state(s), action = cfg.dashboardAction;
 if (!action) {
  // From the extension. Under website control it may only stop. Under extension control its
  // saves get the same conflicting-settings check as a website save.
  if (c.controller === 'website') { if (cfg.running === false) { stop(s); c.revision++; return { done: true }; } throw fail('Website controls this session. Stop or switch back to extension control first.'); }
  if (cfg.running === true && cfg.manualSave !== true && strategy.needsSaving(s)) throw fail('Your suggested plan needs saving again before it can run. Open More, preview it and press Save this plan. To play your own settings instead, press Save settings.');
  if (Object.keys(cfg).some(key => key !== 'running' && key !== 'revision')) {
   const pick = key => cfg[key] !== undefined ? cfg[key] : s.config[key];
   const problem = conflict({ accumulatingProfit: pick('accumulatingProfit'), flatBetting: pick('flatBetting'), weightedStaking: pick('weightedStaking'), gapEntry: cfg.gapEntry !== undefined ? gapEntry.normalize(cfg.gapEntry) : s.config.gapEntry, shadowMode: pick('shadowMode'), cbMaxLosses: pick('cbMaxLosses'), cbCooldown: pick('cbCooldown'),
    bzRbRollover: pick('bzRbRollover'), hiloRollover: pick('hiloRollover'), tc3Rollover: pick('tc3Rollover'), followBestLuck: pick('followBestLuck'),
    enabledGames: { bet49: cfg.enabledGames?.bet49 !== undefined ? cfg.enabledGames.bet49 === true : !!s.config.enabledGames?.bet49 },
    rollover: cfg.rollover !== undefined ? rollover.normalize(cfg.rollover) : rollover.config(s),
    warningPause: s.config.warningPause, tipFollow: pick('tipFollow'), tipPause: pick('tipPause'), winFollow: { ...(s.config.winFollow || {}), ...(cfg.winFollow || {}) }, lossFollow: { ...(s.config.lossFollow || {}), ...(cfg.lossFollow || {}) }, sniperSettings: { ...(s.config.sniperSettings || {}), ...(cfg.sniperSettings || {}) }, optimizerGate: cfg.optimizerGate !== undefined ? { ...(s.config.optimizerGate || {}), ...cfg.optimizerGate } : s.config.optimizerGate });
   if (problem) throw fail(problem);
  }
  return null;
 }
 // A switch of its own: it takes effect at once, from either screen, also while running, and leaves a suggested plan in place.
 if (action === 'warning-pause') {
  const on = cfg.settings?.on === true, stuck = on && warningPause.neverBets(strategy.enabled(s) ? { plans: s.config.suggestionStrategy.plans } : s.config);
  if (stuck) throw fail(stuck);
  s.config.warningPause = on;
  return { done: true, result: { warningPause: on } };
 }
 if (action === 'stop') { stop(s); c.revision++; return { done: true }; }
 if (action === 'extension') { stop(s); if (s.config.suggestionStrategy) s.config.suggestionStrategy.needsReview = true; c.controller = 'extension'; c.revision++; return { done: true }; }
 if (cfg.revision !== c.revision) throw fail('Settings changed. Refresh the dashboard before continuing.');
 if (action === 'website') { stop(s); c.controller = 'website'; c.revision++; return { done: true }; }
 // Strategy plans may come from the extension while it is in control (each screen only offers
 // them while it is in control); start and save remain website-control actions.
 if (c.controller !== 'website' && !['strategy-preview', 'strategy-apply'].includes(action)) throw fail('Switch to website control first.');
 if (action === 'strategy-preview' || action === 'strategy-apply') {
  if (action === 'strategy-apply' && gapEntry.enabled(s)) throw fail('Disable gap entry in manual Settings before applying automatic suggestions.');
  const plan = strategy.preview(cfg.settings || {}, records, older);
  if (action === 'strategy-preview') return { done: true, result: { preview: plan } };
  if (!s.stats.isHalted || busy || strategy.recovery(s)) throw fail('Stop and finish recovery before applying a suggestion.');
  if (cfg.settings?.token !== plan.token) throw fail('History or settings changed. Preview the plan again.');
  if (plan.good === false && cfg.settings.accept !== true) throw fail('This plan did not do well in its test. Test it again, then tick the box to use it anyway.');
  const stuck = s.config.warningPause === true && warningPause.neverBets({ plans: plan.plans }); if (stuck) throw fail(stuck);
  strategy.install(s, plan); c.revision++;
  return { done: true };
 }
 if (action === 'start') { require('./owner-hold').assertCanStart(s); if (s.config.suggestionStrategy?.needsReview) throw fail('Review and reapply the strategy after resetting execution.'); if (Date.now() - c.executorAt > 10000) throw fail('Open your betting site with the updated extension connected first.'); if (s.betExecutionClaim || s.lastBetDetails) throw fail('Wait for the placed bet to settle.'); if (!rollover.enabled(s) && !Object.keys(aliases).some(k => s.config.enabledGames[k] && s.config.initialStakes[k] > 0)) throw fail('Enable a game or the rollover and save a stake first.'); c.revision++; return { config: { running: true } }; }
 // Saving needs automation stopped and no placed bet still waiting to settle. A game partway
 // through a recovery (step 2 and up) does not block it: that can only finish by playing, so
 // blocking it meant settings could never be saved without resetting. Progression is kept.
 if (action === 'save') { if (!s.stats.isHalted || unsettled(s)) throw fail('Stop automation and let the last placed bet settle before changing settings. Progression is preserved.'); const config = normalize(cfg.settings || {}); const stuck = s.config.warningPause === true && warningPause.neverBets(config); if (stuck) throw fail(stuck); if (strategy.recovery(s)) throw fail('Finish the suggested recovery before changing settings.'); gapEntry.configure(s, config.gapEntry, records); rollover.configure(s, config.rollover); delete config.rollover; delete s.config.suggestionStrategy; c.revision++; return { config: { ...config, running: false } }; }
 throw fail('Unknown dashboard action.');
}
function record(s, drawId, details, prediction) {
 const rows = details.games.map(key => {
  const selections = key === 'bet49' ? details.bet49Numbers : details.colorSelections?.[key] || prediction?.[aliases[key]];
  const count = key === 'bet49' ? selections.length : key === 'totalColor' ? details.colorSelections?.totalColor.length ?? 3 : key === 'totalColor2' ? details.colorSelections?.totalColor2.length ?? 2 : 1;
  return { game: aliases[key] || key, unitStake: details.stakes[key], stake: details.stakes[key] * count, selections, result: 'PENDING', ...(details.ownPicks?.[key] ? { own: true } : {}) };
 });
 if (details.rollover) rows.push({ game: 'betzeroSingle', unitStake: details.rollover.stake, stake: details.rollover.stake, selections: [details.rollover.number], result: 'PENDING' });
 s.automationHistory ||= []; s.automationHistory = [{ drawId: String(drawId), at: Date.now(), games: rows }, ...s.automationHistory.filter(r => r.drawId !== String(drawId))].slice(0,100);
}
function settle(s, record) {
 const row = s.automationHistory?.find(r => r.drawId === String(record.drawId)); if (!row) return;
 for (const game of row.games) {
  // A chosen logic's pick is the member's own: settled on the balls, not the shared result.
  // (tested: BetZero test bets placed before extension 3.2.)
  if (game.game === 'betzeroSingle' || (game.game === 'betzero' && (game.own || game.tested))) game.result = (game.selections || []).some(n => record.result.balls?.includes(n)) ? 'LOSS' : 'WIN';
  else if (game.game === 'bet49') game.result = (game.selections || []).some(n => record.result.balls?.includes(n)) ? 'WIN' : 'LOSS';
  else if (['totalColor','totalColor2'].includes(game.game) && Array.isArray(game.selections)) game.result = game.selections.includes(getTotalColorOutcome(record.result.balls)) ? 'WIN' : 'LOSS';
  else if (game.own) { const won = logicPlay.won(Object.keys(aliases).find(k => aliases[k] === game.game), game.selections, record.result.balls); game.result = won === null ? 'UNKNOWN' : won ? 'WIN' : 'LOSS'; }
  else game.result = record.result[game.game] || 'UNKNOWN';
 }
}
module.exports = { state, stop, guard, heartbeat, view, settings, command, record, settle, conflict };

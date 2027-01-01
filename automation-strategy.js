'use strict';

const { historySuggestions } = require('./site-content');
const crypto = require('crypto');
const Bet49Staking = require('./balls49-extension/bet49-staking');
const warningPause = require('./warning-pause');
const { testPlan } = require('./plan-test');
const games = { betzero: 'u4', bet49: 'bet49', rainbow: 'color', hilo: 'sum', totalColor: 'totalColor', totalColor1: 'totalColor1' };
const economics = { u4: [1.65, 1], bet49: [7.8, 1], color: [1.5, 1], sum: [2, 1], totalColor: [3.8, 3], totalColor2: [3.8, 2], totalColor1: [3.8, 1] };
const unifiedGames = ['u4', 'color', 'sum', 'totalColor'];
const fail = message => Object.assign(new Error(message), { status: 409 });
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fresh = () => ({ observed: 0, waiting: true, active: false, batch: 0, attempts: 0, deficit: 0 });
const riskFractions = { off: 1, low: 0.10, medium: 0.25, high: 0.50 };
function riskLevelFor(input) {
    const level = input.riskLevel ?? 'off';
    if (!Object.hasOwn(riskFractions, level)) throw fail('Choose Off, Low, Medium or High for the suggested risk budget.');
    if (level !== 'off' && input.capitalMode !== true) throw fail('Use Calculate from my capital for a suggested risk budget.');
    return level;
}
function budgetFor(capital, level) { return Math.floor(capital * riskFractions[level]); }
function warningThreshold(plan) { return plan.request.riskLevel && plan.request.riskLevel !== 'off' ? plan.sizingBudget : plan.reserve; }
function current(s) { return s.config.suggestionStrategy; }
// A plan runs under website and extension control. One saved before the extension could run plans has no
// `extension` mark: its lanes counted the manual bets' losses, so it must be saved again first.
function needsSaving(s) { const plan = current(s); return Boolean(plan && (plan.needsReview || (s.automationControl?.controller !== 'website' && !plan.extension))); }
function enabled(s) { return !needsSaving(s) && current(s); }
function warningOnly(s) {
    // enabled() can return false for review-paused sessions.
    const request = enabled(s)?.request;
    return request?.autoUpdate === true && request?.riskWarningOnly === true;
}
// Ignore changing history timestamps when deciding whether a new setup exists.
function setupHash(plan) { return hash({ plans: plan.plans, reserve: plan.reserve, riskLevel: plan.request.riskLevel || 'off', threshold: warningThreshold(plan) }); }
function recovery(s) { return !current(s)?.needsReview && Object.values(current(s)?.lanes || {}).some(l => l.deficit > 0 || l.attempts > 0); }

function reserve(key, base, steps, bet49ProfitMode = 'fixed') {
    const choices = key === 'unified' ? unifiedGames : [games[key]];
    let lost = 0;
    for (let i = 0; i < steps; i++) {
        let cost = 0;
        for (const k of choices) {
            const [odds, count] = economics[k];
            const stake = k === 'bet49' ? Bet49Staking.nextStake(base, lost, i, bet49ProfitMode) : i ? Math.ceil((lost + base * (odds - count)) / (odds - count)) : base;
            if (!stake) return Infinity;
            if (stake > 50000) return Infinity;
            cost = Math.max(cost, stake * count);
        }
        lost += cost;
    }
    return lost;
}

const WINDOWS = [50, 100, 200, 500, 1000];
// Why this game's plan cannot be saved, and which draw windows do give one now.
function notEligible(key, market, window, records) {
    const rule = market.gameplay, span = `the last ${window.toLocaleString('en-GB')} draws`;
    const why = rule.status === 'weaker'
        ? `the plan from ${span} won less often than playing every pick (${rule.validation.winRate}% against ${rule.baseline.winRate}%), so it is not eligible`
        : `${span} do not have enough played examples for an eligible plan`;
    const others = WINDOWS.filter(size => size !== window && historySuggestions(records, size).markets.find(m => m.key === key).gameplay.status === 'candidate').map(size => size.toLocaleString('en-GB'));
    const list = others.length > 1 ? `${others.slice(0, -1).join(', ')} or ${others.at(-1)}` : others[0];
    return `${market.name}: ${why}. ${others.length ? `It has an eligible plan now from the last ${list} draws. Choose that instead, or untick this game.` : 'No draw window has an eligible plan for it now. Untick this game or try again later.'}`;
}

// The draws up to the one a shown plan was made from, so that it can still be saved a few draws later.
const SHOWN_FOR = 30;
function upTo(records, toDraw) {
    const latest = records.reduce((most, r) => r?.result ? Math.max(most, Number(r.drawId) || 0) : most, 0);
    if (!Number.isSafeInteger(Number(toDraw)) || Number(toDraw) > latest || latest - Number(toDraw) > SHOWN_FOR) throw fail('New draws have come in since this plan was tested. Test it again.');
    return records.filter(r => Number(r?.drawId) <= Number(toDraw));
}

// With input.tested the plan is also tested on older draws, and one that did badly is shown too: the member
// decides, and saving it needs input.accept. Without it, only plans that passed the check are given.
function preview(input, allRecords, older = null) {
    if (!Array.isArray(input.games)) throw fail('Select at least one game.');
    const keys = [...new Set(input.games || [])];
    if(keys.some(k=>['totalColor2','unified'].includes(k))) throw fail('This prediction market has been removed. Choose another game.');
    if (!keys.length || keys.length > 6 || keys.some(k => !Object.hasOwn(games, k))) throw fail('Choose supported individual games.');
    const window = Number(input.window);
    if (!WINDOWS.includes(window)) throw fail('Choose a supported draw window.');
    const capital = Number(input.capital);
    const capitalMode = input.capitalMode === true;
    const riskLevel = riskLevelFor(input);
    const base = Number(input.base);
    if (capitalMode ? !Number.isSafeInteger(capital) || capital < 50 || capital > 10000000 : !Number.isSafeInteger(base) || base < 50 || base > 50000) throw fail(capitalMode ? 'Enter allocated capital from NGN 50 to 10,000,000.' : 'Enter a base stake from NGN 50 to 50,000.');
    const sizingBudget = capitalMode ? budgetFor(capital, riskLevel) : null;
    const bet49ProfitMode = Bet49Staking.mode(input.bet49ProfitMode);
    const tested = input.tested === true;
    const records = tested && input.toDraw ? upTo(allRecords, input.toDraw) : allRecords;
    const history = historySuggestions(records, window);
    const plans = keys.map(key => {
        const market = history.markets.find(m => m.key === key), rule = market.gameplay;
        if (rule.status !== 'candidate' && !(tested && rule.validation)) throw fail(notEligible(key, market, window, records));
        return { key, name: market.name, waitLosses: rule.waitLosses, pauseLosses: rule.pauseLosses, steps: Math.min(12, Math.max(rule.training.worstPlayedRun, rule.validation.worstPlayedRun) + 1) };
    });
    const totalReserve = amount => plans.reduce((sum, p) => sum + reserve(p.key, amount, p.steps, bet49ProfitMode), 0);
    let fitted = base;
    if (capitalMode) {
        let lo = 50, hi = 50000; fitted = 0;
        while (lo <= hi) {
            const mid = Math.floor((lo + hi) / 2);
            if (totalReserve(mid) <= sizingBudget) { fitted = mid; lo = mid + 1; } else hi = mid - 1;
        }
        if (!fitted) throw fail(riskLevel !== 'off' ? 'Insufficient capital for this risk level. The selected plans cannot fit within the suggested risk budget at the NGN 50 minimum stake.' : 'Insufficient capital for these recovery plans at the NGN 50 minimum. Select fewer games or review a different window.');
    }
    const required = totalReserve(fitted);
    if (!Number.isFinite(required)) throw fail('A recovery stake exceeds NGN 50,000. Reduce the base stake or choose another plan.');
    const request = { bet49ProfitMode, games: keys, window, capitalMode, capital: capitalMode ? capital : 0, riskLevel, base: fitted, autoUpdate: input.autoUpdate === true, riskWarningOnly: input.autoUpdate === true && input.riskWarningOnly === true, ...(tested ? { tested: true } : {}) };
    const result = { request, sizingBudget, plans: plans.map(p => ({ ...p, ...(p.key === 'bet49' ? {profitMode: bet49ProfitMode} : {}), base: fitted, reserve: reserve(p.key, fitted, p.steps, bet49ProfitMode) })), reserve: required, draws: history.draws, toDraw: history.toDraw };
    if (!tested) return { ...result, token: hash(result) };
    const tests = result.plans.map(p => testPlan({ key: p.key, name: p.name, rule: history.markets.find(m => m.key === p.key).gameplay, plan: p, prices: economics[games[p.key]], profitMode: bet49ProfitMode, older, before: history.fromDraw }));
    return { ...result, token: hash(result), tests, good: tests.every(t => t.good) };
}

function install(s, plan, previous) {
    for (const key of ['u4','color','sum']) {
        if (s.martingaleState[key]?.accumulatingCycle?.count > 0) throw fail('Finish or reset the accumulating-profit recovery before applying a suggested plan.');
    }
    for (const key of ['u4','color','sum']) if (s.martingaleState[key]) delete s.martingaleState[key].accumulatingCycle;
    const config = s.config;
    config.unifiedMode = plan.request.games[0] === 'unified';
    for (const key of Object.values(games)) {
        config.enabledGames[key] = config.unifiedMode ? unifiedGames.includes(key) : plan.request.games.some(g => games[g] === key);
        const p = config.unifiedMode ? plan.plans[0] : plan.plans.find(p => games[p.key] === key);
        if (p) { config.initialStakes[key] = p.base; config.maxSteps[key] = p.steps; }
    }
    config.accumulatingProfit = { betzero: false, rainbow: false, hilo: false };
    for (const key of ['flatBetting', 'weightedStaking', 'bzRbRollover', 'hiloRollover', 'tc3Rollover', 'followBestLuck']) config[key] = false;
    config.dynamicStakePercent = 0;
    config.tc1ProfitMode = 'fixed'; config.hiloMultiplier = 2;
    config.bet49ProfitMode = Bet49Staking.mode(plan.request.bet49ProfitMode);
    config.strategyFilters = { u4: 'follow', color: 'follow' };
    config.summaryModelMarkets = { u4: false, color: false, sum: false, totalColor: false };
    for (const key of Object.keys(config.sniperSettings || {})) config.sniperSettings[key] = { enabled: false, step: 0, resetLosses: 0 };
    config.suggestionStrategy = { ...plan, extension: true, lanes: Object.fromEntries(plan.request.games.map(k => [k, fresh()])), lastObserved: Number(plan.toDraw) || 0, lastSettled: previous?.lastSettled || null, capital: plan.request.capitalMode ? plan.request.capital : null, available: plan.request.capitalMode ? plan.request.capital : null, appliedAt: Date.now(), message: 'Plan saved. Waiting for a fresh win before entry.' };
    // Re-selection starts a new entry observation, never a new execution session.
    if (plan.request.riskWarningOnly) config.suggestionStrategy.risk = { threshold: warningThreshold(plan), net: 0, loss: 0, warnedAt: null };
    if (previous) config.suggestionStrategy.message = 'Settled recovery completed. Latest eligible plan applied.';
}

function observe(s, records) {
    const strategy = enabled(s); if (!strategy) return;
    const ordered = records.filter(r => r.result && Number(r.drawId) > strategy.lastObserved).sort((a, b) => Number(a.drawId) - Number(b.drawId));
    for (const r of ordered) {
        for (const p of strategy.plans) {
            const lane = strategy.lanes[p.key];
            if (Number(r.drawId) !== strategy.lastObserved + 1) { lane.observed = 0; lane.waiting = true; lane.active = false; lane.batch = 0; }
            const result = r.result[p.key];
            if (result === 'WIN') { lane.observed = 0; lane.waiting = false; }
            else if (result === 'LOSS') lane.observed++;
        }
        strategy.lastObserved = Number(r.drawId);
    }
}
function allows(s, key) {
    const strategy = enabled(s); if (!strategy) return null;
    if (strategy.needsReview) return false;
    const external = key === 'unified' ? key : Object.keys(games).find(g => games[g] === key);
    const lane = strategy.lanes[external], plan = strategy.plans.find(p => p.key === external);
    if (!lane || !plan) return false;
    if (!warningOnly(s) && lane.attempts >= plan.steps) { s.stats.isHalted = true; s.stats.haltReason = 'Suggested recovery attempts exhausted. Review before restarting.'; return false; }
    return lane.active || (!lane.waiting && lane.observed === plan.waitLosses);
}
// Why the plan does not bet this game on the next draw, or null when it may.
function waitReason(s, key) {
    const strategy = enabled(s); if (!strategy) return null;
    const external = Object.keys(games).find(g => games[g] === key), lane = strategy.lanes[external], plan = strategy.plans.find(p => p.key === external);
    if (!lane || !plan) return 'is not in the suggested plan.';
    if (lane.active || (!lane.waiting && lane.observed === plan.waitLosses)) return null;
    if (lane.waiting || lane.observed > plan.waitLosses) return 'is waiting for a win before the suggested plan starts it.';
    return `is waiting for ${plan.waitLosses} ${plan.waitLosses === 1 ? 'loss' : 'losses in a row'} (${lane.observed} so far), as the suggested plan says.`;
}
function stake(s, key) {
    const strategy = enabled(s); if (!strategy) return null;
    const external = s.config.unifiedMode ? 'unified' : Object.keys(games).find(g => games[g] === key);
    const lane = strategy.lanes[external], plan = strategy.plans.find(p => p.key === external);
    if (!lane || !plan || !economics[key]) return { stake: 0, odds: 0 };
    const [odds, count] = economics[key];
    if (key === 'bet49') return { stake: Bet49Staking.nextStake(plan.base, lane.deficit, lane.attempts, strategy.request.bet49ProfitMode), odds };
    return { stake: lane.deficit ? Math.ceil((lane.deficit + plan.base * (odds - count)) / (odds - count)) : plan.base, odds };
}

function settle(s, record, details, records) {
    const strategy = current(s);
    if (!strategy || strategy.needsReview || strategy.lastSettled === String(record.drawId)) return;
    const row = s.automationHistory?.find(r => r.drawId === String(record.drawId));
    if (!row || row.games.some(g => !['WIN', 'LOSS'].includes(g.result))) {
        s.stats.isHalted = true; s.stats.haltReason = 'Strategy settlement unavailable. Review the bet slip.'; return;
    }
    let won = false, net = 0;
    for (const game of row.games) {
        const laneKey = s.config.unifiedMode ? 'unified' : game.game;
        const lane = strategy.lanes[laneKey], plan = strategy.plans.find(p => p.key === laneKey);
        if (!lane || !plan) continue;
        const key = games[game.game], odds = Number(details.odds?.[key] || economics[key][0]);
        const hits = game.game === 'bet49' ? (game.selections || []).filter(n => record.result.balls?.includes(n)).length : 1;
        const payout = game.result === 'WIN' ? Math.round(game.unitStake * odds * hits) : 0;
        const profit = payout - game.stake; net += profit;
        lane.deficit = Math.max(0, lane.deficit - profit);
        lane.attempts++;
        if (game.result === 'WIN' && lane.deficit === 0) {
            won = true; lane.attempts = 0; lane.batch = 0; lane.active = false; lane.waiting = false; lane.observed = 0;
        } else {
            lane.batch++; lane.active = true;
            if (lane.batch >= plan.pauseLosses) { lane.active = false; lane.waiting = true; lane.batch = 0; }
        }
    }
    strategy.lastSettled = String(record.drawId);
    if (warningOnly(s)) {
        strategy.risk ||= { threshold: warningThreshold(strategy), net: 0, loss: 0, warnedAt: null };
        strategy.risk.net = Math.round((strategy.risk.net + net) * 100) / 100;
        strategy.risk.loss = Math.max(0, -strategy.risk.net);
        if (strategy.risk.loss >= strategy.risk.threshold && !strategy.risk.warnedAt) strategy.risk.warnedAt = Date.now();
    }
    if (strategy.available !== null) strategy.available = Math.round((strategy.available + net) * 100) / 100;
    // Mixed draws may win one game while another still needs recovery.
    if (!won || recovery(s)) return;
    if (strategy.available !== null) strategy.capital = Math.floor(strategy.available);
    if (!enabled(s) || s.stats.isHalted || s.betExecutionClaim || s.pendingBetPayload) return;
    if (!strategy.request.autoUpdate && strategy.available === null) { strategy.message = 'Recovery won. Automatic strategy updates are off.'; return; }
    try {
        let next, kept = false;
        if (strategy.request.autoUpdate) try {
            next = preview({ ...strategy.request, tested: false, capital: strategy.capital }, records);
            if (strategy.request.tested) next.request.tested = true;
        } catch (error) {
            // A plan the member tested and chose stays when no newer one passes the check.
            if (!strategy.request.tested || !error.status) throw error;
            kept = true;
            if (strategy.available === null) { strategy.message = 'Recovery won. No newer plan passed the check, so your plan continues.'; return; }
        }
        if (!next) {
            let lo = 50, hi = 50000, base = 0;
            const sizingBudget = budgetFor(strategy.capital, riskLevelFor(strategy.request));
            const profitMode = Bet49Staking.mode(strategy.request.bet49ProfitMode);
            const cost = n => strategy.plans.reduce((sum, p) => sum + reserve(p.key, n, p.steps, profitMode), 0);
            while (lo <= hi) { const mid = Math.floor((lo + hi) / 2); if (cost(mid) <= sizingBudget) { base = mid; lo = mid + 1; } else hi = mid - 1; }
            if (!base) throw fail('Insufficient capital for the existing plan. Review before restarting.');
            next = { request: { ...strategy.request, capital: strategy.capital, base }, sizingBudget, plans: strategy.plans.map(p => ({ ...p, base, reserve: reserve(p.key, base, p.steps, profitMode) })), reserve: cost(base), draws: strategy.draws, toDraw: record.drawId };
        }
        if (warningOnly(s) && setupHash(next) === setupHash(strategy)) {
            strategy.message = 'Settled win confirmed. Setup unchanged; continuing the current suggestion.';
            return;
        }
        const stuck = s.config.warningPause === true && warningPause.neverBets({ plans: next.plans });
        if (stuck) throw fail(stuck);
        install(s, next, strategy);
        for (const p of current(s).plans) if (record.result[p.key] === 'WIN') current(s).lanes[p.key].waiting = false;
        if (!strategy.request.autoUpdate) current(s).message = 'Settled recovery completed. Base stake resized; entry rules kept.';
        else if (kept) current(s).message = 'Recovery won. No newer plan passed the check, so your plan continues with its stake worked out again.';
        s.automationControl.revision++;
    } catch (error) {
        // Never increase the old stake or silently pick a different market.
        strategy.message = error.status ? error.message : 'Strategy refresh unavailable.';
        if (warningOnly(s)) {
            strategy.message += ' Keeping the current suggestion; retrying after the next settled recovery win.';
            return;
        }
        strategy.needsReview = true;
        s.stats.isHalted = true; s.stats.haltReason = strategy.message;
    }
}

function checkExposure(s, payload, exposure) {
    const strategy = enabled(s); if (!strategy) return true;
    const fields = ['stake', 'bet49Stake', 'colorStake', 'sumStake', 'tcStake', 'tc2Stake', 'tc1Stake'];
    let reason = fields.some(k => Number(payload[k] || 0) > 50000) ? 'Suggested stake exceeds the NGN 50,000 limit.' : '';
    if (!warningOnly(s) && strategy.available !== null && exposure > strategy.available) reason = 'Insufficient allocated capital for the next bet.';
    if (payload.bet49Stake > 0 && payload.bet49?.length !== 1) reason = 'Bet49 strategy requires one number. Review the prediction.';
    if (!reason) return true;
    s.stats.isHalted = true; s.stats.haltReason = reason; s.pendingBetPayload = null;
    return false;
}
module.exports = { reserve, preview, install, observe, allows, stake, settle, checkExposure, recovery, warningOnly, enabled, needsSaving, waitReason };

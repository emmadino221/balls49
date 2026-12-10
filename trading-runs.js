'use strict';
// Trading runs for the member's betting journal. A run opens when automation is started from
// stopped and closes when it stops for any reason (stop button, take profit / stop loss, daily
// loss limit, owner pause) or the session is wiped. While open it counts the settled bets of the
// member's automation (from automationHistory), the markets played and the highest step reached.
// A closed run with at least one settled bet waits in session.journalRuns until the website
// imports it into the member's journal (the website remembers what it imported).


const KEEP_RUNS = 30, FRESH_BALANCE_MS = 10 * 60000;
// automationHistory game names -> internal config keys.
const INTERNAL = { betzero: 'u4', bet49: 'bet49', rainbow: 'color', hilo: 'sum', totalColor: 'totalColor', totalColor1: 'totalColor1', betzeroSingle: 'rollover' };
const money = n => Math.round(n * 100) / 100;
const finite = value => Number.isFinite(Number(value)) ? Number(value) : null;

function freshBalance(session, now) {
    const live = finite(session.stats?.liveAccountBalance), at = Number(session.stats?.balanceAt) || 0;
    return live !== null && live >= 0 && at && now - at < FRESH_BALANCE_MS ? money(live) : null;
}

// Highest martingale step currently held by any market (or the rollover's loss step).
function currentStep(session) {
    const steps = [1];
    if (session.config?.unifiedMode) steps.push(Number(session.masterState?.step) || 1);
    for (const state of Object.values(session.martingaleState || {})) steps.push(Number(state?.localStep) || 1);
    if (session.config?.rollover?.enabled) steps.push((Number(session.rollover?.doublings) || 0) + 1);
    return Math.max(...steps.filter(Number.isFinite));
}

function open(session, now = Date.now()) {
    const last = (session.automationHistory || [])[0];
    session.tradingRun = { startedAt: now, startBalance: freshBalance(session, now), startProfit: finite(session.stats?.totalReturned) ?? 0,
        afterDraw: last ? Number(last.drawId) || 0 : 0, counted: [], bets: 0, wins: 0, games: {}, maxStep: 1 };
}

// Count newly settled draws of this run. Safe to call often.
function observe(session, now = Date.now()) {
    const run = session.tradingRun;
    if (!run) return;
    if (run.startBalance == null) run.startBalance = freshBalance(session, now);
    run.maxStep = Math.min(30, Math.max(run.maxStep || 1, currentStep(session)));
    const counted = new Set(run.counted);
    run.lossRun ||= {};
    // Oldest first, so each market's losses in a row give the martingale step of its next bet.
    const rows = (session.automationHistory || []).filter(row => {
        const id = Number(row?.drawId);
        return id > run.afterDraw && !counted.has(id) && Number(row.at) >= run.startedAt - 60000;
    }).sort((a, b) => Number(a.drawId) - Number(b.drawId));
    for (const row of rows) {
        const games = Array.isArray(row.games) ? row.games : [];
        if (!games.length || games.some(game => game.result === 'PENDING')) break;   // wait for it to settle
        for (const game of games) {
            if (game.result !== 'WIN' && game.result !== 'LOSS') continue;
            run.bets++;
            run.games[game.game] = (run.games[game.game] || 0) + 1;
            // This bet's step: the market's losses in a row before it, plus one.
            run.maxStep = Math.min(30, Math.max(run.maxStep, (run.lossRun[game.game] || 0) + 1));
            if (game.result === 'WIN') { run.wins++; run.lossRun[game.game] = 0; }
            else run.lossRun[game.game] = (run.lossRun[game.game] || 0) + 1;
        }
        counted.add(Number(row.drawId));
    }
    run.counted = [...counted].sort((a, b) => b - a).slice(0, 200);
}

// The journal's market, base stake and staking plan for what the run played.
function describe(session, games) {
    const played = Object.keys(games).filter(game => INTERNAL[game]);
    const config = session.config || {};
    const base = game => game === 'betzeroSingle' ? Number(config.rollover?.baseStake) || 0 : Number(config.initialStakes?.[INTERNAL[game]]) || 0;
    const accumulating = game => game === 'betzeroSingle' ? config.rollover?.recoveryMode === 'accumulating'
        : game === 'totalColor1' ? config.tc1ProfitMode === 'accumulating'
        : game === 'bet49' ? config.bet49ProfitMode === 'accumulating'
        : config.accumulatingProfit?.[INTERNAL[game]] === true;
    if (played.length === 1) return { market: played[0], baseStake: base(played[0]), staking: accumulating(played[0]) ? 'accumulating' : 'martingale' };
    const stakes = played.map(base).filter(n => n > 0);
    return { market: played.length ? 'mixed' : 'other', baseStake: stakes.length ? Math.min(...stakes) : 0, staking: 'martingale' };
}

// Close the open run. reason: the stop reason shown to the member, or 'Session wiped'.
function close(session, reason = '', now = Date.now()) {
    const run = session.tradingRun;
    if (!run) return null;
    observe(session, now);
    session.tradingRun = null;
    if (!run.bets) return null;                                  // nothing was played: no journal entry
    const endBalance = freshBalance(session, now);
    const profit = money((finite(session.stats?.totalReturned) ?? 0) - run.startProfit);
    const entry = { key: `${run.startedAt}`, startedAt: run.startedAt, endedAt: now, startBalance: run.startBalance, endBalance, profit,
        bets: run.bets, wins: run.wins, maxStep: run.maxStep, ...describe(session, run.games), games: run.games,
        reason: String(reason || '').replace(/[^\p{L}\p{N}\s.,:;!?'()%₦+-]/gu, '').trim().slice(0, 160) };
    session.journalRuns = [entry, ...(Array.isArray(session.journalRuns) ? session.journalRuns : [])].slice(0, KEEP_RUNS);
    return entry;
}

// Called regularly: closes the run once automation has stopped.
function check(session, now = Date.now()) {
    // A session already running without a run (it was running when this was deployed, or the worker
    // restarted) opens one now; its bets count from here.
    if (!session.tradingRun) { if (session.stats && session.stats.isHalted === false) open(session, now); return; }
    if (session.stats?.isHalted) close(session, session.stats.haltReason || 'Stopped', now);
    else observe(session, now);
}

const pending = session => (Array.isArray(session?.journalRuns) ? session.journalRuns : []).slice(0, KEEP_RUNS);

module.exports = { open, observe, close, check, pending, describe, KEEP_RUNS };

'use strict';
// Owner controls for a member's automation session:
//  - pause: stop the member's automation and lock it, so neither the extension, the website nor
//    Telegram can start it until the owner resumes. A bet already placed still settles normally.
//  - resume: lift the lock. Automation stays stopped; the member starts it again when ready.
// Also keeps each session's Bet9ja balance (one reading per 5 minutes, up to 24 hours) for the
// owner's monitor. Starting automation from stopped, or wiping the session, begins a new monitor
// session: the balance line starts again and the finished session is kept as a summary
// (start and end balance, profit/loss) in pastSessions, newest first.
const PAUSED_MESSAGE = 'Paused by the site owner. You can start automation again once the owner resumes it.';
const RESUMED_MESSAGE = 'The site owner resumed your automation. Start it again when you are ready.';
const NOTE_MAX = 200;
const BUCKET_MS = 5 * 60000, KEEP_MS = 24 * 3600000, PAST_SESSIONS = 20, FRESH_BALANCE_MS = 10 * 60000;
const money = n => Math.round(n * 100) / 100;
// The automation's own betting result since the last wipe (stakes out, payouts in). Deposits,
// withdrawals and a stake waiting on Bet9ja do not change it the way they change the balance.
const betProfit = session => Number.isFinite(Number(session?.stats?.totalReturned)) ? Number(session.stats.totalReturned) : 0;

const isPaused = session => !!session?.ownerHold;

function pause(session, note = '', now = Date.now()) {
    session.ownerHold = { at: now, note: String(note || '').trim().slice(0, NOTE_MAX) };
    session.stats.isHalted = true;
    session.stats.haltReason = PAUSED_MESSAGE + (session.ownerHold.note ? ` Note: ${session.ownerHold.note}` : '');
    // Drop a bet that was only queued; one already placed (claimed) still settles.
    if (!session.betExecutionClaim) session.pendingBetPayload = null;
    session.failedBetRecovery = null;
}

function resume(session) {
    if (!session.ownerHold) return false;
    delete session.ownerHold;
    if (session.stats.isHalted) session.stats.haltReason = RESUMED_MESSAGE;
    return true;
}

// Throws when a start must be refused. status 423 = locked.
function assertCanStart(session) {
    if (isPaused(session)) throw Object.assign(new Error(PAUSED_MESSAGE), { status: 423 });
}

// Keep the latest balance per 5-minute slot, for the last 24 hours: [[time, balance], ...].
// The current monitor session. Sessions saved before monitor sessions existed start at their first reading.
function currentSession(session) {
    if (session.monitorSession && typeof session.monitorSession === 'object') return session.monitorSession;
    const first = Array.isArray(session.balanceHistory) ? session.balanceHistory[0] : null;
    // startProfit 0: a session already running counts its bets from the last wipe, as before.
    session.monitorSession = { startedAt: first ? first[0] : null, startBalance: first ? first[1] : null, startProfit: 0, reason: 'first' };
    return session.monitorSession;
}

// Close the current monitor session and begin a new one. reason: 'start' or 'wipe'.
function startSession(session, reason = 'start', now = Date.now()) {
    const current = currentSession(session);
    const history = Array.isArray(session.balanceHistory) ? session.balanceHistory : [];
    const last = history[history.length - 1];
    const endBalance = last ? last[1] : null;
    const profit = money(betProfit(session) - (Number(current.startProfit) || 0));
    if (history.length >= 2 || profit !== 0) {   // a session with no bets and no balance change is not worth a row
        const past = Array.isArray(session.pastSessions) ? session.pastSessions : [];
        past.unshift({ startedAt: current.startedAt ?? (history[0]?.[0] ?? null), endedAt: last ? last[0] : now,
            startBalance: current.startBalance ?? null, endBalance, profit, profitBasis: 'bets', endedBy: reason });
        session.pastSessions = past.slice(0, PAST_SESSIONS);
    }
    // The new session starts from the latest known balance when it is recent.
    const live = Number(session.stats?.liveAccountBalance), at = Number(session.stats?.balanceAt) || 0;
    const fresh = Number.isFinite(live) && live >= 0 && at && now - at < FRESH_BALANCE_MS;
    // A wipe sets the betting result back to 0; a start carries on from where it is.
    session.monitorSession = { startedAt: now, startBalance: fresh ? money(live) : null, startProfit: reason === 'wipe' ? 0 : betProfit(session), reason };
    session.balanceHistory = fresh ? [[now, money(live)]] : [];
}

function recordBalance(session, balance, now = Date.now()) {
    if (!Number.isFinite(balance) || balance < 0) return;
    const current = currentSession(session);
    if (current.startBalance == null) { current.startBalance = money(balance); current.startedAt ??= now; }
    const history = Array.isArray(session.balanceHistory) ? session.balanceHistory : [];
    const last = history[history.length - 1];
    const rounded = Math.round(balance * 100) / 100;
    if (last && Math.floor(last[0] / BUCKET_MS) === Math.floor(now / BUCKET_MS)) { last[0] = now; last[1] = rounded; }
    else history.push([now, rounded]);
    while (history.length && history[0][0] < now - KEEP_MS) history.shift();
    session.balanceHistory = history;
}

function balanceHistory(session, now = Date.now()) {
    return (Array.isArray(session?.balanceHistory) ? session.balanceHistory : [])
        .filter(point => Array.isArray(point) && point[0] >= now - KEEP_MS && Number.isFinite(point[1]))
        .map(([time, balance]) => [time, balance]);
}

// Read only (for the monitor): the current session and the finished ones, without creating anything.
function sessionSummary(session) {
    const history = Array.isArray(session?.balanceHistory) ? session.balanceHistory : [];
    const current = session?.monitorSession && typeof session.monitorSession === 'object' ? session.monitorSession
        : { startedAt: history[0]?.[0] ?? null, startBalance: history[0]?.[1] ?? null, startProfit: 0, reason: 'first' };
    return { startedAt: current.startedAt ?? null, startBalance: Number.isFinite(current.startBalance) ? current.startBalance : null, reason: current.reason || 'first',
        profit: money(betProfit(session) - (Number(current.startProfit) || 0)),
        past: (Array.isArray(session?.pastSessions) ? session.pastSessions : []).slice(0, PAST_SESSIONS) };
}

module.exports = { PAUSED_MESSAGE, RESUMED_MESSAGE, isPaused, pause, resume, assertCanStart, recordBalance, balanceHistory, startSession, sessionSummary };

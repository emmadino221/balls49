'use strict';
// Owner controls for a member's automation session:
//  - pause: stop the member's automation and lock it, so neither the extension, the website nor
//    Telegram can start it until the owner resumes. A bet already placed still settles normally.
//  - resume: lift the lock. Automation stays stopped; the member starts it again when ready.
// Also keeps each session's Bet9ja balance over the last 24 hours (one reading per 5 minutes).
const PAUSED_MESSAGE = 'Paused by the site owner. You can start automation again once the owner resumes it.';
const RESUMED_MESSAGE = 'The site owner resumed your automation. Start it again when you are ready.';
const NOTE_MAX = 200;
const BUCKET_MS = 5 * 60000, KEEP_MS = 24 * 3600000;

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
function recordBalance(session, balance, now = Date.now()) {
    if (!Number.isFinite(balance) || balance < 0) return;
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

module.exports = { PAUSED_MESSAGE, RESUMED_MESSAGE, isPaused, pause, resume, assertCanStart, recordBalance, balanceHistory };

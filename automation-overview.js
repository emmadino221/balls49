'use strict';
// Owner dashboard: a read-only summary of every member's automation session (who is connected,
// who is running, their latest Bet9ja balance, profit and steps). It never changes a session.
const { balanceHistory } = require('./owner-hold');
const { betCounts } = require('./betzero-rollover');
const MARKETS = { u4: 'BetZero', bet49: 'Bet49', color: 'Rainbow', sum: 'High / Low', totalColor: 'Total Color 3-way', totalColor1: 'Winning Color' };
const ONLINE_MS = 15000;              // the extension checks in every few seconds while Bet9ja is open
const finite = value => Number.isFinite(Number(value)) ? Number(value) : null;

// One session (live in memory or restored from the saved state file) as a dashboard row.
function sessionRow(session, now, live) {
    const stats = session?.stats || {}, config = session?.config || {}, control = session?.automationControl || {};
    const executorAt = live ? Number(control.executorAt) || 0 : 0;
    const online = executorAt > 0 && now - executorAt < ONLINE_MS;
    const markets = Object.entries(MARKETS)
        .filter(([key]) => config.enabledGames?.[key] === true && Number(config.initialStakes?.[key]) > 0)
        .map(([key, name]) => ({ key, name, stake: Number(config.initialStakes[key]),
            maxSteps: Number(config.maxSteps?.[key]) || 0,
            step: config.unifiedMode ? Number(session.masterState?.step) || 1 : Number(session.martingaleState?.[key]?.localStep) || 1 }));
    // BZ Single Rollover: its own stake, loss step and settled bets (read only, never initialised here).
    const rolloverCfg = config.rollover || {}, rolloverState = session?.rollover || null;
    const rollover = rolloverCfg.enabled === true && Number(rolloverCfg.baseStake) > 0;
    const rolloverBets = rolloverState ? betCounts(rolloverState) : { wins: 0, losses: 0 };
    if (rollover) {
        const lossSteps = Number(rolloverCfg.lossSteps ?? (rolloverCfg.maxDoublings != null ? Number(rolloverCfg.maxDoublings) + 1 : 4)) || 0;
        const run = rolloverState?.run;
        markets.push({ key: 'rollover', name: 'BZ Single Rollover', stake: Number(run?.stake) || Number(run?.stakeStart) || Number(rolloverCfg.baseStake),
            maxSteps: lossSteps, step: (Number(rolloverState?.doublings) || 0) + 1,
            phase: rolloverState?.phase || 'WAITING', draw: run ? { played: Number(run.played) || 0, length: Number(run.length) || 0 } : null });
    }
    const running = stats.isHalted === false;
    const paused = !!session?.ownerHold;
    return {
        status: paused ? 'paused' : running && online ? 'running' : running ? 'running-offline' : online ? 'connected' : 'offline',
        paused,
        pausedAt: paused ? finite(session.ownerHold.at) : null,
        pauseNote: paused ? String(session.ownerHold.note || '').slice(0, 200) : '',
        balanceHistory: balanceHistory(session, now),
        running, online,
        lastSeen: executorAt || null,
        controller: control.controller === 'website' ? 'website' : 'extension',
        reason: String(stats.haltReason || '').slice(0, 160),
        balance: stats.balanceAt ? finite(stats.liveAccountBalance) : null,
        balanceAt: finite(stats.balanceAt),
        profit: finite(stats.totalReturned) ?? 0,
        wins: (Number(stats.wins) || 0) + rolloverBets.wins,
        losses: (Number(stats.losses) || 0) + rolloverBets.losses,
        rolloverWins: rolloverBets.wins,
        rolloverLosses: rolloverBets.losses,
        currentLossStreak: Number(stats.currentLossStreak) || 0,
        dailyLossLimit: config.dailyLossLimit === true,
        pendingBet: !!session?.lastBetDetails,
        markets
    };
}

// storeUsers: the extension key store's users. live: sessions in memory. saved: sessions from the
// state file (used for members the worker has not seen since it last started).
function buildOverview({ storeUsers = [], live = {}, saved = {}, ownerClientId = '', now = Date.now() }) {
    const ids = new Set([...storeUsers.map(user => user.clientId), ...Object.keys(live), ...Object.keys(saved)]);
    const byId = new Map(storeUsers.map(user => [user.clientId, user]));
    const rows = [];
    for (const clientId of ids) {
        const user = byId.get(clientId);
        const isOwner = !!ownerClientId && clientId === ownerClientId;
        const session = live[clientId] || saved[clientId];
        const access = isOwner ? 'owner' : !user ? 'unknown' : user.revokedAt ? 'revoked'
            : user.expiresAt !== undefined && !(user.expiresAt > now) ? 'expired' : 'active';
        // Members whose access ended and who have no session are not worth a row.
        if (!session && access !== 'active') continue;
        rows.push({
            clientId,
            member: isOwner ? 'You (owner)' : user?.accountEmail || user?.name || 'Unlinked session',
            access,
            accessExpiresAt: user && Number.isFinite(user.expiresAt) ? user.expiresAt : null,
            ...(session ? sessionRow(session, now, !!live[clientId]) : { status: 'never', paused: false, pausedAt: null, pauseNote: '', balanceHistory: [], running: false, online: false, lastSeen: null, controller: 'extension',
                reason: '', balance: null, balanceAt: null, profit: 0, wins: 0, losses: 0, currentLossStreak: 0, dailyLossLimit: false, pendingBet: false, markets: [] })
        });
    }
    const order = { running: 0, 'running-offline': 1, paused: 2, connected: 3, offline: 4, never: 5 };
    rows.sort((a, b) => order[a.status] - order[b.status] || (b.lastSeen || b.balanceAt || 0) - (a.lastSeen || a.balanceAt || 0) || a.member.localeCompare(b.member));
    const sumOf = list => Math.round(list.reduce((total, row) => total + (row.balance || 0), 0) * 100) / 100;
    // Totals count members only: the owner's own session is listed but not counted.
    const members = rows.filter(row => row.access !== 'owner');
    const connected = members.filter(row => row.online);
    return {
        generatedAt: now,
        totals: {
            members: rows.filter(row => row.access === 'active').length,
            connected: connected.length,
            running: members.filter(row => row.status === 'running').length,
            paused: members.filter(row => row.paused).length,
            connectedBalance: sumOf(connected),
            profit: Math.round(members.reduce((total, row) => total + row.profit, 0) * 100) / 100
        },
        rows
    };
}

module.exports = { MARKETS, ONLINE_MS, buildOverview, sessionRow };

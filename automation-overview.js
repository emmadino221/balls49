'use strict';
// Owner dashboard: a read-only summary of every member's automation session (who is connected,
// who is running, their latest Bet9ja balance, profit and steps). It never changes a session.
const { balanceHistory, sessionSummary } = require('./owner-hold');
const { betCounts } = require('./betzero-rollover');
const memberMoney = require('./member-money');
const { nigeriaDay } = require('./daily-loss-limit');
const MARKETS = { u4: 'BetZero', bet49: 'Bet49', color: 'Rainbow', sum: 'High / Low', totalColor: 'Total Color 3-way', totalColor1: 'Winning Color' };
const ONLINE_MS = 15000;              // the extension checks in every few seconds while Bet9ja is open
const SLIPS = 20;                     // recent bet slips sent per member
// Owner view privacy: only the first three letters of a name or email address are shown.
function maskText(text) {
    const value = String(text || '');
    if (!value) return value;
    const keep = Math.min(3, Math.max(1, value.length - 1));
    return value.slice(0, keep) + '*'.repeat(Math.min(6, Math.max(3, value.length - keep)));
}
function maskName(name) {
    return name ? maskText(String(name).trim()) : name;
}
function maskEmail(email) {
    const value = String(email || ''), at = value.lastIndexOf('@');
    return at > 0 ? maskText(value.slice(0, at)) + value.slice(at) : value;   // labels such as 'Unlinked session' are not addresses
}
// A pick as plain values: ball numbers, colour names or a short label (never a whole prediction object).
function picks(value) {
    const list = value == null ? [] : Array.isArray(value) ? value
        : typeof value === 'object' ? value.topColors || value.top2 || value.top1 || (value.key ? [value.key] : []) : [value];
    return list.filter(v => ['string', 'number'].includes(typeof v)).slice(0, 10).map(v => typeof v === 'string' ? v.slice(0, 24) : v);
}
// The member's recent bet slips (newest first), from the automation history the worker keeps.
function slips(session) {
    return (Array.isArray(session?.automationHistory) ? session.automationHistory : []).slice(0, SLIPS).map(slip => ({
        drawId: String(slip.drawId), at: finite(slip.at),
        games: (Array.isArray(slip.games) ? slip.games : []).map(game => ({ game: String(game.game), selections: picks(game.selections),
            stake: finite(game.stake) ?? 0, unitStake: finite(game.unitStake) ?? 0, result: ['WIN', 'LOSS', 'PENDING', 'SKIP'].includes(game.result) ? game.result : 'UNKNOWN' }))
    }));
}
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
    // Balance and profit are measured separately: the balance is the Bet9ja balance; the session's
    // profit/loss is the automation's own betting result (stakes out, payouts in) since the session
    // started, so deposits, withdrawals and old readings do not change it.
    const summary = sessionSummary(session);
    const balance = stats.balanceAt ? finite(stats.liveAccountBalance) : null;
    const sessionProfit = summary.profit;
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
        balance,
        session: { startedAt: summary.startedAt, startBalance: summary.startBalance, startedBy: summary.reason, past: summary.past },
        sessionProfit,
        balanceAt: finite(stats.balanceAt),
        wins: (Number(stats.wins) || 0) + rolloverBets.wins,
        losses: (Number(stats.losses) || 0) + rolloverBets.losses,
        rolloverWins: rolloverBets.wins,
        rolloverLosses: rolloverBets.losses,
        currentLossStreak: Number(stats.currentLossStreak) || 0,
        dailyLossLimit: config.dailyLossLimit === true,
        pendingBet: !!session?.lastBetDetails,
        slips: slips(session),
        money: memberMoney.view(session, now),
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
                reason: '', balance: null, balanceAt: null, session: { startedAt: null, startBalance: null, startedBy: 'first', past: [] }, sessionProfit: null, wins: 0, losses: 0, currentLossStreak: 0, dailyLossLimit: false, pendingBet: false, slips: [], money: null, markets: [] })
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
        today: nigeriaDay(now),
        totals: {
            members: rows.filter(row => row.access === 'active').length,
            connected: connected.length,
            running: members.filter(row => row.status === 'running').length,
            paused: members.filter(row => row.paused).length,
            connectedBalance: sumOf(connected),
            // Members are counted, never added together: each one's profit is their own.
            inProfit: members.filter(row => row.sessionProfit > 0).length,
            inLoss: members.filter(row => row.sessionProfit < 0).length
        },
        rows
    };
}

module.exports = { MARKETS, ONLINE_MS, buildOverview, sessionRow, maskName, maskEmail };

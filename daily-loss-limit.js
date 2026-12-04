'use strict';
// Daily loss limit for automation. Off by default: a member turns it on with the tick box in the
// extension (session.config.dailyLossLimit). The owner sets the share with DAILY_LOSS_LIMIT_PERCENT
// (default 30, allowed 1-100).
//
// It works from the real Bet9ja balance the extension reports, not from the session's
// statistics, so resetting statistics cannot clear it. The day's starting
// balance is the first balance seen each Nigeria day; the day's loss is how far the balance has
// fallen below it. A withdrawal therefore also counts as a loss (the safe direction) and a deposit
// adds room.
const DEFAULT_PERCENT = 30;
const NIGERIA_OFFSET = 3600000;      // Africa/Lagos is UTC+1 all year

function configuredPercent(value = process.env.DAILY_LOSS_LIMIT_PERCENT) {
    const n = Number(value);
    return Number.isFinite(n) && n >= 1 && n <= 100 ? n : DEFAULT_PERCENT;
}
const nigeriaDay = now => new Date(now + NIGERIA_OFFSET).toISOString().slice(0, 10);
const money = n => `N${Math.round(n).toLocaleString('en-NG')}`;

// Record today's starting balance (kept in session.stats, which is saved with the session). Safe to call often.
function observe(session, now = Date.now()) {
    const balance = Number(session?.stats?.liveAccountBalance);
    const day = nigeriaDay(now);
    const guard = session.stats.dailyLossGuard;
    if (!guard || guard.day !== day) {
        session.stats.dailyLossGuard = { day, startBalance: Number.isFinite(balance) && balance > 0 ? balance : null };
    } else if (guard.startBalance === null && Number.isFinite(balance) && balance > 0) {
        guard.startBalance = balance;
    }
    return session.stats.dailyLossGuard;
}

// Today's figures, or null while no balance has been reported today.
function status(session, now = Date.now(), percent = configuredPercent()) {
    const guard = observe(session, now);
    const balance = Number(session.stats.liveAccountBalance);
    if (guard.startBalance === null || !Number.isFinite(balance)) return null;
    const limit = guard.startBalance * percent / 100;
    const loss = Math.max(0, guard.startBalance - balance);
    return { day: guard.day, percent, startBalance: guard.startBalance, balance, limit, loss, remaining: Math.max(0, limit - loss) };
}

function reason(s) {
    return `Daily loss limit reached: down ${money(s.loss)} today, limit ${money(s.limit)} (${s.percent}% of today's starting balance ${money(s.startBalance)}). Automation is paused for today; press Start again tomorrow (Nigeria time), or untick the daily loss limit in the extension.`;
}

// The limit is already used up. Only meaningful when no placed bet is waiting to settle, because a
// placed stake has left the balance before its result is known.
function reached(session, now = Date.now(), percent = configuredPercent()) {
    const s = status(session, now, percent);
    return s && s.loss >= s.limit ? reason(s) : null;
}

// Placing `exposure` more could take the day's loss past the limit.
function blocks(session, exposure, now = Date.now(), percent = configuredPercent()) {
    const s = status(session, now, percent);
    if (!s || !(exposure > 0)) return null;
    if (s.loss >= s.limit) return reason(s);
    return s.loss + exposure > s.limit
        ? `Daily loss limit: this bet (${money(exposure)}) could take today's loss past ${money(s.limit)} (${s.percent}% of today's starting balance; ${money(s.remaining)} left today). Automation is paused for today; press Start again tomorrow (Nigeria time), or untick the daily loss limit in the extension.`
        : null;
}

module.exports = { DEFAULT_PERCENT, configuredPercent, nigeriaDay, observe, status, reached, blocks };

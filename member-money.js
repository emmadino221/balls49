'use strict';
// What each member's automation made or lost on each Nigeria day, for the owner's monitor.
// It follows the automation's own betting result (stats.totalReturned: stakes out, payouts in), so
// deposits and withdrawals do not change it. The result is counted each time a bet settles and is
// kept when the member wipes their session.
//
// Days before this record began are estimates: the finished sessions the worker still had (the
// last 20 starts) and the session in progress, each shared evenly over the time it ran.
const { nigeriaDay } = require('./daily-loss-limit');
const { sessionSummary } = require('./owner-hold');
const KEEP_DAYS = 400, DAY_MS = 86400000, NIGERIA_OFFSET = 3600000;
const money = n => Math.round(n * 100) / 100;
const total = session => Number.isFinite(Number(session?.stats?.totalReturned)) ? Number(session.stats.totalReturned) : 0;
const add = (days, day, amount) => { days[day] = money((days[day] || 0) + amount); };

// Share one result over the days between two times. The parts always add up to the whole.
function spread(days, from, to, profit) {
    const end = Math.max(from, to), length = end - from, parts = [];
    for (let at = from; ;) {
        const midnight = (Math.floor((at + NIGERIA_OFFSET) / DAY_MS) + 1) * DAY_MS - NIGERIA_OFFSET, stop = Math.min(end, midnight);
        parts.push([nigeriaDay(at), length ? (stop - at) / length : 1]);
        if (stop >= end) break;
        at = stop;
    }
    let left = profit;
    parts.forEach(([day, share], i) => {
        const amount = i === parts.length - 1 ? left : money(profit * share);
        left = money(left - amount);
        add(days, day, amount);
    });
}

// The record for a session that has none yet. Reads only.
function seed(session, now) {
    const days = {}, summary = sessionSummary(session);
    for (const past of summary.past) {
        // Older summaries measured the balance, which deposits and withdrawals change: left out.
        if (past?.profitBasis !== 'bets' || !Number.isFinite(past.profit) || !(past.endedAt > 0)) continue;
        spread(days, past.startedAt > 0 ? Math.min(past.startedAt, past.endedAt) : past.endedAt, past.endedAt, past.profit);
    }
    if (summary.profit) {
        const last = Math.min(now, Number(session?.automationHistory?.[0]?.at) || Number(session?.stats?.balanceAt) || now);
        spread(days, summary.startedAt > 0 ? Math.min(summary.startedAt, last) : last, last, summary.profit);
    }
    return { since: now, counted: total(session), days, older: 0 };
}

const valid = record => !!record && typeof record === 'object' && Number.isFinite(record.counted) && !!record.days && typeof record.days === 'object';

// Begin the record if there is none. Safe to call often.
function begin(session, now = Date.now()) {
    if (!valid(session.money)) session.money = seed(session, now);
    return session.money;
}

// Add what the betting result moved by since it was last counted. Call it when a bet has settled.
function count(session, now = Date.now()) {
    const record = begin(session, now), change = money(total(session) - record.counted);
    record.counted = total(session);
    if (change) add(record.days, nigeriaDay(now), change);
    else record.days[nigeriaDay(now)] ??= 0;
    const names = Object.keys(record.days).sort();
    while (names.length > KEEP_DAYS) { const day = names.shift(); record.older = money((record.older || 0) + record.days[day]); delete record.days[day]; }
}

// Call just before a wipe sets the betting result back to 0.
function wiped(session, now = Date.now()) {
    count(session, now);
    session.money.counted = 0;
}

// For the monitor; never changes the session. days: [[day, naira], ...], oldest first.
function view(session, now = Date.now()) {
    const record = valid(session?.money) ? session.money : seed(session, now);
    return { since: nigeriaDay(record.since || now), older: record.older || 0, days: Object.entries(record.days).sort((a, b) => a[0] < b[0] ? -1 : 1) };
}

module.exports = { KEEP_DAYS, begin, count, wiped, view, spread };

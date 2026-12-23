'use strict';
// When a plan, extension or licence ends after the owner approves it. Renewing the same thing early
// adds the new days after the current end date, so the member keeps the days already paid for.
const DAY = 86400000, MAX_DAYS = 366;   // the bot accepts extension access up to a year ahead

function endsAt(currentEnd, days, { keep = true, now = Date.now() } = {}) {
    const end = (keep && Number(currentEnd) > now ? Number(currentEnd) : now) + days * DAY;
    if (end > now + MAX_DAYS * DAY) {
        throw Object.assign(new Error('That would run more than a year ahead. Choose fewer months, or untick "Keep the days they have left".'), { status: 400 });
    }
    return end;
}
// Same tier and, for Premium, the same games. A different plan has another price, so it starts today.
function samePlan(plan, tier, games = []) {
    if (!plan || plan.tier !== tier || tier === 'trial') return false;
    return tier === 'elite' || [...(plan.games || [])].sort().join() === [...games].sort().join();
}
module.exports = { endsAt, samePlan, MAX_DAYS };

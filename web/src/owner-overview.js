// Counts behind the owner's Overview: members by plan, plans ending soon and new accounts per week.
const DAY = 86400000;
export const daysLeft = (end, now = Date.now()) => end > now ? Math.ceil((end - now) / DAY) : 0;

export function planOf(user, now = Date.now()) {
  if (user.expiresAt > now && ['elite', 'premium'].includes(user.plan?.tier)) return user.plan.tier;
  if (user.expiresAt > 0 && user.expiresAt <= now) return 'expired';
  return 'free';
}
export function planParts(users, now = Date.now()) {
  const count = key => users.filter(user => planOf(user, now) === key).length;
  return [{ key: 'elite', label: 'Elite', tone: 'gold', count: count('elite') }, { key: 'premium', label: 'Premium', tone: 'green', count: count('premium') },
    { key: 'free', label: 'Free or waiting', tone: 'grey', count: count('free') }, { key: 'expired', label: 'Plan ended', tone: 'red', count: count('expired') }];
}
// Paid plans that end next, soonest first.
export function endingNext(users, now = Date.now()) {
  return users.filter(user => ['elite', 'premium'].includes(planOf(user, now))).sort((a, b) => a.expiresAt - b.expiresAt);
}
// New accounts in each of the last `weeks` seven-day periods, oldest first; the last one ends now.
export function signupWeeks(users, weeks = 8, now = Date.now()) {
  const bars = Array.from({ length: weeks }, (_, i) => ({ label: new Date(now - (weeks - i) * 7 * DAY + DAY).toLocaleDateString('en-GB', { day: 'numeric', month: 'numeric' }), count: 0 }));
  for (const user of users) {
    const age = Math.floor((now - Date.parse(user.createdAt)) / (7 * DAY));
    if (age >= 0 && age < weeks) bars[weeks - 1 - age].count++;
  }
  return bars;
}

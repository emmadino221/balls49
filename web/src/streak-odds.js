// How often losing streaks come if one pick is played on every draw and the draws are random.
// win: the exact chance that a pick wins (the same values as luck-baseline.js; a test compares them).
export const DRAWS_A_DAY = 1728;   // one draw every 50 seconds
export const GAMES = [
  { id: 'betzero', name: 'BetZero', win: 0.5824633276 },
  { id: 'bet49', name: 'Bet49', win: 0.1224489796 },
  { id: 'betzeroSingle', name: 'BetZero Single', win: 0.8775510204 },
  { id: 'rainbow', name: 'Rainbow', win: 0.6492413802 },
  { id: 'totalColor', name: 'Total Color 3-way', win: 0.7467592537 },
  { id: 'totalColor1', name: 'Winning Color', win: 0.2532407463 },
  { id: 'hilo', name: 'High / Low', win: 0.4822210189 },
];
export const PERIODS = [['An hour', 1 / 24], ['A day', 1], ['A week', 7], ['A month', 30], ['A year', 365]];

// The chance that the next `losses` bets all lose, as "1 in N".
export const oneIn = (win, losses) => 1 / (1 - win) ** losses;
// Days between streaks that reach `losses`: each one starts after a win, then loses that many.
export const daysBetween = (win, losses) => oneIn(win, losses) / win / DRAWS_A_DAY;
// The longest streak that comes at least once, on average, in this many days.
export function expected(win, days) {
  let losses = 0;
  while (daysBetween(win, losses + 1) <= days) losses++;
  return losses;
}

export function howOften(days) {
  const times = 1 / days, many = (n, word) => (n === 1 ? `about once a ${word}` : `about every ${n} ${word}s`);
  if (times >= 24 * 40) return 'almost every minute';
  if (times >= 48) return `about every ${Math.round(24 * 60 * days)} minutes`;
  if (times >= 1.5) return times < 2.5 ? 'about twice a day' : `about ${Math.round(times)} times a day`;
  if (days < 11) return many(Math.round(days), 'day');
  if (days < 45) return many(Math.round(days / 7), 'week');
  if (days < 550) return many(Math.round(days / 30.4), 'month');
  return many(Math.round(days / 365), 'year');
}

// Money made or lost between two days, for the owner's automation monitor.
// Days are 'YYYY-MM-DD' (Nigeria). A member's record is { since, older, days: [[day, naira], ...] }.
const round = n => Math.round(n * 100) / 100;
export function moveDay(day, by) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + by)).toISOString().slice(0, 10);
}
const gap = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

export const PRESETS = [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'Last 7 days'], ['month', 'Last 30 days'], ['all', 'Since they started']];
export function presetRange(id, today, first) {
  if (id === 'today') return { from: today, to: today };
  if (id === 'yesterday') return { from: moveDay(today, -1), to: moveDay(today, -1) };
  if (id === 'week') return { from: moveDay(today, -6), to: today };
  if (id === 'month') return { from: moveDay(today, -29), to: today };
  return { from: first || today, to: today, all: true };
}

// The member's result in the range, or null when they have no bets recorded in it.
export function moneyIn(money, { from, to, all }) {
  const days = (money?.days || []).filter(([day]) => day >= from && day <= to);
  if (!days.length && !(all && money?.older)) return null;
  const total = round(days.reduce((sum, [, n]) => sum + n, all ? money.older || 0 : 0));
  const pick = better => days.reduce((best, day) => !best || better(day[1], best[1]) ? day : best, null);
  return { total, days, best: pick((a, b) => a > b), worst: pick((a, b) => a < b), up: days.filter(([, n]) => n > 0).length, down: days.filter(([, n]) => n < 0).length,
    estimated: days.some(([day]) => day < money.since) };
}

// One bar per day; longer ranges use a bar for each 7 or 30 days so the graph stays readable.
export function bars(days, from, to) {
  const length = gap(from, to) + 1, size = length <= 45 ? 1 : length <= 315 ? 7 : 30, list = [];
  for (let i = 0; i < length; i += size) list.push({ from: moveDay(from, i), to: moveDay(from, Math.min(i + size, length) - 1), total: 0, bets: false });
  for (const [day, n] of days) {
    const bar = list[Math.floor(gap(from, day) / size)];
    if (bar) { bar.total = round(bar.total + n); bar.bets = true; }
  }
  return list;
}

// Choosing with two presses on the calendar: the first and the last day, in either order.
export function chooseDay(range, day) {
  if (!range.open) return { from: day, to: day, open: true };
  return day < range.from ? { from: day, to: range.from } : { from: range.from, to: day };
}

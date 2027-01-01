// Small date helpers for the calendar. Days are 'YYYY-MM-DD' and months 'YYYY-MM', with no time zone to shift them.
const utc = (text, options) => new Date(`${text}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });
export const dayText = day => utc(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const monthText = month => utc(`${month}-01`, { month: 'long', year: 'numeric' });

export function moveMonth(month, by) {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}

// The days of a month for a grid of seven that starts on Sunday; null fills the places before the 1st.
export function monthDays(month) {
  const [year, number] = month.split('-').map(Number), before = new Date(Date.UTC(year, number - 1, 1)).getUTCDay();
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return [...Array(before).fill(null), ...Array.from({ length }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
}

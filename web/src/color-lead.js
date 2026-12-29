// Reads the colour counts of the Rainbow analysis tab (color-counts.js on the server).
import { ballColor } from './prediction-graphs.js';

export const COLORS = ['red', 'blue', 'green'];
export const NAMES = { red: 'Red', blue: 'Blue', green: 'Green' };

// The colours with the highest value; none when every value is 0.
export function leaders(values) {
  const max = Math.max(...COLORS.map(c => values[c]));
  return max > 0 ? COLORS.filter(c => values[c] === max) : [];
}

export const LEVELS = [2, 3, 4, 5, 6];
// Draws where a colour had this many balls or more: 3 green balls count for green at 2+ and at 3+.
const atLeast = (period, c, times) => period[c].slice(times).reduce((a, b) => a + b, 0);

export function countRows(period) {
  return LEVELS.map(times => {
    const values = Object.fromEntries(COLORS.map(c => [c, atLeast(period, c, times)]));
    return { times, values, lead: leaders(values) };
  });
}

// A share of the draws. Late in the day one draw moves it by a few hundredths, so it has two decimals; of exactly
// 100 draws it is always a whole number.
export const share = (n, of) => !of ? '--' : of === 100 ? `${n}%` : `${(n / of * 100).toFixed(2)}%`;

// What one draw adds: 'green-2' and 'green-3' for 3 green balls.
export function hitsOf(balls) {
  const out = new Set();
  for (const c of COLORS) {
    const n = balls.filter(ball => ballColor(ball) === c).length;
    for (const times of LEVELS) if (n >= times) out.add(`${c}-${times}`);
  }
  return out;
}

// The pop-up of a count the new draw added to. In the last 100 draws an old draw leaves as a new one
// comes in, so the count itself may not be higher.
export function popText(before, now, c, times) {
  const was = atLeast(before, c, times), is = atLeast(now, c, times);
  return is > was ? `${was} → ${is}` : '+1';
}

export function leadText({ values, lead }, draws) {
  if (!lead.length) return 'No color is leading yet.';
  const names = lead.map(c => NAMES[c]);
  const score = `${values[lead[0]]} of ${draws} draws`;
  if (lead.length === 1) return `${names[0]} is leading: 2 or more balls in ${score}.`;
  return lead.length === 3 ? `All three are level: 2 or more balls in ${score}.` : `${names[0]} and ${names[1].toLowerCase()} are level: 2 or more balls in ${score}.`;
}

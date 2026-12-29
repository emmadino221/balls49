// Reads the colour counts of the Rainbow analysis tab (color-counts.js on the server).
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

// The counts that went up since the last answer: { 'red-2': 34 } holds the count before. Nothing on the first answer,
// or when today has started over.
export function risen(before, now) {
  const out = {};
  if (!before || now.draws < before.draws) return out;
  for (const c of COLORS) for (const times of LEVELS) {
    const was = atLeast(before, c, times);
    if (atLeast(now, c, times) > was) out[`${c}-${times}`] = was;
  }
  return out;
}

export function leadText({ values, lead }, draws) {
  if (!lead.length) return 'No color is leading yet.';
  const names = lead.map(c => NAMES[c]);
  const score = `${values[lead[0]]} of ${draws} draws`;
  if (lead.length === 1) return `${names[0]} is leading: 2 or more balls in ${score}.`;
  return lead.length === 3 ? `All three are level: 2 or more balls in ${score}.` : `${names[0]} and ${names[1].toLowerCase()} are level: 2 or more balls in ${score}.`;
}

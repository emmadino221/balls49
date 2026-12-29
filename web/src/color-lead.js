// Reads the colour counts of the Rainbow analysis tab (color-counts.js on the server).
export const COLORS = ['red', 'blue', 'green'];
export const NAMES = { red: 'Red', blue: 'Blue', green: 'Green' };

// The colours with the highest value; none when every value is 0.
export function leaders(values) {
  const max = Math.max(...COLORS.map(c => values[c]));
  return max > 0 ? COLORS.filter(c => values[c] === max) : [];
}

// One row per count, 2 to 5 balls in a draw, and 6 once it has happened.
export function countRows(period) {
  return [2, 3, 4, 5, 6].map(times => {
    const values = Object.fromEntries(COLORS.map(c => [c, period[c][times]]));
    return { times, values, lead: leaders(values) };
  }).filter(row => row.times < 6 || row.lead.length);
}

// The counts that went up since the last answer: { 'red-2': 34 } holds the count before. Nothing on the first answer,
// or when today has started over.
export function risen(before, now) {
  const out = {};
  if (!before || now.draws < before.draws) return out;
  for (const c of COLORS) for (let times = 2; times <= 6; times++) if (now[c][times] > before[c][times]) out[`${c}-${times}`] = before[c][times];
  return out;
}

// Draws where a colour came out 2 times or more, which is what wins Rainbow.
export function twoOrMore(period) {
  const values = Object.fromEntries(COLORS.map(c => [c, period[c].slice(2).reduce((a, b) => a + b, 0)]));
  return { values, lead: leaders(values) };
}

export function leadText({ values, lead }, draws) {
  if (!lead.length) return 'No color is leading yet.';
  const names = lead.map(c => NAMES[c]);
  const score = `${values[lead[0]]} of ${draws} draws`;
  if (lead.length === 1) return `${names[0]} is leading: 2 times or more in ${score}.`;
  return lead.length === 3 ? `All three are level: 2 times or more in ${score}.` : `${names[0]} and ${names[1].toLowerCase()} are level: 2 times or more in ${score}.`;
}

// Reads "What happened next" for Total Color 3-way, Winning Color and High / Low (total-color-memory.js on the server).
import { verdict } from './color-next.js';

export const OUTCOMES = ['red', 'blue', 'green', 'black'];
export const NAMES = { red: 'Red', blue: 'Blue', green: 'Green', black: 'No winning color' };
// The results of a game, their names, and the colour each is drawn in.
export const COLOR_RESULTS = { list: OUTCOMES, names: NAMES, tone: { red: 'red', blue: 'blue', green: 'green', black: 'black' } };
export const SIDE_RESULTS = { list: ['HIGH', 'LOW', 'MID'], names: { HIGH: 'High', LOW: 'Low', MID: 'Middle' }, tone: { HIGH: 'green', LOW: 'gold', MID: 'black' } };
export const AWAY = ['1 to 3', '4 to 7', '8 or more'];
const awayGroup = n => n <= 3 ? 0 : n <= 7 ? 1 : 2;

// 'Red, blue and green' or 'Red, green and no winning color': the three a pick plays.
export const played = left => OUTCOMES.filter(o => o !== left);
export function playedText(left) { const [a, b, c] = played(left).map((o, i) => i ? NAMES[o].toLowerCase() : NAMES[o]); return `${a}, ${b} and ${c}`; }

// The next result after this one: how often each came.
export function afterRow(next, result, { list } = COLOR_RESULTS) {
  const times = list.reduce((n, o) => n + next.after[result][o], 0);
  return { result, times, parts: list.map(o => ({ id: o, count: next.after[result][o], luck: next.luck[o], verdict: verdict([next.after[result][o], times], next.luck[o]) })) };
}

// The results that did not come in the last draw: how long each has stayed away, and what it did then before.
export function awayCards(next, { list } = COLOR_RESULTS) {
  return list.filter(o => next.now.out[o] > 0).map(o => {
    const [came, times] = next.away[o][awayGroup(next.now.out[o])];
    return { id: o, draws: next.now.out[o], group: AWAY[awayGroup(next.now.out[o])], came, times, luck: next.luck[o], verdict: verdict([came, times], next.luck[o]) };
  });
}

// One plain sentence about everything recorded so far.
export function totalSummary(next, set = COLOR_RESULTS) {
  const { list, names } = set;
  const found = [];
  let ready = 0;
  const check = (v, text) => { if (v !== 'learning') ready++; if (v === 'above' || v === 'below') found.push(`${text} (${v} luck)`); };
  for (const r of list) for (const p of afterRow(next, r, set).parts) check(p.verdict, `${names[p.id].toLowerCase()} after ${names[r].toLowerCase()}`);
  for (const o of list) next.away[o].forEach((cell, g) => check(verdict(cell, next.luck[o]), `${names[o].toLowerCase()} after ${AWAY[g]} draws away`));
  if (found.length) return `Different from luck so far: ${found.join(', ')}. It has to stay that way over many more draws before it means anything.`;
  return ready ? 'So far, the last results have not changed what comes next. Every result here is what luck gives.' : 'Still learning. It needs a few hundred draws before it can compare with luck.';
}

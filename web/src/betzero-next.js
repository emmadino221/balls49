// Reads "What happened next" for BetZero (betzero-memory.js on the server).
import { verdict } from './color-next.js';

export const AWAY = ['1 to 3', '4 to 7', '8 to 14', '15 or more'];
export const NUMBERS = Array.from({ length: 49 }, (_, i) => i + 1);
export const numbersOf = pick => String(pick).split(',').map(Number);
const cellOf = ([came, times], luck) => ({ came, times, verdict: verdict([came, times], luck) });

// The six numbers of the last draw: how often each came out again in the next draw before.
export const lastCards = next => next.now.balls.map(n => ({ number: n, ...cellOf(next.again[n - 1], next.luck.one) }));
export const awayRows = next => AWAY.map((label, i) => ({ label, ...cellOf(next.away[i], next.luck.one) }));

// 'Just came out', 'Away 5 draws': where a picked number stands now.
export const standing = out => out === null ? 'Not seen lately' : out === 0 ? 'Just came out' : `Away ${out} ${out === 1 ? 'draw' : 'draws'}`;

// The numbers that came out the most today, for the gold ring. None while many are level.
export function leaders(counts) {
  const most = Math.max(...counts), lead = NUMBERS.filter(n => counts[n - 1] === most);
  return most > 0 && lead.length <= 5 ? lead : [];
}

// One plain sentence about everything recorded so far.
export function betzeroSummary(next) {
  const found = [];
  let ready = 0;
  const check = (v, text) => { if (v !== 'learning') ready++; if (v === 'above' || v === 'below') found.push(`${text} (${v} luck)`); };
  for (const n of NUMBERS) check(verdict(next.again[n - 1], next.luck.one), `${n} coming out twice in a row`);
  for (const row of awayRows(next)) check(row.verdict, `numbers away for ${row.label} draws`);
  if (found.length) return `Different from luck so far: ${found.join(', ')}. It has to stay that way over many more draws before it means anything.`;
  return ready ? 'So far, what a number did in one draw has not changed what it does in the next. Every result here is what luck gives.' : 'Still learning. It needs a few hundred draws before it can compare with luck.';
}

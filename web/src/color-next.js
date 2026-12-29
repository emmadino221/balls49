import { COLORS, NAMES } from './color-lead.js';

// Reads "What happened next" (color-memory.js on the server).
export const GROUPS = ['0 or 1', '2', '3', '4 or more'];
export const groupOf = balls => balls < 2 ? 0 : Math.min(balls, 4) - 1;
const ENOUGH = 200;

// Is a share really different from luck? Many shares are checked at once, so only a clear difference counts.
export function verdict([came, times], luck) {
  if (times < ENOUGH) return 'learning';
  const z = (came / times - luck) / Math.sqrt(luck * (1 - luck) / times);
  return z > 3.2 ? 'above' : z < -3.2 ? 'below' : 'luck';
}

// The three colours after the last draw: what each did in the draw after the same thing before.
export function nowCards(next) {
  return COLORS.map(c => {
    const balls = next.now.balls[c], cell = next.after[c][groupOf(balls)];
    return { color: c, balls, came: cell[0], times: cell[1], verdict: verdict(cell, next.luck.one) };
  });
}

// Two colours that got +1 together in the last draw, or are level today: the four things the next draw can do.
export function pairCards(next, active = true) {
  const out = [];
  for (const kind of ['together', 'level']) next.pairs.forEach(([a, b], i) => {
    if (active && !next.now[kind][i]) return;
    const counts = next[kind][i], times = counts.reduce((x, y) => x + y, 0), two = `${NAMES[a]} and ${NAMES[b].toLowerCase()}`;
    out.push({ kind, a, b, times, title: kind === 'together' ? `${two} both got +1` : `${two} are level today`,
      parts: [['both', 'Both', 3], ['a', `Only ${NAMES[a].toLowerCase()}`, 1], ['b', `Only ${NAMES[b].toLowerCase()}`, 2], ['none', 'Neither', 0]]
        .map(([id, label, k]) => ({ id, label, count: counts[k], luck: next.luck.pair[k], verdict: verdict([counts[k], times], next.luck.pair[k]) })) });
  });
  return out;
}

// One plain sentence about everything recorded so far.
export function summary(next) {
  const found = [], luck = next.luck.one;
  let ready = 0;
  for (const c of COLORS) next.after[c].forEach((cell, g) => {
    const v = verdict(cell, luck);
    if (v !== 'learning') ready++;
    if (v === 'above' || v === 'below') found.push(`${NAMES[c].toLowerCase()} after ${GROUPS[g]} (${v} luck)`);
  });
  for (const pair of pairCards(next, false)) for (const p of pair.parts) if (p.verdict === 'above' || p.verdict === 'below') found.push(`${p.label.toLowerCase()} after ${pair.title.toLowerCase()} (${p.verdict} luck)`);
  if (found.length) return `Different from luck so far: ${found.join(', ')}. It has to stay that way over many more draws before it means anything.`;
  return ready ? 'So far, what a color did in one draw has not changed what it does in the next. Every result here is what luck gives.' : 'Still learning. It needs a few hundred draws before it can compare with luck.';
}

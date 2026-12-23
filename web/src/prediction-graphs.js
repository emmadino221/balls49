// Numbers behind the Prediction analysis page: finished draws only, never the current pick.
const COLORS = ['red', 'blue', 'green'];
export const NUMBER_GAMES = ['betzero', 'bet49', 'betzeroSingle'];
export const ballColor = n => n === 49 ? 'yellow' : COLORS[(n - 1) % 3];
const validBalls = b => Array.isArray(b) && b.length === 6 && new Set(b).size === 6 && b.every(n => Number.isInteger(n) && n >= 1 && n <= 49);

function picksOf(market, p = {}) {
  const v = p[market];
  if (market === 'totalColor') return v?.status === 'ACTIVE' ? v.topColors || [] : [];
  if (market === 'totalColor1') return v?.status === 'ACTIVE' ? v.top1 || [] : [];
  return (Array.isArray(v) ? v : [v]).filter(x => x !== undefined && x !== null && x !== 'SKIP');
}

// Finished draws of /public-history for one market, oldest first.
export function settledDraws(predictions, market) {
  const rows = new Map();
  for (const p of predictions || []) {
    const drawId = Number(p?.drawId), balls = p?.result?.balls;
    if (p?.status !== 'SETTLED' || !Number.isSafeInteger(drawId) || !validBalls(balls)) continue;
    const outcome = ['WIN', 'LOSS'].includes(p.result[market]) ? p.result[market] : 'SKIP';
    rows.set(drawId, { drawId, balls, total: balls.reduce((a, b) => a + b, 0), outcome, picks: outcome === 'SKIP' ? [] : picksOf(market, p.predicted) });
  }
  return [...rows.values()].sort((a, b) => a.drawId - b.drawId);
}

// Every number 1-49: times drawn, times picked, how many of those picks were right, and the
// longest wait between two appearances.
export function numberStats(rows, market) {
  const stats = Array.from({ length: 49 }, (_, i) => ({ number: i + 1, color: ballColor(i + 1), drawn: 0, picked: 0, right: 0, longestWait: 0, wait: 0 }));
  for (const row of rows) {
    const out = new Set(row.balls);
    for (const s of stats) {
      if (out.has(s.number)) { s.drawn++; s.wait = 0; } else { s.wait++; s.longestWait = Math.max(s.longestWait, s.wait); }
    }
    for (const n of row.picks) {
      const s = stats[n - 1];
      if (s) { s.picked++; if (out.has(n) === (market === 'bet49')) s.right++; }
    }
  }
  return stats.map(({ wait, ...s }) => s);
}

const choose = (n, k) => { let r = 1; for (let i = 0; i < k; i++) r = r * (n - i) / (i + 1); return r; };
// BetZero: how many of the four picked numbers came out, and what luck alone gives.
export function hitSpread(rows) {
  const played = rows.filter(r => r.picks.length === 4), counts = [0, 0, 0, 0, 0];
  for (const r of played) counts[r.picks.filter(n => r.balls.includes(n)).length]++;
  return counts.map((count, k) => ({ label: String(k), count, luck: played.length * choose(4, k) * choose(45, 6 - k) / choose(49, 6) }));
}

// The winning colour of a draw: the one with the most balls, or none ('black') on a tie.
function winningColor(balls) {
  const c = colorCounts(balls), max = Math.max(...COLORS.map(k => c[k])), top = COLORS.filter(k => c[k] === max);
  return top.length === 1 ? top[0] : 'black';
}
const OPTIONS = { rainbow: COLORS, totalColor1: COLORS, totalColor: [...COLORS, 'black'], hilo: ['HIGH', 'LOW'] };
function happened(market, key, row) {
  if (market === 'rainbow') return colorCounts(row.balls)[key] >= 2;
  if (market === 'hilo') return key === 'HIGH' ? row.total >= 152 : row.total <= 148;
  // Total Color 3-way picks three of the four results, so a pick is named by the one it leaves out.
  return market === 'totalColor' ? winningColor(row.balls) !== key : winningColor(row.balls) === key;
}
// Each colour or High / Low pick: how often it would have won in all draws, and when we picked it.
export function pickRecord(rows, market) {
  const picked = r => market === 'totalColor' ? OPTIONS.totalColor.filter(c => !r.picks.includes(c)) : r.picks;
  return OPTIONS[market].map(key => {
    const ours = rows.filter(r => r.picks.length && picked(r).includes(key));
    return { key, picked: ours.length, won: ours.filter(r => r.outcome === 'WIN').length, draws: rows.length, hits: rows.filter(r => happened(market, key, r)).length };
  });
}

// Lengths of the losing runs, counted into at most `most` bars. Skipped draws neither count nor end a run.
export function losingRuns(rows, most = 10) {
  const runs = [];
  let run = 0;
  for (const { outcome } of rows) {
    if (outcome === 'LOSS') run++;
    else if (outcome === 'WIN') { if (run) runs.push(run); run = 0; }
  }
  if (run) runs.push(run);
  const longest = Math.max(0, ...runs), width = Math.max(1, Math.ceil(longest / most));
  return { longest, bars: Array.from({ length: Math.ceil(longest / width) }, (_, i) => {
    const from = i * width + 1, to = from + width - 1;
    return { label: width === 1 ? String(from) : `${from}-${to}`, count: runs.filter(n => n >= from && n <= to).length };
  }) };
}

// Win rate of the last `window` results, at every result.
export function rollingRate(rows, window = 50) {
  const played = rows.filter(r => r.outcome !== 'SKIP'), points = [];
  let wins = 0;
  played.forEach((r, i) => {
    if (r.outcome === 'WIN') wins++;
    if (i >= window && played[i - window].outcome === 'WIN') wins--;
    if (i >= window - 1) points.push({ label: `Draw #${r.drawId}`, value: wins / window });
  });
  return points;
}

export function colorCounts(balls) {
  const c = { red: 0, blue: 0, green: 0, yellow: 0 };
  for (const n of balls) c[ballColor(n)]++;
  return c;
}

// Numbers for the Lab's market dashboard, from the site's 30-day per-draw history
// (/public-time-history). Forward results only: each pick was made before its draw.
// Skipped draws are not wins or losses and do not break or extend a losing run.
import { historyTime } from './time-performance.js';

export const MARKETS = [
  ['betzero', 'BetZero'], ['bet49', 'Bet49'], ['betzeroSingle', 'BetZero Single'], ['rainbow', 'Rainbow'],
  ['totalColor1', 'Winning Color'], ['totalColor', 'Total Color 3-way'], ['hilo', 'High / Low'],
];
const OUTCOME = { W: 'WIN', L: 'LOSS', S: 'SKIP' };
const Z_LIMIT = 1.96;      // about 1 chance in 20 of a gap this size by luck alone
const MIN_RESULTS = 30;    // fewer settled results are too few to compare with luck

const nigeriaDay = time => new Date(time + 3600000).toISOString().slice(0, 10);

// data: { markets, rows: [drawId, drawDate, codes, chances?] } as the API sends it.
export function parseTimeHistory(data) {
  if (!Array.isArray(data?.rows) || !Array.isArray(data?.markets)) throw new Error('History response is incomplete.');
  return data.rows.map(([drawId, drawDate, codes, chances]) => {
    const parts = typeof chances === 'string' ? chances.split(',') : null;
    const parsed = historyTime(drawDate);
    return {
      drawId: Number(drawId), time: parsed?.time ?? null,
      result: Object.fromEntries(data.markets.map((m, i) => [m, OUTCOME[String(codes)[i]] || 'PENDING'])),
      luck: Object.fromEntries(data.markets.map((m, i) => {
        const value = parts?.[i] ? Number(parts[i]) : null;
        return [m, Number.isFinite(value) && value > 0 && value < 1 ? value : null];
      })),
    };
  });
}

function verdict(n, wins, luckN, luckWins, luckSum, luckVar) {
  if (!luckN) return { key: 'none', text: 'No luck data yet' };
  if (luckN < MIN_RESULTS) return { key: 'small', text: 'Too few results' };
  const z = luckVar > 0 ? (luckWins - luckSum) / Math.sqrt(luckVar) : 0;
  if (z >= Z_LIMIT) return { key: 'above', text: 'Above luck', z };
  if (z <= -Z_LIMIT) return { key: 'below', text: 'Below luck', z };
  return { key: 'luck', text: 'Within luck', z };
}

// Draws inside the chosen range: the last `days` days (0 = all kept), with `since` only draws from
// that time on, and with `fromDraw` only from that draw number on. Draws without a usable time are
// kept only when no time range is set.
function inRange(r, { days = 0, since = null, fromDraw = null, now = Date.now() } = {}) {
  if (fromDraw && r.drawId < fromDraw) return false;
  const cutoff = Math.max(days ? now - days * 86400000 : -Infinity, since ?? -Infinity);
  return r.time === null ? cutoff === -Infinity : r.time >= cutoff;
}

// records: parseTimeHistory() output.
export function marketSummary(records, market, { days = 0, since = null, fromDraw = null, now = Date.now(), recent = 40 } = {}) {
  const rows = [...new Map(records.filter(r => r.drawId > 0).map(r => [r.drawId, r])).values()]
    .filter(r => inRange(r, { days, since, fromDraw, now }))
    .sort((a, b) => a.drawId - b.drawId);
  let wins = 0, losses = 0, skips = 0, run = 0, worst = 0;
  let luckN = 0, luckWins = 0, luckSum = 0, luckVar = 0;
  const daily = new Map();
  for (const r of rows) {
    const outcome = r.result[market];
    if (outcome === 'SKIP') { skips++; continue; }
    if (outcome !== 'WIN' && outcome !== 'LOSS') continue;
    const win = outcome === 'WIN';
    if (win) { wins++; run = 0; } else { losses++; run++; worst = Math.max(worst, run); }
    const chance = r.luck?.[market];
    if (chance !== null && chance !== undefined) {
      luckN++; luckSum += chance; luckVar += chance * (1 - chance); if (win) luckWins++;
    }
    if (r.time !== null) {
      const key = nigeriaDay(r.time);
      if (!daily.has(key)) daily.set(key, { day: key, n: 0, wins: 0, luckN: 0, luckSum: 0, worst: 0, run: 0 });
      const d = daily.get(key);
      d.n++; if (win) { d.wins++; d.run = 0; } else { d.run++; d.worst = Math.max(d.worst, d.run); }
      if (chance !== null && chance !== undefined) { d.luckN++; d.luckSum += chance; }
    }
  }
  const settled = wins + losses;
  const strip = rows.filter(r => ['WIN', 'LOSS', 'SKIP'].includes(r.result[market])).slice(-recent)
    .map(r => ({ drawId: r.drawId, time: r.time, outcome: r.result[market] }));
  return {
    market, name: MARKETS.find(m => m[0] === market)?.[1] || market,
    settled, wins, losses, skips,
    winRate: settled ? wins / settled : null,
    luckRate: luckN ? luckSum / luckN : null,
    losingRunNow: run, worstLosingRun: worst,
    verdict: verdict(settled, wins, luckN, luckWins, luckSum, luckVar),
    daily: [...daily.values()].sort((a, b) => a.day.localeCompare(b.day)).map(d => ({
      day: d.day, n: d.n, wins: d.wins, winRate: d.n ? d.wins / d.n : null,
      luckRate: d.luckN ? d.luckSum / d.luckN : null, worstLosingRun: d.worst,
    })),
    recent: strip,
    first: rows.find(r => r.time !== null)?.time ?? null,
  };
}

// Markets with enough results to compare with luck, best against luck first (win rate minus luck).
// "Best against luck" on the Statistics Analysis page is the first; the automation's "Follow best
// against luck" uses the same order (best-against-luck.js).
export function rankAgainstLuck(markets) {
  return markets.filter(m => m.settled >= MIN_RESULTS && m.winRate !== null && m.luckRate !== null)
    .map((m, i) => ({ m, i, gap: m.winRate - m.luckRate }))
    .sort((a, b) => b.gap - a.gap || a.i - b.i).map(x => x.m);
}

export function dashboard(records, options = {}) {
  const markets = MARKETS.map(([id]) => marketSummary(records, id, options));
  const draws = new Set(records.filter(r => r.drawId > 0 && inRange(r, options)).map(r => r.drawId)).size;
  const best = rankAgainstLuck(markets)[0] || null;
  const longest = markets.reduce((a, b) => b.losingRunNow > (a?.losingRunNow ?? -1) ? b : a, null);
  return { markets, draws, best, longestRunNow: longest };
}

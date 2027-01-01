// Numbers behind the graphs on Time analysis, Gap analysis and Results. Finished draws only.
import { historyTime } from './time-performance.js';

// One row per Nigeria day, newest first, with 24 hours each. `level` says how far the hour's wins sit
// from luck, from -1 (worse) to 1 (better), sized by what chance usually gives for that many draws.
export function dayHours(records, market, days = 0, now = Date.now()) {
  const map = new Map(), cutoff = days ? Math.floor((now - days * 86400000) / 3600000) * 3600000 : -Infinity;
  for (const r of records) {
    const time = historyTime(r.drawDate)?.time, outcome = r.result?.[market], chance = Number(r.luck?.[market]);
    if (!Number.isFinite(time) || time > now || time < cutoff || (outcome !== 'WIN' && outcome !== 'LOSS')) continue;
    const local = new Date(time + 3600000), day = local.toISOString().slice(0, 10);
    if (!map.has(day)) map.set(day, Array.from({ length: 24 }, (_, hour) => ({ hour, n: 0, wins: 0, luckN: 0, luckWins: 0, luckSum: 0, luckVar: 0 })));
    const h = map.get(day)[local.getUTCHours()], win = outcome === 'WIN' ? 1 : 0;
    h.n++; h.wins += win;
    if (chance > 0 && chance < 1) { h.luckN++; h.luckWins += win; h.luckSum += chance; h.luckVar += chance * (1 - chance); }
  }
  return [...map].sort(([a], [b]) => b.localeCompare(a)).map(([day, hours]) => ({ day, hours: hours.map(h => ({
    hour: h.hour, n: h.n, wins: h.wins, rate: h.n ? h.wins / h.n : null, luck: h.luckN ? h.luckSum / h.luckN : null,
    level: h.luckN >= 5 ? Math.max(-1, Math.min(1, (h.luckWins - h.luckSum) / Math.sqrt(h.luckVar) / 2.5)) : null,
  })) }));
}

// The saved draws of a longer range: today (Nigeria time), the last 7 days, or all of them.
export function drawsInRange(records, range, now = Date.now()) {
  const from = range === 'today' ? Math.floor((now + 3600000) / 86400000) * 86400000 - 3600000 : range === 'week' ? now - 7 * 86400000 : null;
  return from === null ? records : records.filter(r => r.time !== null && r.time >= from);
}

// Every winning and losing run, oldest first. Skipped draws neither count nor end a run;
// a missing or unfinished draw does end it.
export function runsInOrder(predictions, market) {
  const rows = [...new Map((predictions || []).map(p => [Number(p.drawId), p.result?.[market]])).entries()]
    .filter(([id]) => Number.isSafeInteger(id)).sort((a, b) => a[0] - b[0]);
  const runs = [];
  let open = null, last = null;
  for (const [id, outcome] of rows) {
    if (last !== null && id !== last + 1) open = null;
    last = id;
    if (outcome === 'SKIP') continue;
    if (outcome !== 'WIN' && outcome !== 'LOSS') { open = null; continue; }
    if (open?.type === outcome) { open.length++; open.to = id; }
    else runs.push(open = { type: outcome, length: 1, from: id, to: id });
  }
  return runs;
}

// Streak lengths ({ level, count }) grouped into at most `most` bars.
export function lengthBars(rows, most = 10) {
  const longest = Math.max(0, ...rows.filter(r => r.count > 0).map(r => r.level)), width = Math.max(1, Math.ceil(longest / most));
  return Array.from({ length: Math.ceil(longest / width) }, (_, i) => {
    const from = i * width + 1, to = from + width - 1;
    return { label: width === 1 ? String(from) : `${from}-${to}`, count: rows.reduce((n, r) => n + (r.level >= from && r.level <= to ? r.count : 0), 0) };
  });
}

// How far each side's win rate sits from luck, and how far chance alone usually moves it (95%).
export function luckGaps(markets) {
  const side = (kind, s) => s.draws && Number.isFinite(s.luckRate) && Number.isFinite(s.winRate)
    ? [{ kind, gap: s.winRate - s.luckRate, chance: 1.96 * Math.sqrt(s.luckRate * (1 - s.luckRate) / s.draws) }] : [];
  return markets.map(m => ({ name: m.name, bars: [...side('play', m.play), ...side('wait', m.wait)] })).filter(r => r.bars.length);
}

// PLAY win rate minus WAIT win rate, for games with no exact luck figure.
export function playWaitGaps(markets) {
  return markets.filter(m => m.play.rounds && m.wait.rounds).map(m => {
    const p = (m.play.wins + m.wait.wins) / (m.play.rounds + m.wait.rounds);
    return { name: m.name, bars: [{ gap: m.play.winRate - m.wait.winRate, chance: 1.96 * Math.sqrt(p * (1 - p) * (1 / m.play.rounds + 1 / m.wait.rounds)) }] };
  });
}

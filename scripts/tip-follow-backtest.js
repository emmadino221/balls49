// What "follow the auto tip" would have done on past draws. Each call uses only earlier draws.
const path = require('path'), fs = require('fs');
// Usage: node scripts/tip-follow-backtest.js [draws=1500]. About 0.2 s per draw.
const repo = path.join(__dirname, '..'), N = Number(process.argv[2] || 1500);
const { marketInsights } = require(path.join(repo, 'assistant-insights'));
let h = JSON.parse(fs.readFileSync(path.join(repo, 'predictions.json'))); h = Array.isArray(h) ? h : h.predictions;
const MK = ['betzero', 'bet49', 'rainbow', 'hilo', 'totalColor', 'totalColor1'];
// [decimal odds, selections staked]
const ECON = { betzero: [1.65, 1], bet49: [7.8, 1], rainbow: [1.5, 1], hilo: [2, 1], totalColor: [3.8, 3], totalColor1: [3.8, 1] };
const pnl = (m, win) => { const [o, c] = ECON[m]; return win ? o - c : -c; };
const fresh = () => ({ bets: 0, wins: 0, profit: 0, run: 0, worstRun: 0 });
const add = (s, m, win) => { s.bets++; if (win) { s.wins++; s.run = 0; } else { s.run++; s.worstRun = Math.max(s.worstRun, s.run); } s.profit += pnl(m, win); };
const every = Object.fromEntries(MK.map(m => [m, fresh()])), chosen = Object.fromEntries(MK.map(m => [m, fresh()]));
const all = fresh(), allBy = {};
const calls = [];
const end = Math.min(N, h.length - 1500);
for (let i = end - 1; i >= 0; i--) {          // oldest first
  const rec = h[i], res = rec.result; if (!res) continue;
  const now = Date.parse(rec.timestamp);
  const ins = marketInsights(h.slice(i + 1), now).markets;
  let best = null;
  for (const m of MK) {
    const out = res[m]; if (out !== 'WIN' && out !== 'LOSS') continue;   // no pick that draw
    add(every[m], m, out === 'WIN');
    const c = ins[m]?.ownCall; if (c?.call !== 'PLAY') continue;
    add(chosen[m], m, out === 'WIN');
    if (!best || c.score > best.score) best = { m, score: c.score, win: out === 'WIN' };
  }
  if (best) { add(all, best.m, best.win); allBy[best.m] = (allBy[best.m] || 0) + 1; }
  calls.push(rec.drawId);
}
const fmt = s => ({ bets: s.bets, winRate: s.bets ? +(s.wins / s.bets * 100).toFixed(1) : null, profitUnits: +s.profit.toFixed(1), worstLosingRun: s.worstRun });
const out = { draws: calls.length, from: calls[0], to: calls[calls.length - 1], every: {}, chosen: {}, all: { ...fmt(all), gamesPicked: allBy } };
for (const m of MK) { out.every[m] = fmt(every[m]); out.chosen[m] = fmt(chosen[m]); }
console.log(JSON.stringify(out, null, 1));

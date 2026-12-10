import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest } from '../auth.js';
import { strategies, buildSequence } from './CalculatorPage.jsx';
import './journal.css';

// Betting journal: each member records their own sessions. Stored on the server under their account.
const MARKETS = [
  ['betzero', 'BetZero'], ['bet49', 'Bet49'], ['betzeroSingle', 'BetZero Single'], ['rainbow', 'Rainbow Color'],
  ['totalColor', 'Total Color (3-way)'], ['totalColor1', 'Winning Color'], ['hilo', 'High / Low'],
  ['mixed', 'Several markets'], ['other', 'Other'],
];
const MARKET_NAME = Object.fromEntries(MARKETS);
const MOODS = [['calm', 'Calm'], ['confident', 'Confident'], ['tired', 'Tired'], ['frustrated', 'Frustrated'], ['chasing', 'Chasing losses']];
const MOOD_NAME = Object.fromEntries(MOODS);
const PERIODS = [['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['all', 'All time']];
const DAY = 86400000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const naira = (value, { sign = false, compact = false } = {}) => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '–';
  const abs = Math.abs(value);
  const text = compact && abs >= 1000
    ? new Intl.NumberFormat('en-NG', { notation: 'compact', maximumFractionDigits: 1 }).format(abs)
    : abs.toLocaleString('en-NG', { maximumFractionDigits: 2 });
  return `${value < 0 ? '−' : sign && value > 0 ? '+' : ''}₦${text}`;
};
const pct = value => Number.isFinite(value) ? `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value * 100).toFixed(1)}%` : '–';
const tone = value => value > 0 ? 'is-up' : value < 0 ? 'is-down' : '';
const dateLabel = time => new Date(time).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const toLocalInput = time => { const d = new Date(time - new Date(time).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); };
const sum = list => list.reduce((a, b) => a + b, 0);

// Staking plans, using the Martingale Calculator's own formulas so the numbers always match it.
const STAKING = [['martingale', 'Normal martingale'], ['accumulating', 'Accumulating profit']];
const STAKING_NAME = Object.fromEntries(STAKING);
const STAKING_HELP = {
  martingale: 'A win recovers your losses plus the first stake’s profit.',
  accumulating: 'Each loss adds one base stake to the profit you win back.',
};
// For each market: the calculator strategy for normal martingale, and for accumulating profit
// ([strategy, use the accumulating formula]). Several markets and Other use 2.0 odds.
const MARKET_PLANS = {
  betzero: { martingale: 'betzero', accumulating: ['betzero', true] },
  betzeroSingle: { martingale: 'betzeroSingle', accumulating: ['betzeroSingle', true] },
  bet49: { martingale: 'bet49', accumulating: ['bet49Accumulating', false] },
  rainbow: { martingale: 'rainbow', accumulating: ['rainbow', true] },
  hilo: { martingale: 'hilo', accumulating: ['hilo', true] },
  totalColor: { martingale: 'totalColor', accumulating: null },
  totalColor1: { martingale: 'totalColor1', accumulating: ['totalColor1Accumulating', false] },
};
const planFor = market => MARKET_PLANS[market] || { martingale: 'custom', accumulating: ['custom', true] };
const supportsAccumulating = market => !!planFor(market).accumulating && market !== 'mixed';
const effectiveStaking = (market, staking) => staking === 'accumulating' && supportsAccumulating(market) ? 'accumulating' : 'martingale';
function stakeSequence(market, staking, base, steps) {
  const plan = planFor(market);
  const [id, accumulating] = effectiveStaking(market, staking) === 'accumulating' ? plan.accumulating : [plan.martingale, false];
  const strategy = strategies.find(item => item.id === id);
  const result = buildSequence(strategy, base, steps, 2, accumulating);
  return { odds: result.odds, bets: result.bets.filter(row => !row.gap), total: result.total, overflow: result.overflow || result.invalidStake };
}

function blankForm() {
  return { id: null, playedAt: toLocalInput(Date.now()), market: 'hilo', startCapital: '', endCapital: '', baseStake: '', staking: 'martingale', maxStep: '1', bets: '', wins: '', mood: '', followedPlan: '', note: '' };
}

function summarize(entries) {
  const ordered = [...entries].sort((a, b) => a.playedAt - b.playedAt);
  let running = 0, peak = 0, maxDrawdown = 0;
  const curve = ordered.map(entry => {
    running += entry.profit;
    peak = Math.max(peak, running);
    maxDrawdown = Math.max(maxDrawdown, peak - running);
    return { entry, total: running, drawdown: running - peak };
  });
  const wins = entries.filter(e => e.profit > 0).length;
  let streak = 0;
  for (let i = ordered.length - 1; i >= 0; i--) {
    const up = ordered[i].profit > 0;
    if (ordered[i].profit === 0) break;
    if (streak === 0) streak = up ? 1 : -1;
    else if ((streak > 0) === up) streak += up ? 1 : -1;
    else break;
  }
  const best = entries.reduce((a, b) => !a || b.profit > a.profit ? b : a, null);
  const worst = entries.reduce((a, b) => !a || b.profit < a.profit ? b : a, null);
  return {
    curve, net: running, maxDrawdown, streak, best, worst,
    winRate: entries.length ? wins / entries.length : null,
    avgReturn: entries.length ? sum(entries.map(e => e.profit / e.startCapital)) / entries.length : null,
    deepest: entries.length ? Math.max(...entries.map(e => e.maxStep)) : null,
    avgStep: entries.length ? sum(entries.map(e => e.maxStep)) / entries.length : null,
  };
}

function insights(entries) {
  if (entries.length < 3) return [];
  const out = [];
  const avg = list => list.length ? Math.round(sum(list.map(e => e.profit)) / list.length) : null;
  const kept = entries.filter(e => e.followedPlan === true), broke = entries.filter(e => e.followedPlan === false);
  if (kept.length && broke.length) {
    out.push({ title: 'Your plan', text: `Sessions where you kept to your plan averaged ${naira(avg(kept), { sign: true })}. Sessions where you didn’t averaged ${naira(avg(broke), { sign: true })}.`, value: avg(kept) - avg(broke) });
  }
  const deep = entries.filter(e => e.maxStep >= 6);
  if (deep.length) {
    const net = sum(deep.map(e => e.profit));
    out.push({ title: 'Deep steps', text: `${deep.length} session${deep.length === 1 ? '' : 's'} reached step 6 or higher, for a total of ${naira(net, { sign: true })}. Each step doubles the stake, so these carry most of the risk.`, value: net });
  }
  const byMarket = MARKETS.map(([id, name]) => ({ name, list: entries.filter(e => e.market === id) })).filter(m => m.list.length >= 2);
  if (byMarket.length >= 2) {
    const ranked = byMarket.map(m => ({ ...m, net: sum(m.list.map(e => e.profit)) })).sort((a, b) => b.net - a.net);
    out.push({ title: 'Markets', text: `${ranked[0].name} is your strongest market (${naira(ranked[0].net, { sign: true })}); ${ranked.at(-1).name} is your weakest (${naira(ranked.at(-1).net, { sign: true })}).`, value: ranked[0].net });
  }
  const plans = STAKING.map(([id, name]) => ({ name, list: entries.filter(e => (e.staking || 'martingale') === id) })).filter(p => p.list.length >= 2);
  if (plans.length === 2) {
    const [a, b] = plans.map(p => ({ ...p, avg: avg(p.list) }));
    out.push({ title: 'Staking plan', text: `${a.name} sessions averaged ${naira(a.avg, { sign: true })}; ${b.name.toLowerCase()} sessions averaged ${naira(b.avg, { sign: true })}.`, value: Math.max(a.avg, b.avg) });
  }
  const moods = MOODS.map(([id, name]) => ({ name, list: entries.filter(e => e.mood === id) })).filter(m => m.list.length >= 2);
  if (moods.length >= 2) {
    const worst = moods.map(m => ({ ...m, avg: avg(m.list) })).sort((a, b) => a.avg - b.avg)[0];
    if (worst.avg < 0) out.push({ title: 'Mood', text: `When you felt ${worst.name.toLowerCase()}, sessions averaged ${naira(worst.avg, { sign: true })}. Consider not playing in that state.`, value: worst.avg });
  }
  const days = WEEKDAYS.map((name, i) => ({ name, list: entries.filter(e => new Date(e.playedAt).getDay() === i) })).filter(d => d.list.length >= 2);
  if (days.length >= 2) {
    const ranked = days.map(d => ({ ...d, net: sum(d.list.map(e => e.profit)) })).sort((a, b) => b.net - a.net);
    out.push({ title: 'Days', text: `Your best day is ${ranked[0].name} (${naira(ranked[0].net, { sign: true })}); your worst is ${ranked.at(-1).name} (${naira(ranked.at(-1).net, { sign: true })}).`, value: ranked[0].net });
  }
  return out;
}

// ---------- Charts ----------
function useHover(count, padLeft, plotWidth, width) {
  const ref = useRef(null);
  const [index, setIndex] = useState(null);
  const onMove = event => {
    const box = ref.current?.getBoundingClientRect();
    if (!box || count < 1) return;
    const x = (event.clientX - box.left) * (width / box.width) - padLeft;
    setIndex(Math.max(0, Math.min(count - 1, Math.round(count === 1 ? 0 : x / plotWidth * (count - 1)))));
  };
  return { ref, index, onMove, onLeave: () => setIndex(null) };
}

function niceTicks(min, max, count = 4) {
  if (min === max) { min -= 1; max += 1; }
  const step0 = (max - min) / count, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= step0);
  const ticks = [];
  const top = Math.ceil(max / step - 1e-9) * step;
  for (let v = Math.floor(min / step) * step; v <= top + step * 1e-9; v += step) ticks.push(Math.round(v * 100) / 100);
  return ticks;
}

function BankrollChart({ curve }) {
  const W = 760, H = 250, DH = 96, padL = 64, padR = 16, padT = 16, padB = 26;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const values = [0, ...curve.map(p => p.total)];
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const lo = ticks[0], hi = ticks.at(-1);
  const x = i => padL + (curve.length === 1 ? plotW / 2 : i / (curve.length - 1) * plotW);
  const y = v => padT + (hi - v) / (hi - lo) * plotH;
  const hover = useHover(curve.length, padL, plotW, W);
  const line = curve.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.total).toFixed(1)}`).join('');
  const area = `${line}L${x(curve.length - 1)},${y(0)}L${x(0)},${y(0)}Z`;
  const ddLo = Math.min(-1, ...curve.map(p => p.drawdown));
  const ddTicks = niceTicks(ddLo, 0, 2);
  const dy = v => 10 + (0 - v) / (0 - ddTicks[0]) * (DH - 26);
  const ddPath = curve.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${dy(p.drawdown).toFixed(1)}`).join('') + `L${x(curve.length - 1)},${dy(0)}L${x(0)},${dy(0)}Z`;
  const point = hover.index !== null ? curve[hover.index] : null;
  const labelEvery = Math.max(1, Math.ceil(curve.length / 6));
  return <div className="journal-chart-stack">
    <div className="journal-chart-frame" onPointerMove={hover.onMove} onPointerLeave={hover.onLeave}>
      <svg ref={hover.ref} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Running profit after each session. Now ${naira(curve.at(-1).total, { sign: true })}.`}>
        <defs><linearGradient id="journal-area" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--journal-accent)" stopOpacity=".28" /><stop offset="1" stopColor="var(--journal-accent)" stopOpacity="0" /></linearGradient></defs>
        {ticks.map(t => <g key={t}><line className={t === 0 ? 'journal-zero' : 'journal-grid'} x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} /><text className="journal-axis" x={padL - 8} y={y(t) + 4} textAnchor="end">{naira(t, { compact: true })}</text></g>)}
        {curve.map((p, i) => i % labelEvery === 0 || i === curve.length - 1 ? <text key={p.entry.id} className="journal-axis" x={x(i)} y={H - 6} textAnchor="middle">{new Date(p.entry.playedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</text> : null)}
        <path d={area} fill="url(#journal-area)" />
        <path d={line} className="journal-line" />
        {curve.length <= 60 && curve.map((p, i) => <circle key={p.entry.id} cx={x(i)} cy={y(p.total)} r="3.2" className={`journal-dot ${tone(p.entry.profit)}`} />)}
        {point && <g><line className="journal-cross" x1={x(hover.index)} x2={x(hover.index)} y1={padT} y2={padT + plotH} /><circle cx={x(hover.index)} cy={y(point.total)} r="6" className="journal-focus" /></g>}
      </svg>
      {point && <div className="journal-tip" style={{ left: `${x(hover.index) / W * 100}%` }}>
        <strong>{dateLabel(point.entry.playedAt)}</strong>
        <span>{MARKET_NAME[point.entry.market]} · step {point.entry.maxStep}</span>
        <span>Session <b className={tone(point.entry.profit)}>{naira(point.entry.profit, { sign: true })}</b></span>
        <span>Running total <b>{naira(point.total, { sign: true })}</b></span>
      </div>}
    </div>
    <div className="journal-drawdown">
      <span className="journal-chart-label">Drawdown: how far below your best total you were</span>
      <svg viewBox={`0 0 ${W} ${DH}`} role="img" aria-label="Drawdown below the highest running total after each session">
        {ddTicks.map(t => <g key={t}><line className={t === 0 ? 'journal-zero' : 'journal-grid'} x1={padL} x2={W - padR} y1={dy(t)} y2={dy(t)} /><text className="journal-axis" x={padL - 8} y={dy(t) + 4} textAnchor="end">{naira(t, { compact: true })}</text></g>)}
        <path d={ddPath} className="journal-dd" />
        {point && <line className="journal-cross" x1={x(hover.index)} x2={x(hover.index)} y1={10} y2={DH - 16} />}
      </svg>
    </div>
  </div>;
}

function MarketBars({ entries }) {
  const rows = MARKETS.map(([id, name]) => {
    const list = entries.filter(e => e.market === id);
    return { id, name, count: list.length, net: sum(list.map(e => e.profit)) };
  }).filter(r => r.count).sort((a, b) => b.net - a.net);
  const max = Math.max(1, ...rows.map(r => Math.abs(r.net)));
  return <ul className="journal-bars" aria-label="Net profit by market">
    {rows.map(r => <li key={r.id} title={`${r.name}: ${naira(r.net, { sign: true })} over ${r.count} session${r.count === 1 ? '' : 's'}`}>
      <span className="journal-bar-name">{r.name}<small>{r.count} session{r.count === 1 ? '' : 's'}</small></span>
      <span className="journal-bar-track">
        <span className={`journal-bar ${r.net < 0 ? 'is-down' : 'is-up'}`} style={{ width: `${Math.abs(r.net) / max * 50}%`, [r.net < 0 ? 'right' : 'left']: '50%' }} />
      </span>
      <b className={tone(r.net)}>{naira(r.net, { sign: true, compact: true })}</b>
    </li>)}
  </ul>;
}

function StepChart({ entries }) {
  const deepest = Math.max(...entries.map(e => e.maxStep), 4);
  const rows = Array.from({ length: deepest }, (_, i) => {
    const list = entries.filter(e => e.maxStep === i + 1);
    return { step: i + 1, count: list.length, avg: list.length ? Math.round(sum(list.map(e => e.profit)) / list.length) : null };
  });
  const max = Math.max(...rows.map(r => r.count), 1);
  const [active, setActive] = useState(null);
  const shown = active !== null ? rows[active] : null;
  return <div className="journal-steps">
    <div className="journal-step-bars" role="list" aria-label="Sessions by highest martingale step reached">
      {rows.map((r, i) => <button type="button" role="listitem" key={r.step} className={`journal-step${r.step >= 6 ? ' is-deep' : ''}${active === i ? ' is-active' : ''}`}
        onPointerEnter={() => setActive(i)} onPointerLeave={() => setActive(null)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}
        aria-label={`Step ${r.step}: ${r.count} session${r.count === 1 ? '' : 's'}${r.avg !== null ? `, average ${naira(r.avg, { sign: true })}` : ''}`}>
        <span className="journal-step-fill" style={{ height: `${r.count / max * 100}%` }} />
        <span className="journal-step-label">{r.step}</span>
      </button>)}
    </div>
    <p className="journal-step-readout" aria-live="polite">{shown
      ? <>Step {shown.step}: <b>{shown.count}</b> session{shown.count === 1 ? '' : 's'}{shown.avg !== null && <>, average <b className={tone(shown.avg)}>{naira(shown.avg, { sign: true })}</b></>}</>
      : 'Point at a bar to see the sessions that stopped at that step.'}</p>
  </div>;
}

function ProfitCalendar({ entries }) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  // Five weeks, Sunday to Saturday, ending with the current week.
  const start = new Date(today); start.setDate(today.getDate() - today.getDay() - 28);
  const days = [];
  for (const d = new Date(start); d <= today; d.setDate(d.getDate() + 1)) {
    const list = entries.filter(e => { const p = new Date(e.playedAt); p.setHours(0, 0, 0, 0); return p.getTime() === d.getTime(); });
    days.push({ time: d.getTime(), count: list.length, net: sum(list.map(e => e.profit)) });
  }
  const max = Math.max(1, ...days.map(d => Math.abs(d.net)));
  return <div className="journal-calendar">
    <div className="journal-calendar-head">{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={i} aria-hidden="true">{d}</span>)}</div>
    <div className="journal-calendar-grid">
      {days.map(d => {
        const label = `${new Date(d.time).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}: ${d.count ? `${naira(d.net, { sign: true })} from ${d.count} session${d.count === 1 ? '' : 's'}` : 'no sessions'}`;
        const strength = d.count ? .25 + .75 * Math.abs(d.net) / max : 0;
        return <span key={d.time} title={label} aria-label={label} role="img"
          className={`journal-day${d.count ? d.net >= 0 ? ' is-up' : ' is-down' : ''}${d.time === today.getTime() ? ' is-today' : ''}`}
          style={{ '--strength': strength }}>{new Date(d.time).getDate()}</span>;
      })}
    </div>
    <div className="journal-calendar-key"><span><i className="journal-key is-up" />Profit day</span><span><i className="journal-key is-down" />Loss day</span><span>Darker means a bigger amount</span></div>
  </div>;
}

// ---------- Entry form ----------
function EntryDialog({ open, form, setForm, onClose, onSave, saving, error }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  const set = key => event => setForm(current => ({ ...current, [key]: event.target.value }));
  const start = Number(form.startCapital), end = Number(form.endCapital), base = Number(form.baseStake), step = Number(form.maxStep);
  const profit = form.startCapital !== '' && form.endCapital !== '' ? end - start : null;
  const staking = effectiveStaking(form.market, form.staking);
  const sequence = base > 0 && step > 0 ? stakeSequence(form.market, staking, base, step) : null;
  const stakes = sequence && !sequence.overflow ? sequence.bets.map(row => row.bet) : [];
  const atRisk = stakes.length ? sequence.total : 0;
  return <dialog ref={ref} className="journal-dialog" onClose={onClose} aria-labelledby="journal-form-title">
    <form method="dialog" onSubmit={event => { event.preventDefault(); onSave(); }}>
      <header><h2 id="journal-form-title">{form.id ? 'Edit session' : 'Add a session'}</h2><button type="button" className="journal-icon-button" onClick={onClose} aria-label="Close">×</button></header>
      <div className="journal-form-grid">
        <label>When you played<input type="datetime-local" required value={form.playedAt} onChange={set('playedAt')} /></label>
        <label>Market<select value={form.market} onChange={set('market')}>{MARKETS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label>Starting capital (₦)<input type="number" inputMode="decimal" min="1" step="any" required value={form.startCapital} onChange={set('startCapital')} /></label>
        <label>Ending capital (₦)<input type="number" inputMode="decimal" min="0" step="any" required value={form.endCapital} onChange={set('endCapital')} /></label>
        <label>Base stake (₦)<input type="number" inputMode="decimal" min="1" step="any" required value={form.baseStake} onChange={set('baseStake')} /></label>
        <label>Highest martingale step reached<select value={form.maxStep} onChange={set('maxStep')}>{Array.from({ length: 20 }, (_, i) => <option key={i} value={i + 1}>Step {i + 1}</option>)}</select></label>
        <fieldset className="journal-wide journal-plan-choice">
          <legend>Staking plan{!supportsAccumulating(form.market) && <small> · {MARKET_NAME[form.market]} uses normal martingale only</small>}</legend>
          {STAKING.map(([id, name]) => <label key={id} className={staking === id ? 'is-selected' : ''}>
            <input type="radio" name="journal-staking" value={id} checked={staking === id} onChange={set('staking')} disabled={id === 'accumulating' && !supportsAccumulating(form.market)} />
            <span><b>{name}</b><small>{STAKING_HELP[id]}</small></span>
          </label>)}
        </fieldset>
        <label><span>Bets placed <small>optional</small></span><input type="number" inputMode="numeric" min="0" step="1" value={form.bets} onChange={set('bets')} /></label>
        <label><span>Winning bets <small>optional</small></span><input type="number" inputMode="numeric" min="0" step="1" value={form.wins} onChange={set('wins')} /></label>
        <label><span>How you felt <small>optional</small></span><select value={form.mood} onChange={set('mood')}><option value="">Not recorded</option>{MOODS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label><span>Did you keep to your plan? <small>optional</small></span><select value={form.followedPlan} onChange={set('followedPlan')}><option value="">Not recorded</option><option value="yes">Yes</option><option value="no">No</option></select></label>
        <label className="journal-wide"><span>Notes <small>optional</small></span><textarea rows="3" maxLength="1000" value={form.note} onChange={set('note')} placeholder="What went well, what you’d change next time" /></label>
      </div>
      <section className="journal-preview" aria-live="polite">
        <div><span>Session result</span><b className={tone(profit)}>{profit === null ? '–' : naira(profit, { sign: true })}</b>{profit !== null && start > 0 && <small>{pct(profit / start)} of starting capital</small>}</div>
        <div><span>Stake at step {step || '–'}</span><b>{stakes.length ? naira(stakes.at(-1)) : '–'}</b><small>{STAKING_NAME[staking]} at {sequence?.odds ?? '–'}× odds</small></div>
        <div className={start > 0 && atRisk > start ? 'is-warning' : ''}><span>Total staked to reach it</span><b>{stakes.length ? naira(atRisk) : '–'}</b>{start > 0 && atRisk > 0 && <small>{atRisk > start ? 'More than your starting capital' : `${Math.round(atRisk / start * 100)}% of starting capital`}</small>}</div>
      </section>
      {error && <p className="journal-error" role="alert">{error}</p>}
      <footer><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : form.id ? 'Save changes' : 'Add session'}</button></footer>
    </form>
  </dialog>;
}

function ClearDialog({ open, count, onClose, onConfirm, busy, error }) {
  const ref = useRef(null);
  const [typed, setTyped] = useState('');
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) { setTyped(''); dialog.showModal(); }
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return <dialog ref={ref} className="journal-dialog journal-dialog-small" onClose={onClose} aria-labelledby="journal-clear-title">
    <form method="dialog" onSubmit={event => { event.preventDefault(); if (typed === 'DELETE') onConfirm(); }}>
      <header><h2 id="journal-clear-title">Delete your journal history</h2><button type="button" className="journal-icon-button" onClick={onClose} aria-label="Close">×</button></header>
      <p>This permanently deletes all {count} session{count === 1 ? '' : 's'} in your journal. It cannot be undone. Export a CSV first if you want a copy.</p>
      <label>Type DELETE to confirm<input value={typed} onChange={event => setTyped(event.target.value)} autoComplete="off" /></label>
      {error && <p className="journal-error" role="alert">{error}</p>}
      <footer><button type="button" className="btn btn-secondary" onClick={onClose}>Keep my journal</button><button type="submit" className="btn journal-danger" disabled={typed !== 'DELETE' || busy}>{busy ? 'Deleting…' : `Delete ${count} session${count === 1 ? '' : 's'}`}</button></footer>
    </form>
  </dialog>;
}

function exportCsv(entries) {
  const head = ['Played at', 'Market', 'Starting capital', 'Ending capital', 'Profit', 'Base stake', 'Staking plan', 'Highest step', 'Bets', 'Wins', 'Mood', 'Kept to plan', 'Notes'];
  const cell = value => { const text = value === null || value === undefined ? '' : String(value); return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text; };
  const rows = entries.map(e => [new Date(e.playedAt).toISOString(), MARKET_NAME[e.market], e.startCapital, e.endCapital, e.profit, e.baseStake, STAKING_NAME[e.staking || 'martingale'], e.maxStep, e.bets, e.wins,
    MOOD_NAME[e.mood] || '', e.followedPlan === null ? '' : e.followedPlan ? 'Yes' : 'No', e.note]);
  const blob = new Blob([[head, ...rows].map(r => r.map(cell).join(',')).join('\n')], { type: 'text/csv' });
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `betting-journal-${new Date().toISOString().slice(0, 10)}.csv` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// ---------- Page ----------
export default function JournalPage() {
  const [state, setState] = useState({ loading: true });
  const [market, setMarket] = useState('all');
  const [period, setPeriod] = useState('30');
  const [stakingFilter, setStakingFilter] = useState('all');
  const [form, setForm] = useState(blankForm);
  const [dialog, setDialog] = useState(null);       // 'entry' | 'clear' | null
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest('/account/journal')
      .then(result => {
        if (!active) return;
        setState({ entries: result.entries || [] });
        if (result.imported > 0) setNotice(`Added ${result.imported} automation session${result.imported === 1 ? '' : 's'} to your journal. Edit ${result.imported === 1 ? 'it' : 'them'} to add your mood and notes.`);
      })
      .catch(error => active && setState(error.status === 401 ? { signedOut: true } : { error: error.message }));
    return () => { active = false; };
  }, []);

  const entries = state.entries || [];
  const filtered = useMemo(() => {
    const since = period === 'all' ? 0 : Date.now() - Number(period) * DAY;
    return entries.filter(e => (market === 'all' || e.market === market) && (stakingFilter === 'all' || (e.staking || 'martingale') === stakingFilter) && e.playedAt >= since);
  }, [entries, market, period, stakingFilter]);
  const stats = useMemo(() => summarize(filtered), [filtered]);
  const notes = useMemo(() => insights(filtered), [filtered]);

  const openNew = () => { setForm(blankForm()); setDialogError(''); setDialog('entry'); };
  const openEdit = entry => {
    setForm({ id: entry.id, playedAt: toLocalInput(entry.playedAt), market: entry.market, startCapital: String(entry.startCapital), endCapital: String(entry.endCapital),
      baseStake: String(entry.baseStake), staking: entry.staking || 'martingale', maxStep: String(entry.maxStep), bets: entry.bets ?? '', wins: entry.wins ?? '', mood: entry.mood || '',
      followedPlan: entry.followedPlan === null ? '' : entry.followedPlan ? 'yes' : 'no', note: entry.note || '', source: entry.source });
    setDialogError(''); setDialog('entry');
  };
  async function save() {
    setBusy(true); setDialogError('');
    try {
      const payload = { ...form, staking: effectiveStaking(form.market, form.staking), playedAt: new Date(form.playedAt).getTime(), maxStep: Number(form.maxStep),
        followedPlan: form.followedPlan === 'yes' ? true : form.followedPlan === 'no' ? false : null };
      if (!payload.id) delete payload.id;
      const { entry } = await apiRequest('/account/journal', { method: 'POST', body: JSON.stringify({ entry: payload }) });
      setState(current => ({ entries: [entry, ...(current.entries || []).filter(e => e.id !== entry.id)].sort((a, b) => b.playedAt - a.playedAt) }));
      setNotice(form.id ? 'Session updated.' : 'Session added to your journal.');
      setDialog(null);
    } catch (error) { setDialogError(error.message); } finally { setBusy(false); }
  }
  async function remove(entry) {
    if (!window.confirm(`Delete the ${MARKET_NAME[entry.market]} session from ${dateLabel(entry.playedAt)}?`)) return;
    try {
      await apiRequest('/account/journal/delete', { method: 'POST', body: JSON.stringify({ id: entry.id }) });
      setState(current => ({ entries: current.entries.filter(e => e.id !== entry.id) }));
      setNotice('Session deleted.');
    } catch (error) { setNotice(`The session could not be deleted: ${error.message}`); }
  }
  async function clearAll() {
    setBusy(true); setDialogError('');
    try {
      const result = await apiRequest('/account/journal/clear', { method: 'POST', body: JSON.stringify({ confirm: 'DELETE' }) });
      setState({ entries: [] });
      setNotice(`Deleted ${result.deleted} session${result.deleted === 1 ? '' : 's'}. Your journal is empty.`);
      setDialog(null);
    } catch (error) { setDialogError(error.message); } finally { setBusy(false); }
  }

  const periodName = PERIODS.find(([id]) => id === period)[1].toLowerCase();
  return <main className="page-wrap journal-page">
    <section className="journal-head">
      <div className="page-intro">
        <span className="overline">BETTING JOURNAL</span>
        <h1>Every session, on the record.</h1>
        <p>Write down your capital, base stake and how deep the martingale went. Your charts show what is really working. Only you can see your journal.</p>
        {state.entries && <div className="journal-head-actions">
          <button type="button" className="btn btn-primary" onClick={openNew}>Add a session</button>
        </div>}
      </div>
    </section>

    {state.loading && <section className="content-card" role="status">Loading your journal…</section>}
    {state.error && <section className="content-card"><h2>Your journal could not be loaded</h2><p role="alert">{state.error}</p><button className="btn btn-secondary" onClick={() => window.location.reload()}>Try again</button></section>}
    {state.signedOut && <section className="content-card"><h2>Sign in to open your journal</h2><p>Your journal is saved to your account, so it is there on any device you sign in on.</p><div className="journal-row"><a className="btn btn-primary" href="login.html">Log in</a><a className="btn btn-secondary" href="signup.html">Create an account</a></div></section>}
    {notice && <p className="journal-notice" role="status">{notice}<button type="button" className="journal-icon-button" onClick={() => setNotice('')} aria-label="Dismiss">×</button></p>}

    {state.entries && !entries.length && <section className="content-card journal-empty">
      <h2>Start with your last session</h2>
      <p>Enter the capital you started with, your base stake, the highest martingale step you reached and what you finished with. After three sessions your journal starts pointing out patterns.</p>
      <button type="button" className="btn btn-primary" onClick={openNew}>Add your first session</button>
    </section>}

    {entries.length > 0 && <>
      <section className="journal-toolbar" aria-label="Journal filters">
        <label>Market<select value={market} onChange={event => setMarket(event.target.value)}><option value="all">All markets</option>{MARKETS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label>Staking plan<select value={stakingFilter} onChange={event => setStakingFilter(event.target.value)}><option value="all">All plans</option>{STAKING.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label>Period<select value={period} onChange={event => setPeriod(event.target.value)}>{PERIODS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <span className="journal-count">{filtered.length} of {entries.length} session{entries.length === 1 ? '' : 's'}</span>
        <div className="journal-toolbar-end">
          <button type="button" className="btn btn-secondary" onClick={() => exportCsv(filtered)} disabled={!filtered.length}>Export CSV</button>
          <button type="button" className="btn journal-danger-quiet" onClick={() => { setDialogError(''); setDialog('clear'); }}>Delete history</button>
        </div>
      </section>

      {!filtered.length ? <section className="content-card journal-empty"><h2>No sessions match these filters</h2><p>Nothing was recorded for this market and staking plan in the {periodName}.</p><button type="button" className="btn btn-secondary" onClick={() => { setMarket('all'); setStakingFilter('all'); setPeriod('all'); }}>Show all sessions</button></section> : <>
        <section className="journal-hero content-card" aria-label="Running profit">
          <div className="journal-hero-figure">
            <span>Net result, {periodName}</span>
            <strong className={tone(stats.net)}>{naira(stats.net, { sign: true })}</strong>
            <small>{filtered.length} session{filtered.length === 1 ? '' : 's'} · average return {pct(stats.avgReturn)} per session</small>
          </div>
          <BankrollChart curve={stats.curve} />
        </section>

        <section className="journal-stats" aria-label="Summary">
          <article><span>Winning sessions</span><strong>{Math.round(stats.winRate * 100)}%</strong><small>{filtered.filter(e => e.profit > 0).length} of {filtered.length} ended up</small></article>
          <article><span>Biggest drawdown</span><strong className={stats.maxDrawdown ? 'is-down' : ''}>{stats.maxDrawdown ? naira(-stats.maxDrawdown) : '₦0'}</strong><small>largest fall from your best total</small></article>
          <article><span>Deepest step</span><strong>Step {stats.deepest}</strong><small>average step {stats.avgStep.toFixed(1)}</small></article>
          <article><span>Current run</span><strong className={tone(stats.streak)}>{stats.streak ? `${Math.abs(stats.streak)} ${stats.streak > 0 ? 'up' : 'down'}` : '–'}</strong><small>sessions in a row</small></article>
          <article><span>Best session</span><strong className="is-up">{naira(stats.best.profit, { sign: true })}</strong><small>{dateLabel(stats.best.playedAt)}</small></article>
          <article><span>Worst session</span><strong className={tone(stats.worst.profit)}>{naira(stats.worst.profit, { sign: true })}</strong><small>{dateLabel(stats.worst.playedAt)}</small></article>
        </section>

        <section className="journal-grid">
          <article className="content-card"><h2>Profit by market</h2><p className="journal-sub">Net result per market, best first.</p><MarketBars entries={filtered} /></article>
          <article className="content-card"><h2>How deep the martingale went</h2><p className="journal-sub">Sessions by the highest step reached. Steps 6 and up are marked.</p><StepChart entries={filtered} /></article>
          <article className="content-card"><h2>Profit calendar</h2><p className="journal-sub">The last five weeks, all markets in this filter.</p><ProfitCalendar entries={filtered} /></article>
          <article className="content-card journal-insights"><h2>What your journal shows</h2>
            {notes.length ? <ul>{notes.map(n => <li key={n.title}><span className={`journal-insight-mark ${tone(n.value)}`} aria-hidden="true" /><div><b>{n.title}</b><p>{n.text}</p></div></li>)}</ul>
              : <p className="journal-sub">Add a few more sessions, with your mood and whether you kept to your plan, and patterns will show here.</p>}
          </article>
        </section>

        <section className="content-card journal-table-card">
          <h2>Sessions</h2>
          <div className="journal-table-wrap"><table className="journal-table">
            <thead><tr><th scope="col">Played</th><th scope="col">Market</th><th scope="col" className="num">Start</th><th scope="col" className="num">Base stake</th><th scope="col" className="num">Top step</th><th scope="col" className="num">End</th><th scope="col" className="num">Result</th><th scope="col">Notes</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{filtered.map(e => <tr key={e.id}>
              <td>{dateLabel(e.playedAt)}</td>
              <td>{MARKET_NAME[e.market]}{e.source === 'automation' && <small className="journal-tag is-auto" title="Added automatically when your automation stopped">Automation</small>}{e.staking === 'accumulating' && <small className="journal-tag is-plan">Accumulating</small>}{e.mood && <small className="journal-tag">{MOOD_NAME[e.mood]}</small>}{e.followedPlan === false && <small className="journal-tag is-warning">Off plan</small>}</td>
              <td className="num">{naira(e.startCapital)}</td><td className="num">{naira(e.baseStake)}</td>
              <td className="num"><span className={`journal-step-pill${e.maxStep >= 6 ? ' is-deep' : ''}`}>{e.maxStep}</span></td>
              <td className="num">{naira(e.endCapital)}</td>
              <td className={`num ${tone(e.profit)}`}><b>{naira(e.profit, { sign: true })}</b><small>{pct(e.profit / e.startCapital)}</small></td>
              <td className="journal-note">{e.note || <span className="journal-muted">–</span>}</td>
              <td className="journal-actions"><button type="button" className="text-button" onClick={() => openEdit(e)}>Edit</button><button type="button" className="text-button journal-delete" onClick={() => remove(e)}>Delete</button></td>
            </tr>)}</tbody>
          </table></div>
        </section>
      </>}
    </>}

    <p className="journal-footnote">A journal helps you see your own habits. It cannot change the odds: every draw is random, and martingale stakes grow fast. Only play with money you can afford to lose.</p>

    <EntryDialog open={dialog === 'entry'} form={form} setForm={setForm} onClose={() => setDialog(null)} onSave={save} saving={busy} error={dialog === 'entry' ? dialogError : ''} />
    <ClearDialog open={dialog === 'clear'} count={entries.length} onClose={() => setDialog(null)} onConfirm={clearAll} busy={busy} error={dialog === 'clear' ? dialogError : ''} />
  </main>;
}

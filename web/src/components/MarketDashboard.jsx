import React, { useEffect, useMemo, useRef, useState } from 'react';
import { dashboard, parseTimeHistory } from '../market-dashboard.js';
import './market-dashboard.css';

const HISTORY_API = import.meta.env.VITE_HISTORY_API_URL || '/api/public-history';
const TIME_API = HISTORY_API.replace(/public-history(?:\?.*)?$/, 'public-time-history');
const RANGES = [['since', 'Since the new rules'], [7, 'Last 7 days'], [1, 'Today']];
const pct = v => v === null || v === undefined ? '—' : `${(v * 100).toFixed(1).replace(/\.0$/, '')}%`;
const time = t => t ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', dateStyle: 'medium', timeStyle: 'short' }).format(t) : '—';
const dayLabel = d => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${d}T00:00:00Z`));
const OUTCOME_TEXT = { WIN: 'Won', LOSS: 'Lost', SKIP: 'Skipped' };
const OUTCOME_MARK = { WIN: 'W', LOSS: 'L', SKIP: '–' };

// What was picked, in words, from a public-history prediction.
function pickText(market, predicted) {
  const p = predicted?.[market];
  if (p === undefined || p === null || p === 'SKIP') return 'no pick';
  if (Array.isArray(p)) return p.length ? p.join(', ') : 'no pick';
  if (typeof p === 'string' || typeof p === 'number') return String(p);
  if (p.status && p.status !== 'ACTIVE') return 'no pick';
  if (Array.isArray(p.topColors)) return [...p.topColors, p.noWinColor ? 'no winning colour' : null].filter(Boolean).join(', ');
  if (Array.isArray(p.top1)) return p.top1.join(', ');
  if (Array.isArray(p.numbers)) return p.numbers.join(', ');
  return 'pick saved';
}

function Strip({ items, picks, market, large = false }) {
  if (!items.length) return <span className="md-muted">No results yet</span>;
  return <ol className={`md-strip${large ? ' is-large' : ''}`} aria-label="Recent results, oldest first">
    {items.map(item => {
      const pick = picks.get(item.drawId);
      const label = `Draw ${item.drawId}: ${OUTCOME_TEXT[item.outcome]}${pick ? `, picked ${pickText(market, pick)}` : ''}`;
      return <li key={item.drawId} className={`is-${item.outcome.toLowerCase()}`} title={label} aria-label={label}>
        {large ? OUTCOME_MARK[item.outcome] : ''}
      </li>;
    })}
  </ol>;
}

// Daily win rate (solid) against what random picks of the same kind win (dashed).
function TrendChart({ summary }) {
  const [hover, setHover] = useState(null);
  const days = summary.daily;
  if (days.length < 2) return <p className="md-empty">The daily trend appears once two days have results.</p>;
  const W = 720, H = 220, L = 44, R = 92, T = 14, B = 30;
  const values = days.flatMap(d => [d.winRate, d.luckRate]).filter(v => v !== null);
  // Scaled to the data (to the nearest 10%), so day-to-day changes are visible.
  const top = Math.min(1, Math.ceil((Math.max(...values) + 0.02) * 10) / 10);
  const bottom = Math.max(0, Math.floor((Math.min(...values) - 0.02) * 10) / 10);
  const x = i => L + (i * (W - L - R)) / (days.length - 1);
  const y = v => T + (1 - (v - bottom) / (top - bottom)) * (H - T - B);
  const path = key => days.map((d, i) => d[key] === null ? null : `${x(i)},${y(d[key])}`).filter(Boolean).join(' L');
  const ticks = [bottom, (bottom + top) / 2, top];
  const last = days[days.length - 1];
  const h = hover !== null ? days[hover] : null;
  return <div className="md-chart">
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${summary.name} daily win rate compared with luck`}>
      {ticks.map(t => <g key={t}><line className="md-grid" x1={L} x2={W - R} y1={y(t)} y2={y(t)} /><text className="md-axis" x={L - 8} y={y(t) + 4} textAnchor="end">{pct(t)}</text></g>)}
      {[0, Math.floor((days.length - 1) / 2), days.length - 1].map(i => <text key={i} className="md-axis" x={x(i)} y={H - 8} textAnchor="middle">{dayLabel(days[i].day)}</text>)}
      <path className="md-line is-luck" d={`M${path('luckRate')}`} />
      <path className="md-line is-rate" d={`M${path('winRate')}`} />
      {last.winRate !== null && <text className="md-end-label" x={W - R + 8} y={y(last.winRate) + 4}>Win rate</text>}
      {last.luckRate !== null && <text className="md-end-label is-luck" x={W - R + 8} y={y(last.luckRate) + (Math.abs(y(last.luckRate) - y(last.winRate ?? 0)) < 14 ? 16 : 4)}>Luck</text>}
      {h && <g><line className="md-crosshair" x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} />
        {h.winRate !== null && <circle className="md-dot" cx={x(hover)} cy={y(h.winRate)} r="4.5" />}
        {h.luckRate !== null && <circle className="md-dot is-luck" cx={x(hover)} cy={y(h.luckRate)} r="4.5" />}</g>}
      {days.map((d, i) => <rect key={d.day} className="md-hit" x={x(i) - (W - L - R) / (days.length - 1) / 2} y={T} width={(W - L - R) / (days.length - 1)} height={H - T - B}
        onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />)}
    </svg>
    {h && <div className="md-tooltip" style={{ left: `${(x(hover) / W) * 100}%` }} role="status">
      <strong>{dayLabel(h.day)}</strong><span>Win rate <b>{pct(h.winRate)}</b> ({h.wins} of {h.n})</span><span>Luck <b>{pct(h.luckRate)}</b></span></div>}
  </div>;
}

// Longest losing run inside each day.
function RunChart({ summary }) {
  const [hover, setHover] = useState(null);
  const days = summary.daily;
  if (!days.length) return <p className="md-empty">No settled results in this range.</p>;
  const W = 720, H = 180, L = 44, R = 12, T = 14, B = 30;
  const max = Math.max(4, ...days.map(d => d.worstLosingRun));
  const step = (W - L - R) / days.length, bar = Math.max(3, Math.min(28, step - 2));
  const y = v => T + (1 - v / max) * (H - T - B);
  const h = hover !== null ? days[hover] : null;
  return <div className="md-chart">
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${summary.name} longest losing run each day`}>
      {[0, Math.round(max / 2), max].map(t => <g key={t}><line className="md-grid" x1={L} x2={W - R} y1={y(t)} y2={y(t)} /><text className="md-axis" x={L - 8} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
      {days.map((d, i) => {
        const cx = L + step * i + step / 2, height = Math.max(0, H - B - y(d.worstLosingRun));
        return <g key={d.day}>
          {d.worstLosingRun > 0 && <path className={`md-bar${hover === i ? ' is-hover' : ''}`}
            d={`M${cx - bar / 2},${H - B} V${H - B - height + Math.min(4, height)} Q${cx - bar / 2},${H - B - height} ${cx - bar / 2 + Math.min(4, bar / 2)},${H - B - height} H${cx + bar / 2 - Math.min(4, bar / 2)} Q${cx + bar / 2},${H - B - height} ${cx + bar / 2},${H - B - height + Math.min(4, height)} V${H - B} Z`} />}
          <rect className="md-hit" x={L + step * i} y={T} width={step} height={H - T - B} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />
        </g>;
      })}
      {[0, Math.floor((days.length - 1) / 2), days.length - 1].filter((v, i, a) => a.indexOf(v) === i).map(i =>
        <text key={i} className="md-axis" x={L + step * i + step / 2} y={H - 8} textAnchor="middle">{dayLabel(days[i].day)}</text>)}
    </svg>
    {h && <div className="md-tooltip" style={{ left: `${((L + step * hover + step / 2) / W) * 100}%` }} role="status">
      <strong>{dayLabel(h.day)}</strong><span>Longest losing run <b>{h.worstLosingRun}</b></span><span>{h.n} settled results</span></div>}
  </div>;
}

// since: start (ms) of the data to analyse, the switch to our own statistics; fromDraw: when set,
// the first draw number to count (rule switching); refresh: changes when a new draw is settled, to
// load it at once. History is kept 90 days.
export default function MarketDashboard({ since, fromDraw = null, refresh = 0 }) {
  const [records, setRecords] = useState([]);
  const [picks, setPicks] = useState(new Map());
  const [loadedAt, setLoadedAt] = useState(null);
  const [error, setError] = useState('');
  const [days, setDays] = useState('since');
  const [market, setMarket] = useState('betzero');
  const kept = useRef(new Map()), lastDraw = useRef(0), reload = useRef(null);

  useEffect(() => {
    let disposed = false, timer, controller, failures = 0;
    async function load() {
      clearTimeout(timer);
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        // First load brings everything kept (90 days); later refreshes ask only for newer draws.
        const [history, today] = await Promise.all([
          fetch(`${TIME_API}?days=90&after=${lastDraw.current}`, { credentials: 'include', cache: 'no-store', signal: controller.signal }),
          fetch(`${HISTORY_API}?limit=60`, { credentials: 'include', cache: 'no-store', signal: controller.signal }),
        ]);
        if (!history.ok) throw new Error('Could not load the prediction history.');
        for (const row of parseTimeHistory(await history.json())) {
          kept.current.set(row.drawId, row);
          lastDraw.current = Math.max(lastDraw.current, row.drawId);
        }
        const recent = today.ok ? await today.json() : null;
        if (!disposed) {
          setRecords([...kept.current.values()]);
          if (Array.isArray(recent?.predictions)) setPicks(new Map(recent.predictions.map(p => [Number(p.drawId), p.predicted])));
          setLoadedAt(Date.now()); setError(''); failures = 0;
        }
      } catch (e) {
        if (!disposed) { setError(e.name === 'AbortError' ? 'The history request timed out.' : e.message); failures++; }
      } finally {
        clearTimeout(timeout);
        if (!disposed && !document.hidden) timer = setTimeout(load, Math.min(120000, 30000 * 2 ** failures));
      }
    }
    const visible = () => { if (!document.hidden) load(); };
    reload.current = load;
    load();
    document.addEventListener('visibilitychange', visible);
    return () => { disposed = true; reload.current = null; clearTimeout(timer); controller?.abort(); document.removeEventListener('visibilitychange', visible); };
  }, []);
  useEffect(() => { if (refresh) reload.current?.(); }, [refresh]);

  const now = loadedAt || Date.now();
  const report = useMemo(() => dashboard(records, days === 'since' ? { since, fromDraw, now } : { days, since, fromDraw, now }), [records, days, since, fromDraw, now]);
  const selected = report.markets.find(m => m.market === market) || report.markets[0];
  const sinceDays = since ? Math.max(0, (now - since) / 86400000) : 0;

  return <section className="md" aria-labelledby="md-title">
    <div className="md-head">
      <div><span className="overline">ALL PREDICTIONS · FORWARD RESULTS</span><h2 id="md-title">Prediction analysis</h2>
        <p>Every market's saved predictions, settled against the real draws. Each is compared with luck: what a random pick of the same kind wins on the same draws.</p></div>
      <div className="md-range" role="group" aria-label="Time range">
        {RANGES.map(([value, label]) => <button key={value} type="button" aria-pressed={days === value} onClick={() => setDays(value)}>{label}</button>)}
      </div>
    </div>
    {error && <p className="md-error" role="alert">{error} The numbers below are from the last successful load.</p>}

    <div className="md-kpis">
      <div className="md-kpi"><span>Draws analysed</span><strong>{report.draws.toLocaleString()}</strong><small>{RANGES.find(r => r[0] === days)[1].toLowerCase()}</small></div>
      <div className="md-kpi"><span>Best against luck</span><strong>{report.best ? report.best.name : '—'}</strong>
        <small>{report.best ? `${pct(report.best.winRate)} vs luck ${pct(report.best.luckRate)}` : 'needs 30 results'}</small></div>
      <div className="md-kpi"><span>Longest losing run now</span><strong>{report.longestRunNow?.losingRunNow ? `${report.longestRunNow.losingRunNow} in a row` : 'None'}</strong>
        <small>{report.longestRunNow?.losingRunNow ? report.longestRunNow.name : 'every market won its last result'}</small></div>
      <div className="md-kpi"><span>Data since the new rules</span><strong>{sinceDays < 1 ? `${Math.max(1, Math.ceil(sinceDays * 24))} hour${Math.ceil(sinceDays * 24) > 1 ? 's' : ''}` : `${sinceDays.toFixed(1).replace(/\.0$/, '')} days`}</strong>
        <small>from {fromDraw ? `draw ${fromDraw}, ${time(since)} hour` : time(since)}{sinceDays > 90 ? ' (last 90 days kept)' : ''}</small></div>
    </div>

    <div className="md-table-wrap">
      <table className="md-table">
        <caption className="sr-only">Results by market. Select a market to chart it.</caption>
        <thead><tr><th scope="col">Market</th><th scope="col">Win rate</th><th scope="col">Luck</th><th scope="col">Against luck</th>
          <th scope="col">Losing run now</th><th scope="col">Worst run</th><th scope="col">Last 40</th></tr></thead>
        <tbody>{report.markets.map(m => <tr key={m.market} className={m.market === selected.market ? 'is-selected' : ''}>
          <th scope="row"><button type="button" onClick={() => setMarket(m.market)} aria-pressed={m.market === selected.market}>{m.name}</button></th>
          <td><strong>{pct(m.winRate)}</strong><small>{m.settled ? `${m.wins} of ${m.settled}` : 'no results'}</small></td>
          <td>{pct(m.luckRate)}</td>
          <td><span className={`md-verdict is-${m.verdict.key}`}>{m.verdict.text}</span></td>
          <td className={m.losingRunNow >= 5 ? 'is-alert' : ''}>{m.losingRunNow}</td>
          <td>{m.worstLosingRun}</td>
          <td><Strip items={m.recent} picks={picks} market={m.market} /></td>
        </tr>)}</tbody>
      </table>
    </div>

    <div className="md-detail">
      <div className="md-detail-head"><h3>{selected.name}</h3>
        <label>Market <select value={selected.market} onChange={e => setMarket(e.target.value)}>{report.markets.map(m => <option key={m.market} value={m.market}>{m.name}</option>)}</select></label></div>
      <div className="md-charts">
        <figure className="md-card"><figcaption><strong>Daily win rate vs luck</strong><span>Solid: {selected.name}. Dashed: luck.</span></figcaption><TrendChart summary={selected} /></figure>
        <figure className="md-card"><figcaption><strong>Longest losing run each day</strong><span>Skipped draws don't count.</span></figcaption><RunChart summary={selected} /></figure>
      </div>
      <div className="md-card"><div className="md-card-title"><strong>Recent results</strong><span>Oldest to newest. Hover a square to see the draw and, for today, what was picked.</span></div>
        <Strip items={selected.recent} picks={picks} market={selected.market} large /></div>
    </div>
    <p className="md-foot" role="status">{loadedAt ? `Updated ${time(loadedAt)} Nigeria time` : 'Loading prediction history…'} · Past results only; they do not promise future wins.</p>
  </section>;
}

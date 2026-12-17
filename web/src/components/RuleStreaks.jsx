import React, { useEffect, useState } from 'react';
import { MARKETS } from '../market-dashboard.js';
import { apiRequest } from '../auth.js';
import './market-dashboard.css';

const SHOWN = 15;   // latest periods listed before "Show all"
const BUCKETS = ['2', '3', '4', '5+'];
const time = ms => Number.isFinite(ms) ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(ms) : '';
const counts = c => BUCKETS.map(k => c?.[k] ?? 0).join(' / ');

// One rule period's losing streaks in order; the open streak (still running) is marked.
function Streaks({ p }) {
  if (!p.streaks.length && !(p.open && p.run)) return <span className="md-muted">No losses yet</span>;
  return <span className="rs-streaks">
    {p.streaks.map((s, i) => <span key={i} className={`rs-streak${s >= 5 ? ' is-long' : ''}${!p.open && i === p.streaks.length - 1 && p.endedBy ? ' is-end' : ''}`}>{s}</span>)}
    {p.open && p.run > 0 && <span className="rs-streak is-now" title="Losing now">{p.run}…</span>}
  </span>;
}

// Owner only: each market's rule from one switch to the next, with every losing streak while it was in use.
// refresh: changes when a new draw is settled, to reload at once.
export default function RuleStreaks({ refresh = 0 }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [market, setMarket] = useState('betzero');
  const [all, setAll] = useState(false);

  useEffect(() => {
    let disposed = false, timer;
    async function load() {
      try {
        const body = await apiRequest('/admin/rule-periods');
        if (!disposed) { setData(body); setError(''); }
      } catch (e) {
        if (!disposed) setError(e.status === 401 ? 'Sign in through Owner Tools to see the losing streaks.' : 'Could not load the losing streaks.');
      } finally {
        if (!disposed) timer = setTimeout(load, 60000);
      }
    }
    load();
    return () => { disposed = true; clearTimeout(timer); };
  }, [refresh]);

  const m = data?.markets?.[market];
  const periods = m ? [...m.periods].reverse() : [];
  const shown = all ? periods : periods.slice(0, SHOWN);
  const name = MARKETS.find(([key]) => key === market)?.[1] || market;

  return <section className="md" aria-labelledby="rs-title">
    <div className="md-head">
      <div><span className="overline">LOSING STREAKS · EACH TIME THE RULE CHANGED</span><h2 id="rs-title">Losing streaks by rule</h2>
        <p>Every period a rule was in use, from one switch to the next, with each losing streak in the order it happened. Skipped draws do not end a streak. The streak in a red border is the one that made the rule switch.</p></div>
      <label className="lr-select">Market <select value={market} onChange={e => { setMarket(e.target.value); setAll(false); }}>
        {MARKETS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    </div>
    {error && <p className="md-error" role="alert">{error}</p>}
    {!m ? <p className="md-empty">{error ? 'No streaks to show.' : 'Loading the losing streaks…'}</p> : <>
      <div className="md-card"><div className="md-card-title"><strong>{name}: each rule over all its periods</strong>
        <span>Times lost 2, 3, 4 and 5 or more in a row.</span></div>
        <div className="md-table-wrap"><table className="md-table rs-table">
          <thead><tr><th scope="col">Rule</th><th scope="col">Periods</th><th scope="col">Picks</th><th scope="col">Lost</th><th scope="col">Longest losing streak</th><th scope="col">2 / 3 / 4 / 5+ in a row</th></tr></thead>
          <tbody>{m.rules.map(r => <tr key={r.rule}><th scope="row">{r.label}</th>
            <td>{r.periods}</td><td>{r.picks.toLocaleString()}</td>
            <td>{r.picks ? `${r.losses.toLocaleString()} (${Math.round(r.losses / r.picks * 100)}%)` : '–'}</td>
            <td><strong>{r.periods ? r.longest : '–'}</strong></td><td>{r.periods ? counts(r.counts) : 'Not used yet'}</td></tr>)}</tbody>
        </table></div>
      </div>

      <div className="md-card"><div className="md-card-title"><strong>{name}: rule periods, newest first</strong>
        <span>{periods.length} period{periods.length === 1 ? '' : 's'} since draw {data.fromDraw ?? '–'} · Nigeria time</span></div>
        {periods.length ? <div className="md-table-wrap"><table className="md-table rs-table">
          <thead><tr><th scope="col">Rule</th><th scope="col">From draw</th><th scope="col">To draw</th><th scope="col">Draws</th><th scope="col">Picks</th>
            <th scope="col">Every losing streak, in order</th><th scope="col">Longest</th><th scope="col">2 / 3 / 4 / 5+</th><th scope="col">Ended by</th></tr></thead>
          <tbody>{shown.map(p => <tr key={`${p.startDraw}-${p.rule}`} className={p.open ? 'is-open' : ''}>
            <th scope="row">{p.label}{p.open && <small className="rs-now">in use now</small>}</th>
            <td>{p.startDraw}<small>{p.fromStart ? 'first draw kept' : time(p.startTime)}</small></td>
            <td>{p.open ? 'now' : p.endDraw}<small>{p.open ? `last settled ${p.endDraw}` : time(p.endTime)}</small></td>
            <td>{p.draws}</td><td>{p.picks}</td>
            <td><Streaks p={p} /></td>
            <td><strong>{p.longest}</strong></td><td>{counts(p.counts)}</td>
            <td>{p.open ? <span className="md-muted">still running · losing run {p.run}</span> : p.endedBy ? `${p.endedBy} losses in a row` : <span className="md-muted">rule changed</span>}</td>
          </tr>)}</tbody>
        </table></div> : <p className="md-empty">No rule periods yet.</p>}
        {periods.length > SHOWN && <button type="button" className="rs-more" onClick={() => setAll(v => !v)}>{all ? `Show the latest ${SHOWN}` : `Show all ${periods.length} periods`}</button>}
      </div>
    </>}
  </section>;
}

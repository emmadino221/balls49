import React, { useEffect, useState } from 'react';
import { MARKETS } from '../market-dashboard.js';
import { apiRequest } from '../auth.js';
import './market-dashboard.css';
import './logic-board.css';
import './daily-losing-streaks.css';

const RANGES = [[7, '7 days'], [30, '30 days']];
const dayName = (day, part) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...part }).format(new Date(`${day}T12:00:00Z`));
const fullDay = day => dayName(day, { weekday: 'long', day: 'numeric', month: 'long' });
const PART = .75;   // fewer picks than this share of the day's most: counted for only part of the day

// Marks each day's highest and lowest losing streak in one market. A row that was counted for only part of a day
// had less time to lose, so it is never marked lowest. With nothing to compare (one row, or all the same) none is marked.
export function markDays(rows) {
  return (rows[0]?.days || []).map((_, i) => {
    const used = rows.map(r => r.days[i]).filter(Boolean), most = Math.max(0, ...used.map(d => d[0]));
    const whole = used.filter(d => d[0] >= most * PART).map(d => d[2]);
    const high = Math.max(0, ...used.map(d => d[2])), low = Math.min(...whole);
    const differ = used.some(d => d[2] < high);
    return { most, high: differ ? high : null, low: whole.length > 1 && low < high ? low : null };
  });
}

// The highest streak of all shown days, and the average of the finished whole days.
export function overDays(row, days, today, marks) {
  const used = row.days.map((d, i) => d && { value: d[2], day: days[i].day, whole: d[0] >= marks[i].most * PART && days[i].day !== today }).filter(Boolean);
  const top = used.reduce((a, b) => b.value > (a?.value ?? -1) ? b : a, null), finished = used.filter(d => d.whole);
  return { top, average: finished.length ? finished.reduce((sum, d) => sum + d.value, 0) / finished.length : null };
}

function Streak({ d, mark, day, name }) {
  if (!d) return <span className="ds-none" title={`${name}, ${fullDay(day)}: no picks counted`}>–</span>;
  const kind = d[2] === mark.high ? 'high' : d[2] === mark.low && d[0] >= mark.most * PART ? 'low' : 'mid', part = d[0] < mark.most * PART;
  return <span className={`ds-ball is-${kind}`} title={`${name}, ${fullDay(day)}: highest losing streak ${d[2]}. ${d[0] - d[1]} won, ${d[1]} lost${part ? ', counted for only part of the day' : ''}`}>{d[2]}{part && <sup>*</sup>}</span>;
}

// Owner only: the highest losing streak of every live prediction and every logic, day by day.
// refresh: changes when a new draw is settled, to reload at once.
export default function DailyLosingStreaks({ refresh = 0 }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [market, setMarket] = useState('all');
  const [range, setRange] = useState(7);

  useEffect(() => {
    let disposed = false, timer;
    async function load() {
      try { const body = await apiRequest(`/admin/daily-losing-streaks?days=${range}`); if (!disposed) { setData(body); setError(''); } }
      catch (e) { if (!disposed) setError(e.status === 401 ? 'Sign in through Owner Tools to see the daily losing streaks.' : 'Could not load the daily losing streaks. Trying again shortly.'); }
      finally { if (!disposed) timer = setTimeout(load, 60000); }
    }
    load();
    return () => { disposed = true; clearTimeout(timer); };
  }, [refresh, range]);

  const days = data?.days || [];
  const shown = MARKETS.filter(([id]) => (market === 'all' || market === id) && data?.markets?.[id]?.length);
  return <section className="md ds" aria-labelledby="ds-title">
    <div className="md-head">
      <div><h2 id="ds-title">Highest losing streak each day</h2>
        <p>The most losses in a row on each day, for every live prediction and every logic. Each day starts again at midnight, and today's numbers go up as draws finish.</p></div>
      <div className="ds-controls">
        <div className="md-range" role="group" aria-label="Days shown">{RANGES.map(([value, label]) => <button key={value} type="button" aria-pressed={range === value} onClick={() => setRange(value)}>{label}</button>)}</div>
        <label className="lr-select">Market <select value={market} onChange={e => setMarket(e.target.value)}>
          <option value="all">All markets</option>{MARKETS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      </div>
    </div>
    <ul className="ds-key">
      <li><span className="ds-ball is-high">9</span>Highest that day</li><li><span className="ds-ball is-low">4</span>Lowest that day</li>
      <li><span className="ds-ball is-mid">6<sup>*</sup></span>Counted for part of the day</li>
    </ul>
    {error && <p className="md-error" role="alert">{error}</p>}
    {!data && !error && <p className="md-empty">Loading the daily losing streaks…</p>}
    {data && !days.length && <p className="md-empty">No finished draws are saved yet.</p>}
    {days.length > 0 && shown.map(([id, name]) => {
      const rows = data.markets[id], marks = markDays(rows);
      return <div className="lb-market" key={id}>
        <div className="lb-title"><h3>{name}</h3></div>
        <div className="ds-scroll" tabIndex={0} role="region" aria-label={`${name}: highest losing streak each day`}>
          <table className="ds-table">
            <thead><tr><th scope="col">Prediction</th>
              {days.map(d => <th scope="col" key={d.day} className={d.day === data.today ? 'is-today' : ''} title={`${d.draws.toLocaleString('en-GB')} draws`}>
                {d.day === data.today ? 'Today' : dayName(d.day, { weekday: 'short' })}<small>{dayName(d.day, { day: 'numeric', month: 'short' })}</small></th>)}
              <th scope="col" className="ds-sum">Highest</th><th scope="col" className="ds-sum">Average<small>whole days</small></th></tr></thead>
            <tbody>{rows.map(r => {
              const { top, average } = overDays(r, days, data.today, marks);
              return <tr key={r.rule || 'live'} className={r.rule ? '' : 'is-live'}>
                <th scope="row"><b>{r.short}</b><small>{r.long}</small></th>
                {days.map((d, i) => <td key={d.day} className={d.day === data.today ? 'is-today' : ''}><Streak d={r.days[i]} mark={marks[i]} day={d.day} name={r.short} /></td>)}
                <td className="ds-sum">{top ? <><strong>{top.value}</strong><small>{top.day === data.today ? 'today' : dayName(top.day, { day: 'numeric', month: 'short' })}</small></> : '–'}</td>
                <td className="ds-sum"><strong>{average === null ? '–' : average.toFixed(1)}</strong></td>
              </tr>;
            })}</tbody>
          </table>
        </div>
      </div>;
    })}
    {shown.length > 0 && <p>Days from before this was added are worked out from the saved draws, using each logic's own rule. Draws are random, so a low number yesterday does not mean a low number today.</p>}
  </section>;
}

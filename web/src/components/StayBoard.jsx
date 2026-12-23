import React, { useEffect, useState } from 'react';
import { apiRequest } from '../auth.js';
import './market-dashboard.css';

const colour = n => n === 49 ? 'yellow' : ['red', 'blue', 'green'][(n - 1) % 3];
const REASONS = {
  TOO_FEW_DRAWS: 'The draw archive is still filling: Fast and Slow need 500 draws in a row of history.',
  LAST_DRAW_MISSING: 'The last draw is missing from the archive, so Fast and Slow skip this draw.',
  TOO_FEW_STAYS: 'Too few numbers have finished 3 stays yet.',
  NOT_READY: 'Waiting for the next prediction from the bot.',
};

const Balls = ({ list }) => list ? <span className="stay-balls">{list.map(n => <span key={n} className={`ball-number ball-${colour(n)}`}>{n}</span>)}</span> : <span className="md-muted">No pick</span>;
const Result = ({ x }) => x === 'W' ? <b className="stay-w">Won</b> : x === 'L' ? <b className="stay-l">Lost</b> : x === '-' ? <span className="md-muted">No pick</span> : <span className="md-muted">Waiting</span>;

// How each rule has done since it started being followed: every draw, whether or not BetZero used it.
function Record({ name, r }) {
  const rate = r.bets ? Math.round(100 * (r.bets - r.losses) / r.bets) : null;
  return <div className="stay-record">
    <span>{name}</span>
    <strong>{rate === null ? '–' : `${rate}% won`}</strong>
    <small>{r.bets - r.losses} won · {r.losses} lost · {r.bets} draws</small>
    <small>Losing run now <b>{r.run}</b> · longest <b>{r.longest}</b></small>
    <small>Winning run now <b>{r.winRun ?? 0}</b> · longest <b>{r.longestWin ?? 0}</b></small>
  </div>;
}

function Tracking({ t }) {
  if (!t) return null;
  const now = t.recent[0];
  return <div className="md-card">
    <div className="md-card-title"><strong>Following Fast and Slow</strong>
      <span>Both picks are saved for every draw, even when BetZero uses another rule, and settled against the draw. {t.since ? `Since draw #${t.since}.` : 'Results appear after the next draw.'} BetZero wins when none of the 4 numbers come out; at 1.65 it needs about 61% won to break even.</span></div>
    <div className="stay-records"><Record name="Fast" r={t.fast} /><Record name="Slow" r={t.slow} /></div>
    {now && <p className="stay-now">Next draw #{now.drawId}: <span>Fast <Balls list={now.fast} /></span> <span>Slow <Balls list={now.slow} /></span></p>}
    {t.recent.length > 0 && <div className="md-table-wrap"><table className="md-table stay-table">
      <thead><tr><th>Draw</th><th>Fast</th><th></th><th>Slow</th><th></th></tr></thead>
      <tbody>{t.recent.map(r => <tr key={r.drawId}><td>#{r.drawId}</td>
        <td><Balls list={r.fast} /></td><td><Result x={r.result?.[0]} /></td>
        <td><Balls list={r.slow} /></td><td><Result x={r.result?.[1]} /></td></tr>)}</tbody>
    </table></div>}
  </div>;
}

function List({ title, note, rows, slow }) {
  return <div className="md-card">
    <div className="md-card-title"><strong>{title}</strong><span>{note}</span></div>
    {rows.length ? <ol className="stay-list">
      {rows.map((r, i) => <li key={r.number} className={i < 4 ? 'is-pick' : ''}>
        <span className={`ball-number ball-${colour(r.number)}`}>{r.number}</span>
        <span>Avg <b>{r.avg.toFixed(1)}</b> draws <small>({r.stays}×)</small></span>
        {slow && r.open !== null && <small className="stay-open" title="Draws since it came out on its own">on 1 for {r.open}</small>}
      </li>)}
    </ol> : <p className="md-empty">No numbers ranked yet.</p>}
  </div>;
}

// Owner only: BetZero's Fast and Slow rules. A number is "on 1" when it comes out without being in the
// draw before; its stay is the draws until it comes out two draws in a row. Averages over the last
// 2,000 draws. The first 4 of each list are that rule's BetZero pick.
export default function StayBoard({ refresh = 0 }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let disposed = false, timer;
    async function load() {
      try { const body = await apiRequest('/admin/stay-statistics'); if (!disposed) { setData(old => body.reason === 'NOT_READY' && old ? old : body); setError(''); } }
      catch (e) { if (!disposed) setError(e.status === 401 ? 'Sign in through Owner Tools to see Fast and Slow.' : 'Could not load Fast and Slow.'); }
      finally { if (!disposed) timer = setTimeout(load, 60000); }
    }
    load();
    return () => { disposed = true; clearTimeout(timer); };
  }, [refresh]);

  return <section className="md" aria-labelledby="stay-title">
    <div className="md-head"><div>
      <span className="overline">BetZero, Fast and Slow{data?.drawId ? `, for draw #${data.drawId}` : ''}</span>
      <h2 id="stay-title">Stay on 1</h2>
      <p>A number is on 1 when it comes out without being in the draw before. Its stay counts the draws until it comes out two draws in a row. Averages over the last {data?.draws ? `${data.draws.toLocaleString('en-GB')} draws` : '2,000 draws'}; a number needs 3 finished stays. The first 4 of each list are the BetZero pick when that rule is in use.</p>
    </div></div>
    {error && <p className="md-error" role="alert">{error}</p>}
    {data && !data.available && <p className="md-empty">{REASONS[data.reason] || 'Fast and Slow are not ready yet.'}</p>}
    {data?.tracking && <Tracking t={data.tracking} />}
    {data && <div className="stay-grid">
      <List title="Fast: fastest back in a row" note="Lowest average stay before the 2nd hit in a row" rows={data.fastest || []} />
      <List title="Slow: longest stay on 1" note="Highest average stay; 'on 1 for' is the stay still running" rows={data.slowest || []} slow />
    </div>}
    {!data && !error && <p className="md-empty">Loading Fast and Slow…</p>}
  </section>;
}

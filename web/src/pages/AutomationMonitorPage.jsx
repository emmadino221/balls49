import React, { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../auth.js';
import './automation-monitor.css';

// Owner only: every member's automation session, refreshed every 10 seconds.
const REFRESH_MS = 10000;
const STATUS = {
  running: ['Running', 'Automation is on and the Bet9ja tab is connected.'],
  'running-offline': ['On, not connected', 'Automation is switched on but the Bet9ja tab has stopped checking in.'],
  connected: ['Connected, stopped', 'The Bet9ja tab is open but automation is stopped.'],
  offline: ['Offline', 'Not connected right now.'],
  never: ['Never connected', 'Has extension access but has not used it since the worker started.'],
};
const FILTERS = [['all', 'All members'], ['active', 'Running or connected'], ['running', 'Running'], ['running-offline', 'On, not connected'], ['connected', 'Connected, stopped'], ['offline', 'Offline'], ['never', 'Never connected']];
const ACCESS = { owner: 'Owner', active: 'Access active', expired: 'Access expired', revoked: 'Access revoked', unknown: 'No access record' };

const naira = (value, sign = false) => value === null || value === undefined ? '–'
  : `${value < 0 ? '−' : sign && value > 0 ? '+' : ''}₦${Math.abs(value).toLocaleString('en-NG', { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 })}`;
const tone = value => value > 0 ? 'is-up' : value < 0 ? 'is-down' : '';
function ago(time, now) {
  if (!time) return null;
  const s = Math.max(0, Math.round((now - time) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export default function AutomationMonitorPage() {
  const [state, setState] = useState({ loading: true });
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [now, setNow] = useState(Date.now());
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const overview = await apiRequest('/admin/automation-overview');
        if (active) { setState({ overview }); setNow(Date.now()); }
      } catch (error) {
        if (active) setState(current => error.status === 401 ? { signedOut: true } : { ...current, loading: false, error: error.message });
      }
    }
    load();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, REFRESH_MS);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { active = false; clearInterval(timer); clearInterval(tick); };
  }, [refresh]);

  const overview = state.overview;
  const rows = useMemo(() => {
    const text = query.trim().toLowerCase();
    return (overview?.rows || []).filter(row =>
      (filter === 'all' || (filter === 'active' ? row.online || row.running : row.status === filter))
      && (!text || row.member.toLowerCase().includes(text) || (row.name || '').toLowerCase().includes(text)));
  }, [overview, query, filter]);
  const totals = overview?.totals;

  return <main className="page-wrap monitor-page">
    <section className="page-intro">
      <span className="overline">OWNER TOOLS</span>
      <h1>Automation monitor</h1>
      <p>Who is running automation right now, their latest Bet9ja balance and how their session is going. Only the owner can see this page.</p>
    </section>

    {state.loading && <section className="content-card" role="status">Loading automation sessions…</section>}
    {state.signedOut && <section className="content-card"><h2>Owner sign-in required</h2><p>Sign in with the owner key to see members’ automation.</p><a className="btn btn-primary" href="predictions.html">Open owner sign-in</a></section>}
    {state.error && !overview && <section className="content-card"><h2>Sessions could not be loaded</h2><p role="alert">{state.error}</p><button type="button" className="btn btn-secondary" onClick={() => { setState({ loading: true }); setRefresh(value => value + 1); }}>Try again</button></section>}

    {overview && <>
      <section className="monitor-totals" aria-label="Summary">
        <article className="is-lead"><span>Running now</span><strong>{totals.running}</strong><small>members, automation on and connected</small></article>
        <article><span>Connected now</span><strong>{totals.connected}</strong><small>members with Bet9ja tab checking in</small></article>
        <article><span>Members with access</span><strong>{totals.members}</strong><small>active extension keys</small></article>
        <article><span>Balance, connected members</span><strong>{naira(totals.connectedBalance)}</strong><small>sum of their latest Bet9ja balances</small></article>
        <article><span>Combined session profit</span><strong className={tone(totals.profit)}>{naira(totals.profit, true)}</strong><small>all members, since each one’s last reset</small></article>
      </section>

      <section className="monitor-toolbar" aria-label="Filters">
        <label>Search<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Email or name" /></label>
        <label>Status<select value={filter} onChange={event => setFilter(event.target.value)}>{FILTERS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <p className="monitor-updated" aria-live="polite">
          {state.error ? <span className="is-down">Last refresh failed: {state.error}</span> : <>Updated {ago(overview.generatedAt, now) || 'just now'} · refreshes every 10 s</>}
        </p>
        <button type="button" className="btn btn-secondary" onClick={() => setRefresh(value => value + 1)}>Refresh now</button>
      </section>

      {!overview.rows.length ? <section className="content-card"><h2>No automation members yet</h2><p>Members appear here once you give them extension access from the owner tools.</p></section>
        : !rows.length ? <section className="content-card"><h2>No members match</h2><p>Nobody matches this search and status.</p><button type="button" className="btn btn-secondary" onClick={() => { setQuery(''); setFilter('all'); }}>Show all members</button></section>
        : <section className="content-card monitor-table-card">
          <div className="monitor-table-wrap"><table className="monitor-table">
            <thead><tr><th scope="col">Member</th><th scope="col">Status</th><th scope="col" className="num">Balance</th><th scope="col" className="num">Profit</th><th scope="col" className="num">Won / lost</th><th scope="col">Markets (step reached / max)</th><th scope="col">Notes</th></tr></thead>
            <tbody>{rows.map(row => <tr key={row.clientId}>
              <td><div className="monitor-member">
                <b>{row.name || row.member}</b>
                {row.name && <small>{row.member}</small>}
                <span className={`monitor-access is-${row.access}`}>{ACCESS[row.access]}{row.accessExpiresAt && row.access === 'active' ? ` until ${new Date(row.accessExpiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : ''}</span>
              </div></td>
              <td><span className={`monitor-status is-${row.status}`} title={STATUS[row.status][1]}><i aria-hidden="true" />{STATUS[row.status][0]}</span>
                <small className="monitor-sub">{row.online ? 'Connected now' : row.lastSeen ? `Last seen ${ago(row.lastSeen, now)}` : row.status === 'never' ? '' : 'Not seen since the worker started'}</small>
                {row.controller === 'website' && <small className="monitor-sub">Controlled from the website</small>}</td>
              <td className="num"><b>{naira(row.balance)}</b>{row.balanceAt && <small className="monitor-sub">{ago(row.balanceAt, now)}</small>}</td>
              <td className={`num ${tone(row.profit)}`}><b>{naira(row.profit, true)}</b></td>
              <td className="num">{row.wins} / {row.losses}{row.currentLossStreak > 1 && <small className="monitor-sub is-down">{row.currentLossStreak} losses in a row</small>}</td>
              <td>{row.markets.length ? <ul className="monitor-markets">{row.markets.map(market => <li key={market.key} className={market.maxSteps && market.step >= market.maxSteps - 1 ? 'is-deep' : ''}>
                <b>{market.name}</b> step {market.step}{market.maxSteps ? `/${market.maxSteps}` : ''} · {naira(market.stake)}</li>)}</ul>
                : <span className="monitor-muted">No market switched on</span>}</td>
              <td><div className="monitor-notes">
                {row.pendingBet && <span className="monitor-flag">Bet waiting to settle</span>}
                {row.dailyLossLimit && <span className="monitor-flag is-quiet">Daily loss limit on</span>}
                {!row.running && row.reason && row.status !== 'never' && <small>{row.reason}</small>}
              </div></td>
            </tr>)}</tbody>
          </table></div>
        </section>}
      <p className="monitor-footnote">Balances come from each member’s extension and update while their Bet9ja tab is open. A member counts as connected when their extension checked in within the last 15 seconds. Steps near the member’s maximum are marked in red. Your own session is listed but not counted in the totals.</p>
    </>}
  </main>;
}

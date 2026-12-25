import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest } from '../auth.js';
import './automation-monitor.css';
import PageBand from '../components/PageBand.jsx';
import SignInPanel from '../components/SignInPanel.jsx';
import './member-pages.css';

// Owner only: every member's virtual football extension, refreshed every 10 seconds. The data comes
// from the virtual football service, asked once per member by their saved licence key.
const REFRESH_MS = 10000;
const STATUS = {
  running: ['Running', 'The extension is on and the virtual football page is open.'],
  connected: ['Connected, stopped', 'The virtual football page is open but the extension is stopped.'],
  offline: ['Offline', 'Not connected right now.'],
  never: ['Never connected', 'Has a key but its extension has not checked in since the football service started.'],
  invalid: ['Key not accepted', 'The football service does not recognise this key (expired, revoked or mistyped).'],
  unavailable: ['No answer', 'The football service did not answer for this member. Refresh to try again.'],
  unreadable: ['Key unreadable', 'The saved key cannot be read on this server. The member should link it again.'],
};
const FILTERS = [['all', 'All members'], ['active', 'Running or connected'], ['running', 'Running'], ['connected', 'Connected, stopped'], ['offline', 'Offline'], ['never', 'Never connected'], ['invalid', 'Key not accepted']];
const LICENCE = { active: 'Licence active', expired: 'Licence expired', revoked: 'Licence revoked' };

const naira = (value, sign = false) => value === null || value === undefined ? '–'
  : `${value < 0 ? '−' : sign && value > 0 ? '+' : ''}₦${Math.abs(value).toLocaleString('en-NG', { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 })}`;
const tone = value => value > 0 ? 'is-up' : value < 0 ? 'is-down' : '';
function ago(time, now) {
  if (!time) return '';
  const seconds = Math.max(0, Math.round((now - time) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  return `${Math.floor(seconds / 86400)} d ago`;
}
const pickText = pick => [pick.home, pick.away].filter(Boolean).join(' v ') + (pick.pick ? ` · ${pick.pick}` : '');

function useDialog(open) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return ref;
}

function ConfirmDialog({ target, onClose, onDone }) {
  const ref = useDialog(!!target);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { if (target) { setError(''); setBusy(false); } }, [target]);
  const stopping = !!target?.running;
  async function confirm(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      await apiRequest('/admin/virtual-monitor-command', { method: 'POST', body: JSON.stringify({ id: target.id, type: stopping ? 'STOP' : 'START' }) });
      onDone(`${stopping ? 'Stop' : 'Start'} sent to ${target.name || target.member}. It reaches their extension when it next checks in, within a few seconds.`);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <dialog ref={ref} className="monitor-dialog monitor-dialog-small" onClose={onClose} aria-labelledby="vm-confirm-title">
    {target && <form className="monitor-dialog-body" onSubmit={confirm}>
      <header><h2 id="vm-confirm-title">{stopping ? 'Stop' : 'Start'} {target.name || target.member}’s extension?</h2><button type="button" className="monitor-icon-button" onClick={onClose} aria-label="Close">×</button></header>
      <p>{stopping ? 'Their extension stops betting. A bet already placed still settles. They can start it again themselves.'
        : 'Their extension starts betting again with their own settings.'}</p>
      {error && <p className="monitor-error" role="alert">{error}</p>}
      <footer><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button type="submit" className={`btn ${stopping ? 'monitor-danger' : 'btn-primary'}`} disabled={busy}>{busy ? 'Sending…' : stopping ? 'Stop extension' : 'Start extension'}</button></footer>
    </form>}
  </dialog>;
}

export default function VirtualMonitorPage() {
  const [state, setState] = useState({ loading: true });
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('running');
  const [now, setNow] = useState(Date.now());
  const [refresh, setRefresh] = useState(0);
  const [target, setTarget] = useState(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const overview = await apiRequest('/admin/virtual-monitor');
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
      (filter === 'all' || (filter === 'active' ? row.online : row.status === filter))
      && (!text || row.member.toLowerCase().includes(text) || (row.name || '').toLowerCase().includes(text)));
  }, [overview, query, filter]);
  const totals = overview?.totals;

  return <main className="cp-page monitor-page">
    <PageBand title="Virtual Football monitor" text="Who is running the virtual football extension right now, which market they play and how their session is going. Only the owner can see this page.">
      {totals && <><span>Running now</span><strong>{totals.running}</strong><span>{totals.running === 1 ? 'member' : 'members'}</span></>}</PageBand>
    <div className="cp-wrap cp-body member-body">

    {state.loading && <section className="content-card" role="status">Loading virtual football sessions…</section>}
    {state.signedOut && <SignInPanel owner title="Owner sign-in required" text="Sign in with the owner key to see members’ virtual football extensions." points={['Who is running right now', 'The market each member plays', 'Stop and start a member']} />}
    {state.error && !overview && <section className="content-card"><h2>Sessions could not be loaded</h2><p role="alert">{state.error}</p><button type="button" className="btn btn-secondary" onClick={() => { setState({ loading: true }); setRefresh(value => value + 1); }}>Try again</button></section>}

    {overview && <>
      <section className="monitor-totals" aria-label="Summary">
        <article><span>Connected now</span><strong>{totals.connected}</strong><small>members with the virtual football page open</small></article>
        <article><span>Members with a key</span><strong>{totals.members}</strong><small>issued licences and linked keys</small></article>
        <article><span>Bets waiting to settle</span><strong>{totals.waitingToSettle}</strong><small>placed, result not in yet</small></article>
        <article><span>Members’ total P/L</span><strong className={tone(totals.profit)}>{naira(totals.profit, true)}</strong><small>sum of each extension’s own session result</small></article>
        <article><span>In profit this session</span><strong><span className="is-up">{totals.inProfit}</span> <small className="monitor-vs">up</small> · <span className="is-down">{totals.inLoss}</span> <small className="monitor-vs">down</small></strong><small>members{overview.round?.week ? ` · now: ${overview.round.week}` : ''}</small></article>
      </section>

      <section className="monitor-toolbar" aria-label="Filters">
        <label>Search<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Email or name" /></label>
        <label>Status<select value={filter} onChange={event => setFilter(event.target.value)}>{FILTERS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <p className="monitor-updated" aria-live="polite">
          {state.error ? <span className="is-down">Last refresh failed: {state.error}</span> : <>Updated {ago(overview.generatedAt, now) || 'just now'} · refreshes every 10 s</>}
        </p>
        <button type="button" className="btn btn-secondary" onClick={() => setRefresh(value => value + 1)}>Refresh now</button>
      </section>

      {notice && <p className="monitor-notice" role="status">{notice}<button type="button" className="monitor-icon-button" onClick={() => setNotice('')} aria-label="Dismiss">×</button></p>}
      {!overview.rows.length ? <section className="content-card"><h2>No virtual football members yet</h2><p>Members appear here once you issue them a virtual football licence, or once they link a key on their Virtual Automation page.</p></section>
        : !rows.length ? <section className="content-card"><h2>{filter === 'running' && !query.trim() ? 'No extension is running right now' : 'No members match'}</h2><p>{filter === 'running' && !query.trim() ? 'This page opens on running extensions. Pick another status to see everyone else.' : 'Nobody matches this search and status.'}</p><button type="button" className="btn btn-secondary" onClick={() => { setQuery(''); setFilter('all'); }}>Show all members</button></section>
        : <section className="content-card monitor-table-card">
          <div className="monitor-table-wrap"><table className="monitor-table">
            <thead><tr><th scope="col">Member</th><th scope="col">Status</th><th scope="col">Market</th><th scope="col" className="num">Session P/L</th><th scope="col" className="num">Won / lost</th><th scope="col">Current bet</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{rows.map(row => <tr key={row.id}>
              <td><div className="monitor-member">
                <b title={row.name || row.member}>{row.name || row.member}</b>
                {row.name && <small title={row.member}>{row.member}</small>}
                {row.licence ? <span className={`monitor-access is-${row.licence.status}`}>{LICENCE[row.licence.status]}{row.licence.status === 'active' ? ` until ${new Date(row.licence.expiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : ''}</span>
                  : <span className="monitor-access">Own key{row.keyHint ? ` …${row.keyHint}` : ''}</span>}
              </div></td>
              <td><span className={`monitor-status is-${['running', 'connected', 'offline', 'never'].includes(row.status) ? row.status : 'offline'}`} title={STATUS[row.status][1]}><i aria-hidden="true" />{STATUS[row.status][0]}</span>
                <small className="monitor-sub">{row.online ? 'Connected now' : row.lastSeen ? `Last seen ${ago(row.lastSeen, now)}` : ''}</small>
                <div className="monitor-notes">
                  {row.waitingCommands?.length > 0 && <span className="monitor-flag is-quiet">Waiting to deliver: {row.waitingCommands.join(', ').toLowerCase()}</span>}
                  {row.extensionVersion && <small>Extension {row.extensionVersion}</small>}
                </div></td>
              <td>{row.modeName ? <><b>{row.modeName}</b>
                {row.followTip === true && <small className="monitor-sub">{!row.tipApplies ? '🤖 Auto tip on, but it doesn’t apply to this market on their extension: plays every pick' : row.tipSide === 'WAIT' ? '🤖 Auto tip: bets WAIT rounds only, skips PLAY' : '🤖 Follows the auto tip: skips WAIT rounds'}</small>}
                {row.followTip === false && row.tipApplies && <small className="monitor-sub">Auto tip off: plays every pick</small>}
                <small className="monitor-sub">Base {naira(row.baseStake)}{row.maxLossStreak ? ` · stops after ${row.maxLossStreak} losses` : ''}</small>
                {(row.takeProfit > 0 || row.stopLoss) ? <small className="monitor-sub">{row.takeProfit > 0 ? `TP +${naira(row.takeProfit)}` : ''}{row.takeProfit > 0 && row.stopLoss ? ' · ' : ''}{row.stopLoss ? `SL −${naira(Math.abs(row.stopLoss))}` : ''}</small> : null}</>
                : <span className="monitor-muted">–</span>}</td>
              <td className={`num ${tone(row.profit)}`}><b>{naira(row.profit, true)}</b></td>
              <td className="num">{row.wins || row.losses ? <>{row.wins} / {row.losses}<small className="monitor-sub">of recent bets</small></> : '–'}
                {row.lossStreak > 0 && <small className={`monitor-sub ${row.maxLossStreak && row.lossStreak >= row.maxLossStreak - 1 ? 'is-down' : ''}`}>{row.lossStreak} {row.lossStreak === 1 ? 'loss' : 'losses'} in a row{row.lostToRecover ? ` · ${naira(row.lostToRecover)} to recover` : ''}</small>}</td>
              <td>{row.pendingBet ? <><b>{naira(row.pendingBet.stake)}</b>{row.pendingBet.week ? <small className="monitor-sub">{row.pendingBet.week}</small> : null}
                {(row.pendingBet.picks || []).map((pick, i) => <small key={i} className="monitor-sub">{pickText(pick)}</small>)}</>
                : <span className="monitor-muted">No bet waiting</span>}</td>
              <td className="monitor-row-actions">{(row.status === 'running' || row.status === 'connected') && <button type="button" className={`btn ${row.running ? 'monitor-danger-quiet' : 'btn-secondary'}`} onClick={() => setTarget(row)}>{row.running ? 'Stop' : 'Start'}</button>}</td>
            </tr>)}</tbody>
          </table></div>
        </section>}
      <p className="monitor-footnote">Each row is one member’s virtual football extension, read from the football service by the licence key you issued or the key they linked. A member counts as connected when their extension checked in within the last 15 seconds. Session P/L, wins and losses are what the extension itself reports (wins and losses over its last 30 bets). Stop and Start reach the extension the next time it checks in. Keys you gave out by hand that no member linked on the website are not listed. Names and email addresses show only their first letters.</p>
    </>}
    <ConfirmDialog target={target} onClose={() => setTarget(null)} onDone={message => { setTarget(null); setNotice(message); setRefresh(value => value + 1); }} />
  </div>
  </main>;
}

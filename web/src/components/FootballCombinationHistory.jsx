import React, { useEffect, useState } from 'react';
import { apiRequest } from '../auth';
import TeamCrest from './TeamCrest';

const label = value => ({ WIN: 'Won', LOSS: 'Lost', VOID: 'Void', PENDING: 'Pending' }[value] || 'Pending');
const Crest = ({ id, name }) => <TeamCrest id={id} name={name} size="sm" />;

// Basketball uses it too, with its own address and badges.
export default function FootballCombinationHistory({ isOwner, sport = 'football', Badge = Crest, unit = 'match' }) {
  const [offset, setOffset] = useState(0), [data, setData] = useState(null), [error, setError] = useState('');
  const [asking, setAsking] = useState(null), [busy, setBusy] = useState(false), [reload, setReload] = useState(0);
  async function remove(id) {
    setBusy(true); setError('');
    try { await apiRequest(`/admin/${sport}-combinations/delete`, { method: 'POST', body: JSON.stringify({ id }) }); setAsking(null); setReload(count => count + 1); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    let active = true, timer;
    setError('');
    async function load() {
      try { const result = await apiRequest(`/public-${sport}-combinations?offset=${offset}`); if (active) { setData(result); setError(''); } }
      catch (e) { if (active) setError(e.message); }
      finally { if (active) timer = setTimeout(load, 60000); }
    }
    load(); return () => { active = false; clearTimeout(timer); };
  }, [offset, reload, sport]);
  return <section className="football-combinations"><h2>Combination results</h2>
    <p>Every list is published automatically and its picks never change. Results fill in as final scores arrive.</p>
    {error && <p role="alert">{error}</p>}{!data && !error && <p role="status">Loading combinations…</p>}
    {data && <>{!data.total && <p>No combinations published yet.</p>}<div className="football-combination-grid">{data.tickets.map(ticket => <article className="content-card football-combination-card" key={ticket.id}>
      <header><h3>{ticket.size}-{unit} combination</h3><strong>{label(ticket.result)}</strong></header>
      <p><small>Published {new Date(ticket.createdAt).toLocaleString()} · #{ticket.id.slice(0, 8)}</small></p>
      <details><summary>View {ticket.size} selections</summary><ol>{ticket.selections.map(p => <li key={p.id}>
        <div className="combination-match"><strong className="rfx-inline-fixture"><b className="fb-combo-team"><Badge id={p.homeId} short={p.homeShort} name={p.home} />{p.home}</b> <i>vs</i> <b className="fb-combo-team"><Badge id={p.awayId} short={p.awayShort} name={p.away} />{p.away}</b></strong><span>{label(p.result)}</span></div>
        <p>{p.market}: <strong>{p.label}</strong></p><small>{p.league} · {new Date(p.kickoff).toLocaleString()}{p.score ? ` · Score ${p.score}` : ''}</small>
      </li>)}</ol></details>
      {isOwner && (asking === ticket.id
        ? <div className="fb-delete" role="group" aria-label="Confirm delete"><span>Remove this list from the site?</span>
            <button type="button" className="btn btn-danger" disabled={busy} onClick={() => remove(ticket.id)}>{busy ? 'Deleting…' : 'Delete'}</button>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setAsking(null)}>Keep it</button></div>
        : <button type="button" className="btn btn-secondary fb-delete-ask" onClick={() => setAsking(ticket.id)}>Delete</button>)}
    </article>)}</div>
    {data.total > 20 && <div className="football-tabs"><button className="btn btn-secondary" disabled={offset === 0} onClick={() => setOffset(n => Math.max(0, n - 20))}>Previous</button><span>Page {Math.floor(offset / 20) + 1} of {Math.ceil(data.total / 20)}</span><button className="btn btn-secondary" disabled={offset + 20 >= data.total} onClick={() => setOffset(n => n + 20)}>Next</button></div>}
    </>}
    <p className="resource-note">One losing selection makes the list Lost. Otherwise it stays Pending until all {unit === 'game' ? 'games' : 'matches'} settle. All remaining selections must win; void selections are excluded. An entirely void list is Void. These are tracked selections, not bookmaker tickets or payout records.</p>
  </section>;
}

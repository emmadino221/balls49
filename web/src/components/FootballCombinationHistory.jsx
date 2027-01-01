import React, { useEffect, useState } from 'react';
import { apiRequest } from '../auth';
import TeamCrest from './TeamCrest';
import { CombinationPick, Mark, Outcome, Record } from './SportResults.jsx';

const Crest = ({ id, name }) => <TeamCrest id={id} name={name} size="sm" />;
const WORDS = { WIN: 'Won', LOSS: 'Lost', VOID: 'Void', PENDING: 'Running' };
const SHORT = 3;   // longer lists start folded

function story(results) {
  const count = result => results.filter(r => r === result).length;
  const won = count('WIN'), lost = count('LOSS'), open = count('PENDING'), off = count('VOID');
  if (won === results.length) return `All ${won} picks won`;
  return [won && `${won} won`, lost && `${lost} lost`, open && `${open} to play`, off && `${off} void`].filter(Boolean).join(', ');
}

function Slip({ ticket, Badge, unit, children }) {
  const [open, setOpen] = useState(false);
  const list = ticket.selections, long = list.length > SHORT, lost = list.filter(p => p.result === 'LOSS');
  const folded = long && !open, showLost = folded && lost.length > 0;
  const shown = !folded ? list : showLost ? lost : list.slice(0, 3);
  return <article className={`sr-slip is-${ticket.result.toLowerCase()}`}>
    <header><div><h3>{ticket.size}-{unit} combination</h3>
      <small>{new Date(ticket.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</small></div>
      <Outcome outcome={ticket.result} words={WORDS} /></header>
    <div className="sr-track">{list.map(p => <Mark key={p.id} outcome={p.result} />)}<p>{story(list.map(p => p.result))}</p></div>
    {showLost && <p className="sr-legs-title">{lost.length === 1 ? 'The pick that lost' : 'The picks that lost'}</p>}
    <ol className="sr-legs">{shown.map(p => <CombinationPick key={p.id} p={p} Badge={Badge} />)}</ol>
    {long && <button type="button" className="sr-show" aria-expanded={open} onClick={() => setOpen(value => !value)}>{open ? 'Show fewer picks' : `Show all ${list.length} picks`}</button>}
    {children}
  </article>;
}

// Basketball uses it too, with its own address and badges.
export default function FootballCombinationHistory({ isOwner, sport = 'football', Badge = Crest, unit = 'match' }) {
  const [offset, setOffset] = useState(0), [filter, setFilter] = useState(''), [data, setData] = useState(null), [error, setError] = useState('');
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
      try { const result = await apiRequest(`/public-${sport}-combinations?offset=${offset}${filter ? `&result=${filter}` : ''}`); if (active) { setData(result); setError(''); } }
      catch (e) { if (active) setError(e.message); }
      finally { if (active) timer = setTimeout(load, 60000); }
    }
    load(); return () => { active = false; clearTimeout(timer); };
  }, [offset, filter, reload, sport]);
  const many = unit === 'game' ? 'games' : 'matches', sizes = data?.summary || [];
  const sum = key => sizes.reduce((total, s) => total + s[key], 0);
  const filters = [['', 'All', sum('won') + sum('lost') + sum('pending') + sum('void')], ['WIN', 'Won', sum('won')], ['LOSS', 'Lost', sum('lost')], ['PENDING', 'Running', sum('pending')]];
  return <section className="football-combinations"><h2>Combination results</h2>
    <p>Every 3 and 5-{unit} combination we published, wins and losses. The picks never change after publishing.</p>
    {error && <p role="alert">{error}</p>}{!data && !error && <p role="status">Loading combinations…</p>}
    {data && <>
      {sizes.length > 0 && <>
        <Record label="Combinations won and lost by size" items={sizes.map(s => ({ name: `${s.size} ${many}`, won: s.won, lost: s.lost, note: s.pending ? `${s.pending} running` : '' }))} />
        <div className="sr-filter" role="group" aria-label="Show combinations">{filters.map(([id, name, count]) => <button type="button" key={name} aria-pressed={filter === id} onClick={() => { setFilter(id); setOffset(0); }}>{name} ({count})</button>)}</div>
      </>}
      {!data.tickets.length && <p className="sr-empty">{filter ? `No ${WORDS[filter].toLowerCase()} combinations right now.` : 'No combinations published yet.'}</p>}
      <div className="sr-slips">{data.tickets.map(ticket => <Slip key={ticket.id} ticket={ticket} Badge={Badge} unit={unit}>
        {isOwner && <div className="sr-owner">{asking === ticket.id
          ? <div className="fb-delete" role="group" aria-label="Confirm delete"><span>Remove this list from the site?</span>
              <button type="button" className="btn btn-danger" disabled={busy} onClick={() => remove(ticket.id)}>{busy ? 'Deleting…' : 'Delete'}</button>
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setAsking(null)}>Keep it</button></div>
          : <button type="button" className="btn btn-secondary fb-delete-ask" onClick={() => setAsking(ticket.id)}>Delete</button>}</div>}
      </Slip>)}</div>
      {data.total > 20 && <div className="sr-pages"><button type="button" className="btn btn-secondary" disabled={offset === 0} onClick={() => setOffset(n => Math.max(0, n - 20))}>Previous</button><span>Page {Math.floor(offset / 20) + 1} of {Math.ceil(data.total / 20)}</span><button type="button" className="btn btn-secondary" disabled={offset + 20 >= data.total} onClick={() => setOffset(n => n + 20)}>Next</button></div>}
    </>}
    <p className="resource-note">Every pick must win for a combination to win, so one losing pick makes it Lost. It stays Running until all its {many} finish. A {unit} that is called off is Void and does not count. These are tracked picks, not bookmaker tickets or payout records.</p>
  </section>;
}

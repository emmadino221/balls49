import React, { useEffect, useState } from 'react';
import { apiRequest } from '../auth.js';
import { daysLeft, endingNext, planParts, signupWeeks } from '../owner-overview.js';
import NavigationIcon from './NavigationIcon.jsx';
import { Bars } from './PredictionGraphs.jsx';
import { Donut } from './Ring.jsx';

// Days left as a bar: full at 30 days or more, red in the last three.
export function DaysLeft({ end }) {
  const days = daysLeft(end);
  return <span className="owner-days"><span className="owner-days-track" aria-hidden="true"><i className={days <= 3 ? 'is-soon' : ''} style={{ width: `${Math.min(100, days / 30 * 100)}%` }} /></span>
    <b>{days ? `${days} ${days === 1 ? 'day' : 'days'} left` : 'Not active'}</b></span>;
}

// Emails to members before their plan ends: nothing is sent until the owner switches them on.
function Reminders() {
  const [state, setState] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { apiRequest('/admin/plan-reminders').then(setState).catch(e => setError(e.message)); }, []);
  const people = n => `${n} ${n === 1 ? 'member' : 'members'}`;
  async function change(on) {
    if (on && !window.confirm(`Switch on reminder emails? ${state.waiting ? `${people(state.waiting)} will get one now. Emails go out only between 8 am and 8 pm.` : 'No member needs one right now.'}`)) return;
    setBusy(true); setError('');
    try { setState(await apiRequest('/admin/plan-reminders', { method: 'POST', body: JSON.stringify({ on }) })); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return <section className="owner-tile owner-reminders"><h3>Reminder emails before a plan ends</h3>
    <p>Each member gets one email 3 days before their plan ends, or about a day before for a weekly plan. Members can turn it off on their account page.</p>
    {state && <div><strong>{state.on ? 'On' : 'Off'}</strong><span>{state.on ? `${people(state.sent)} reminded in the last 30 days${state.failed ? `. ${people(state.failed)} not reached yet` : ''}` : `${people(state.waiting)} would get one now`}</span>
      <button type="button" className="btn btn-secondary" disabled={busy || (!state.on && !state.configured)} onClick={() => change(!state.on)}>{state.on ? 'Switch off' : 'Switch on'}</button></div>}
    {state && !state.configured && <p>Email sending is not set up on this server.</p>}
    {error && <p role="alert">{error}</p>}</section>;
}

// The first thing the owner sees: what needs doing, who the members are, and which plans end next.
export default function OwnerOverview({ users, loaded, onOpen, onRenew }) {
  const [waiting, setWaiting] = useState(null);
  useEffect(() => { apiRequest('/admin/messages').then(r => setWaiting(r.waiting)).catch(() => {}); }, []);
  if (!loaded) return <div className="owner-empty">Loading your members…</div>;
  const ending = endingNext(users), soon = ending.filter(user => daysLeft(user.expiresAt) <= 7).length;
  const pending = users.filter(user => user.approvalStatus === 'pending').length;
  const todo = [['messages', 'messages', waiting ?? '–', waiting === 1 ? 'message to answer' : 'messages to answer'],
    ['accounts', 'account', pending, pending === 1 ? 'account without a plan yet' : 'accounts without a plan yet'],
    ['accounts', 'history', soon, soon === 1 ? 'plan ends within 7 days' : 'plans end within 7 days']];
  return <div className="owner-overview pg">
    <div className="owner-todo">{todo.map(([section, icon, count, text]) => <button type="button" key={text} className={count > 0 ? 'has-work' : ''} onClick={() => onOpen(section)}><NavigationIcon name={icon} /><strong>{count}</strong><span>{text}</span></button>)}</div>
    <div className="owner-pair">
      <section className="owner-tile"><h3>Members by plan</h3><Donut parts={planParts(users)} middle={users.length} caption={users.length === 1 ? 'member' : 'members'} /></section>
      <section className="owner-tile"><h3>New accounts each week</h3><Bars bars={signupWeeks(users)} axis="Week starting (day/month)" label="New accounts in each of the last eight weeks" tip={b => <><strong>Week from {b.label}</strong><span>{b.count} new</span></>} /></section>
    </div>
    <section className="owner-tile"><h3>Plans ending next</h3>
      {!ending.length ? <p>No paid plans are active.</p> : <ul className="owner-ending">{ending.slice(0, 6).map(user => <li key={user.email}><span className="owner-ending-name"><b>{user.email}</b><small>{user.plan.tier === 'elite' ? 'Elite' : 'Premium'}</small></span>
        <DaysLeft end={user.expiresAt} /><button type="button" className="btn btn-secondary" onClick={() => onRenew(user)}>Renew</button></li>)}</ul>}</section>
    <Reminders />
  </div>;
}

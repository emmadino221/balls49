import React, { useEffect, useState } from 'react';
import { MARKETS } from '../market-dashboard.js';
import { apiRequest } from '../auth.js';
import './live-logic-lock.css';

const LOWEST = 'LOWEST_DAILY';   // follow the logic with the lowest average daily losing streak (lowest-daily.js)
const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// What a saved choice is doing now.
function status(m) {
  const using = m.logics.find(l => l.rule === (m.lowest ? m.locked || m.using : m.using));
  if (m.lowest) {
    if (!m.daily.best.length || !m.daily.best.includes(m.locked)) return `Waiting for enough full days${using ? `. Using ${using.short} until then` : ''}`;
    return `On ${using.short} now: average ${m.daily.averages[m.locked].toFixed(1)} over ${m.daily.days} full days`;
  }
  if (m.locked) return `Stays on this logic${m.at ? ` since ${day.format(m.at)}` : ''}${m.using && m.using !== m.locked ? ', from the next prediction' : ''}`;
  return using ? `Using ${using.short} now` : 'Changes by itself';
}

// Owner only: keep a market's live prediction on one logic, or let it change by itself.
export default function LiveLogicLock({ refresh = 0 }) {
  const [data, setData] = useState(null);
  const [draft, setDraft] = useState({});       // { market: rule or '' for automatic }, only what is not saved yet
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);  // { bad, text }

  useEffect(() => {
    let disposed = false;
    apiRequest('/admin/live-logic').then(body => { if (!disposed) { setData(body); setMessage(old => old?.load ? null : old); } })
      .catch(error => { if (!disposed) setMessage({ bad: true, load: true, text: error.message }); });
    return () => { disposed = true; };
  }, [refresh]);

  const saved = id => data.markets[id].lowest ? LOWEST : data.markets[id].locked || '';
  const changed = data ? MARKETS.filter(([id]) => draft[id] !== undefined && draft[id] !== saved(id)) : [];
  async function save() {
    setBusy(true); setMessage(null);
    try {
      for (const [market] of changed) {
        setData(await apiRequest('/admin/live-logic', { method: 'POST', body: JSON.stringify({ market, rule: draft[market] || null }) }));
        setDraft(({ [market]: done, ...rest }) => rest);
      }
      setMessage({ text: 'Saved. It starts with the next prediction.' });
    } catch (error) { setMessage({ bad: true, text: error.message }); }
    finally { setBusy(false); }
  }

  return <section className="cp-panel ll" aria-labelledby="ll-title">
    <h2 id="ll-title">Logic for the live predictions</h2>
    <p>Automatic changes a prediction's logic after a long losing run. Choose a logic to keep it on every draw until you change it here, or let it follow the logic with the lowest average daily losing streak. This changes the prediction for everyone: the website, Telegram and members' automation.</p>
    {!data && !message && <p>Loading…</p>}
    {data && <>
      <ul>{MARKETS.map(([id, name]) => {
        const m = data.markets[id], value = draft[id] ?? saved(id);
        return <li key={id} className={m.locked || m.lowest ? 'is-locked' : ''}>
          <label htmlFor={`ll-${id}`}>{name}</label>
          <select id={`ll-${id}`} value={value} disabled={busy} onChange={e => { setMessage(null); setDraft(d => ({ ...d, [id]: e.target.value })); }}>
            <option value="">Automatic</option>
            <option value={LOWEST}>Lowest daily average</option>
            <optgroup label={m.daily.days ? 'Always one logic, with its daily average' : 'Always one logic'}>
              {m.logics.map(l => <option key={l.rule} value={l.rule}>{l.short} ({l.long}){m.daily.averages[l.rule] === undefined ? '' : `: ${m.daily.averages[l.rule].toFixed(1)}`}</option>)}
            </optgroup>
          </select>
          <small>{value !== saved(id) ? 'Not saved yet' : status(m)}</small>
        </li>;
      })}</ul>
      <div className="ll-buttons">
        <button type="button" className="cp-btn cp-btn-main" disabled={busy || !changed.length} onClick={save}>{busy ? 'Saving…' : 'Save logics'}</button>
        <button type="button" className="cp-btn" disabled={busy || MARKETS.every(([id]) => (draft[id] ?? saved(id)) === LOWEST)} onClick={() => { setMessage(null); setDraft(Object.fromEntries(MARKETS.map(([id]) => [id, LOWEST]))); }}>Choose lowest daily average for all</button>
      </div>
    </>}
    {message && <p className={message.bad ? 'll-bad' : 'll-good'} role="status">{message.text}</p>}
    <p className="cp-note">Lowest daily average compares each logic's highest losing streak on the full days of the last 7, and can change logic after midnight. It never moves to Learning or Highest: choose those by name.</p>
    <p className="cp-note">Draws are random, so one logic is not more likely to win than another. A prediction kept on one logic does not change logic during a long losing run. Members who play only some logics in the extension wait while yours is not one of them.</p>
  </section>;
}

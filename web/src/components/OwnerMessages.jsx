import React, { useEffect, useState } from 'react';
import { apiRequest } from '../auth.js';

// Owner section: messages sent from the Contact page. Reply opens the owner's own email app.
export default function OwnerMessages() {
  const [data, setData] = useState(null), [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
  async function run(body) {
    setBusy(true); setNotice('');
    try { setData(await apiRequest('/admin/messages', body ? { method: 'POST', body: JSON.stringify(body) } : {})); }
    catch (error) { setNotice(error.message); }
    finally { setBusy(false); }
  }
  useEffect(() => { run(); }, []);
  function remove(item) { if (window.confirm(`Delete this message from ${item.name}? It cannot be brought back.`)) run({ id: item.id, action: 'delete' }); }

  return <>
    <div className="owner-section-title"><h3>Messages</h3><p>What people send from the Contact page. {data ? `${data.waiting} waiting for a reply.` : ''}</p></div>
    {notice && <div className="owner-notice" role="alert">{notice}</div>}
    <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => run()}>{busy ? 'Loading…' : 'Refresh'}</button>
    {data && !data.messages.length && <div className="owner-empty">No messages yet.</div>}
    <div className="owner-account-grid owner-messages">{data?.messages.map(item => <article key={item.id} className="owner-account-card">
      <h4>{item.name} <span className={`owner-badge${item.answeredAt ? ' owner-badge-muted' : ''}`}>{item.answeredAt ? 'Answered' : 'Waiting'}</span></h4>
      <small>{item.email}, {new Date(item.createdAt).toLocaleString()}</small>
      <p>{item.message}</p>
      <div className="owner-account-actions">
        <a className="btn btn-secondary" href={`mailto:${encodeURIComponent(item.email)}?subject=${encodeURIComponent('Your message to Emmy-Bet')}`}>Reply by email</a>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => run({ id: item.id, action: item.answeredAt ? 'waiting' : 'answered' })}>{item.answeredAt ? 'Mark as waiting' : 'Mark as answered'}</button>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => remove(item)}>Delete</button>
      </div>
    </article>)}</div>
    {data && data.total > data.messages.length && <p>Showing {data.messages.length} of {data.total}. Delete old ones to see the rest.</p>}
  </>;
}

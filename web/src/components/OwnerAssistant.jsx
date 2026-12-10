import React, { useEffect, useState } from 'react';
import { apiRequest } from '../auth.js';

// Owner section: who can use the AI assistant, how much it is used, what it costs, and the switch.
const date = value => value ? new Date(value).toLocaleDateString() : '--';
const usd = value => value === null || value === undefined ? '--' : `$${value.toFixed(2)}`;

export default function OwnerAssistant({ users = [] }) {
  const [data, setData] = useState(null);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  async function load() {
    try { setData(await apiRequest('/admin/assistant')); }
    catch (error) { setNotice(error.message); }
  }
  useEffect(() => { load(); }, []);

  async function act(body, done) {
    setBusy(true); setNotice('');
    try { setData(await apiRequest('/admin/assistant', { method: 'POST', body: JSON.stringify(body) })); if (done) setNotice(done); return true; }
    catch (error) { setNotice(error.message); return false; }
    finally { setBusy(false); }
  }
  async function grant(event) {
    event.preventDefault();
    const target = email.trim().toLowerCase();
    if (await act({ action: 'grant', email: target }, `${target} can now use the assistant.`)) setEmail('');
  }
  async function revoke(target) {
    if (!window.confirm(`Turn off the assistant for ${target}? They lose the chat button straight away. Their usage history stays in the totals.`)) return;
    await act({ action: 'revoke', email: target }, `${target} no longer has the assistant.`);
  }

  const granted = new Set((data?.members || []).map(m => m.email));
  return <>
    <div className="owner-section-title"><span className="overline">AI ASSISTANT</span><h3>Member assistant</h3>
      <p>A chat on every page that answers questions and suggests when to play or wait, using the prediction history, gap and time analysis, AI Optimize and each member's own automation and journal. You always have it. Members get it only when you turn it on for them.</p></div>
    {notice && <div className="owner-notice" role="status">{notice}<button type="button" aria-label="Dismiss notification" onClick={() => setNotice('')}>×</button></div>}
    {!data ? <div className="owner-empty">Loading the assistant…</div> : <>
      {!data.configured && <div className="owner-inline-note owner-full"><strong>Not set up yet</strong><span>Add ANTHROPIC_API_KEY to the website server's environment file (/etc/balls49/site.env), then restart the website. Until then nobody can use the assistant.</span></div>}
      <div className="owner-metrics" aria-label="Assistant usage">
        <div><span>Status</span><strong>{!data.configured ? 'Needs API key' : data.enabled ? 'On' : 'Off'}</strong></div>
        <div><span>Questions today</span><strong>{data.today.messages}</strong></div>
        <div><span>Cost today</span><strong>{usd(data.today.costUsd)}</strong></div>
        <div><span>Cost, last 30 days</span><strong>{usd(data.last30Days.costUsd)}</strong></div>
      </div>
      <p className="owner-result-count">Model: {data.model}. Each member can ask {data.memberDailyLimit} questions a day (Nigeria time). Your own questions today: {data.owner.messagesToday}. Costs are estimates from the token counts.</p>
      <div className="owner-account-actions owner-assistant-switch">
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => act({ action: 'switch', enabled: !data.enabled }, data.enabled ? 'Assistant switched off for everyone.' : 'Assistant switched on.')}>
          {data.enabled ? 'Switch the assistant off for everyone' : 'Switch the assistant on'}
        </button>
      </div>

      <form className="auth-form owner-approval-form" onSubmit={grant}>
        <label className="owner-full">Turn on for a member (registered email)<input type="email" list="owner-assistant-emails" value={email} onChange={e => setEmail(e.target.value)} placeholder="user@example.com" required /></label>
        <datalist id="owner-assistant-emails">{users.filter(u => !granted.has(u.email)).map(u => <option key={u.email} value={u.email} />)}</datalist>
        <div className="owner-form-footer owner-full"><span>They see the chat button the next time a page loads.</span><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Turn on assistant'}</button></div>
      </form>

      <div className="owner-section-title"><h3>Members with the assistant</h3></div>
      {!data.members.length ? <div className="owner-empty">No members yet. Turn it on for a member above.</div>
        : <div className="owner-account-grid">{data.members.map(member => <article key={member.email} className="owner-account-card">
          <div className="owner-account-heading"><span className="owner-avatar" aria-hidden="true">{member.email[0].toUpperCase()}</span><div><h4>{member.email}</h4><span className="owner-badge">Assistant on</span></div></div>
          <dl><div><dt>Turned on</dt><dd>{date(member.grantedAt)}</dd></div><div><dt>Questions today</dt><dd>{member.messagesToday} / {data.memberDailyLimit}</dd></div><div><dt>Last 30 days</dt><dd>{member.messages30Days}</dd></div></dl>
          <div className="owner-account-actions"><button type="button" className="owner-danger-button" disabled={busy} onClick={() => revoke(member.email)}>Turn off</button></div>
        </article>)}</div>}
    </>}
  </>;
}

import React, { useEffect, useState } from 'react';
import { apiRequest } from '../auth.js';
import PageBand from '../components/PageBand.jsx';
import SignInPanel from '../components/SignInPanel.jsx';
import './member-pages.css';

const markets = [
  ['betzero', 'BetZero'], ['bet49', 'Bet49'], ['rainbow', 'Rainbow Color'],
  ['totalColor', 'Total Color (3-way)'],  ['totalColor1', 'Winning Color'],
  ['hilo', 'High / Low'],
];
const planNames = { trial: 'Free Trial', premium: 'Premium', elite: 'Elite' };

export default function AccountPage() {
  const [state, setState] = useState({ loading: true });
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const refreshVisible = () => {
      if (document.visibilityState === 'visible') setRefresh(value => value + 1);
    };
    const timer = setInterval(refreshVisible, 60000);
    document.addEventListener('visibilitychange', refreshVisible);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refreshVisible); };
  }, []);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setState(current => current.account ? current : { loading: true });
    async function load() {
      try {
        const result = await apiRequest('/auth/me', { signal: controller.signal });
        if (!result.account) throw new Error('Your account details could not be loaded.');
        if (active) setState({ account: result.account });
      } catch (error) {
        if (!active) return;
        if (error.status !== 401) return setState({ error: error.message });
        try {
          await apiRequest('/admin/preview', { signal: controller.signal });
          if (active) setState({ owner: true });
        } catch (ownerError) {
          if (active) setState(ownerError.status === 401
            ? { signedOut: true } : { error: ownerError.message });
        }
      }
    }
    load();
    return () => { active = false; controller.abort(); };
  }, [refresh]);

  async function setReminders(on) {
    setState(current => ({ ...current, remindersError: '', account: { ...current.account, planReminders: on } }));
    try { await apiRequest('/account/plan-reminders', { method: 'POST', body: JSON.stringify({ on }) }); }
    catch (error) { setState(current => ({ ...current, remindersError: error.message, account: { ...current.account, planReminders: !on } })); }
  }

  const account = state.account;
  const expiry = Number(account?.expiresAt || account?.plan?.expiresAt) || null;
  const expired = account?.approvalStatus === 'expired' || (expiry && expiry <= Date.now());
  const tier = expired ? 'trial' : account?.plan?.tier || 'trial';
  const paid = tier === 'premium' || tier === 'elite';
  const approved = account?.approvalStatus === 'approved' && !expired;
  const available = paid ? markets.filter(([id]) => tier === 'elite' || account?.plan?.games?.includes(id)) : [];
  const expiryLabel = expiry ? new Date(expiry).toLocaleString(undefined, {
    day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
  }) : 'Not scheduled';
  const status = expired ? 'Plan expired' : approved ? 'Approved' : 'Awaiting approval';

  const daysLeft = expiry && !expired ? Math.ceil((expiry - Date.now()) / 86400000) : null;
  const extensionActive = account?.extensionExpiresAt > Date.now();

  return <main className="cp-page member-account">
    <PageBand title={account ? `Welcome${account.name ? `, ${account.name}` : ' back'}` : 'Your account'} text="Plan access, available markets, and your next steps in one place." />
    <div className="cp-wrap cp-body">
      {state.loading && <p className="cp-message" role="status">Loading your account...</p>}
      {state.error && <section className="cp-panel"><h2>Unable to load your account</h2><p className="cp-lead" role="alert">{state.error}</p><button className="btn btn-secondary" onClick={() => setRefresh(value => value + 1)}>Try again</button></section>}
      {state.signedOut && <SignInPanel title="Sign in to see your membership" text="Your account details are visible only after you sign in." points={['Your plan and when it ends', 'The markets you can open', 'Your reminder choice']} />}
      {state.owner && <section className="cp-call"><div><h2>Manage your members</h2><p>You are signed in as the owner. Manage approvals and plan previews from your owner controls.</p></div><div className="cp-call-actions"><a className="btn cp-btn-main" href="predictions.html">Open owner controls</a></div></section>}

      {account && <>
        <section className="member-top" aria-label="Membership overview">
          <article className="member-plan">
            <span className={`member-state${approved ? ' is-approved' : ''}`}>{status}</span>
            <h2>{tier === 'premium' && account.plan?.period === 'week' ? 'Premium · Weekly' : planNames[tier] || 'Free Trial'}</h2>
            {daysLeft !== null && <p className="member-days">{daysLeft} {daysLeft === 1 ? 'day' : 'days'} left</p>}
            <p>{paid ? 'Your approved markets are ready whenever new predictions arrive.' : 'You have 5 free picks every 3 hours. Each one appears in the final 10 seconds of the draw.'}</p>
            <div className="cp-call-actions"><a className="btn cp-btn-main" href={paid ? 'predictions.html' : 'free-trial.html'}>{paid ? 'Open predictions' : 'Open free trial'}</a><a className="btn cp-btn-line" href="history.html">View results</a></div>
          </article>
          <article className="cp-panel member-details"><h2>Membership details</h2>
            <dl><div><dt>Email</dt><dd>{account.email}</dd></div><div><dt>{expired ? 'Expired on' : 'Access expires'}</dt><dd>{expiryLabel}</dd></div><div><dt>Approved markets</dt><dd>{available.length ? `${available.length} of ${markets.length}` : 'Free trial selection'}</dd></div><div><dt>Telegram predictions</dt><dd>{paid && account.plan?.telegram ? 'Included. Contact the owner for access' : 'Not included in current access'}</dd></div></dl>
            <label className="member-reminders"><input type="checkbox" checked={account.planReminders !== false} onChange={event => setReminders(event.target.checked)} /><span>Email me before my plan ends</span></label>
            {state.remindersError && <p className="cp-note" role="alert">{state.remindersError}</p>}
            <button className="btn btn-secondary" onClick={() => setRefresh(value => value + 1)}>Refresh account details</button>
            <p className="cp-note">Dates are shown in your local time.</p></article>
        </section>

        <section aria-labelledby="member-markets"><div className="cp-head"><div><h2 id="member-markets">Your markets</h2><p className="cp-lead">{paid ? (available.length ? 'The markets with a tick are in your plan.' : 'No markets are listed for this plan. Contact the owner to review your approval.') : 'Free Trial gives you 5 picks every 3 hours, from any market. Premium unlocks selected games; Elite includes every market.'}</p></div><a className="btn btn-secondary" href="pricing.html">Compare plans</a></div>
          <ul className="member-markets">{markets.map(([id, name]) => { const open = available.some(([key]) => key === id);
            return <li key={id} className={open ? 'is-open' : ''}><strong>{name}</strong><span>{open ? 'Approved' : 'Not in your plan'}</span></li>; })}</ul></section>

        {(account.tools?.betting || account.extensionExpiresAt) && <section className="cp-panel member-extension"><div><h2>Extension membership</h2>
          <p className="cp-lead"><strong className={extensionActive ? 'cp-win' : undefined}>{account.extensionExpiresAt ? `${extensionActive ? 'Active until' : 'Expired on'} ${new Date(account.extensionExpiresAt).toLocaleString()}` : 'No extension access is currently approved.'}</strong></p>
          <p className="cp-lead">To renew it, contact the owner before it ends.</p></div>
          <a className="btn btn-secondary" href="automation.html">Open automation &amp; access key</a></section>}

        <section className="member-next" aria-label="Next steps">
          <article><h2>{expired ? 'Ready to return?' : paid ? 'Keep your membership up to date' : 'Ready for more access?'}</h2><p>{expired ? 'Your paid access has ended. Free Trial remains available while you arrange renewal.' : paid ? 'Your plan stays open until its expiry date. Renew the same plan early and the days you have left are added to the new ones.' : 'Paid access becomes available after the owner approves your chosen plan.'}</p><p>Upgrades and renewals are handled manually. Review the plans, then arrange approval with the owner. This page does not track payment or renewal requests.</p><a href="pricing.html">View plans and renewal options</a></article>
          <article><h2>Understand each prediction</h2><p>Learn what the labels mean, read past results, and find help when you need it.</p><a href="guide.html">Read the prediction guide</a><a href="history.html">Explore prediction history</a><a href="contact.html">Contact support</a></article>
        </section>
      </>}
    </div>
  </main>;
}

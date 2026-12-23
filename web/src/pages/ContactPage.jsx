import React, { useState } from 'react';
import { apiRequest } from '../auth.js';
import PageBand from '../components/PageBand.jsx';
import './public-pages.css';

export default function ContactPage() {
  const [busy, setBusy] = useState(false), [sentTo, setSentTo] = useState(''), [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    const form = Object.fromEntries(new FormData(event.currentTarget));
    try { await apiRequest('/public-contact', { method: 'POST', body: JSON.stringify(form) }); setSentTo(form.email); }
    catch (problem) { setError(problem.status ? problem.message : 'We could not reach the website. Check your connection and try again.'); }
    finally { setBusy(false); }
  }
  return <main className="cp-page contact-page">
    <PageBand title="Contact support" text="Send a message to the Emmy-Bet support team. Include the page or feature you need help with." />
    <div className="cp-wrap cp-body contact-layout">
      <section className="cp-panel contact-write" aria-labelledby="contact-title">
        {sentTo ? <div role="status"><h2 id="contact-title">Message sent</h2><p className="cp-lead">Thank you. We will reply to {sentTo}.</p><button type="button" className="btn btn-secondary contact-again" onClick={() => setSentTo('')}>Send another message</button></div> : <>
        <h2 id="contact-title">Send a message</h2><p className="cp-lead">Fields marked with * are required.</p>
        <form className="contact-fields" onSubmit={submit}>
          <label className="cp-field" htmlFor="contact-name"><span>Name <span aria-hidden="true">*</span></span><input id="contact-name" name="name" type="text" autoComplete="name" maxLength="100" required /></label>
          <label className="cp-field" htmlFor="contact-email"><span>Email <span aria-hidden="true">*</span></span><input id="contact-email" name="email" type="email" autoComplete="email" maxLength="254" required /></label>
          <label className="cp-field contact-message" htmlFor="contact-message"><span>Message <span aria-hidden="true">*</span></span><textarea id="contact-message" name="message" rows="7" maxLength="4000" required /></label>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send message'}</button>
          {error && <p className="contact-message contact-error" role="alert">{error}</p>}
          <p className="contact-message contact-keep">We keep your message and email address so we can reply.</p>
        </form></>}
      </section>
      <aside className="contact-help" aria-labelledby="contact-help-title"><h2 id="contact-help-title">Before you write</h2><p>The answer may already be on one of these pages.</p>
        <ul>
          <li><a href="guide.html"><strong>Prediction guide</strong><span>What each market and result means</span></a></li>
          <li><a href="pricing.html"><strong>Plans and pricing</strong><span>What each plan includes and how approval works</span></a></li>
          <li><a href="history.html"><strong>Results</strong><span>Past draws and how each pick ended</span></a></li>
          <li><a href="account.html"><strong>Your account</strong><span>Your plan, markets and expiry date</span></a></li>
        </ul></aside>
    </div>
  </main>;
}

import React from 'react';
import PageBand from '../components/PageBand.jsx';
import './public-pages.css';

export default function ContactPage() {
  return <main className="cp-page contact-page">
    <PageBand title="Contact support" text="Send a message to the Emmy-Bet support team. Include the page or feature you need help with." />
    <div className="cp-wrap cp-body contact-layout">
      <section className="cp-panel contact-write" aria-labelledby="contact-title">
        <h2 id="contact-title">Send a message</h2><p className="cp-lead">Fields marked with * are required.</p>
        <form className="contact-fields">
          <label className="cp-field" htmlFor="contact-name"><span>Name <span aria-hidden="true">*</span></span><input id="contact-name" name="name" type="text" autoComplete="name" required /></label>
          <label className="cp-field" htmlFor="contact-email"><span>Email <span aria-hidden="true">*</span></span><input id="contact-email" name="email" type="email" autoComplete="email" required /></label>
          <label className="cp-field contact-message" htmlFor="contact-message"><span>Message <span aria-hidden="true">*</span></span><textarea id="contact-message" name="message" rows="7" required /></label>
          <button className="btn btn-primary">Send message</button>
        </form>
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

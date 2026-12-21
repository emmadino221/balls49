import React from 'react';

export default function ContactPage() {
  return (
    <main className="page-wrap contact-page">
      <section className="page-intro">
        <h1>Contact support</h1>
        <p>Send a message to the Emmy-Bet support team. Include the page or feature you need help with.</p>
      </section>
      <section className="contact-grid">
        <aside className="contact-aside">
          <span className="contact-aside-mark" aria-hidden="true">✳</span>
          <h2>Before you write</h2>
          <p>For help understanding a market or reading your history, the prediction guide may have the answer.</p>
          <a className="cinematic-text-link" href="guide.html">Open the prediction guide</a>
          <div className="contact-aside-foot"><span className="contact-status-dot" /> Emmy-Bet support</div>
        </aside>
        <article className="content-card contact-form-card">
          <div className="contact-form-heading"><h2>Send a message</h2><p>Fields marked with * are required.</p></div>
          <form className="auth-form contact-form">
            <label htmlFor="contact-name">Name <span aria-hidden="true">*</span></label>
            <input id="contact-name" name="name" type="text" autoComplete="name" required />
            <label htmlFor="contact-email">Email <span aria-hidden="true">*</span></label>
            <input id="contact-email" name="email" type="email" autoComplete="email" required />
            <label htmlFor="contact-message">Message <span aria-hidden="true">*</span></label>
            <textarea id="contact-message" name="message" rows="5" required />
            <button className="btn btn-primary">Send Message</button>
          </form>
        </article>
      </section>
    </main>
  );
}

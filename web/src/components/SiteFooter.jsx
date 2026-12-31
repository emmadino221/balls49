import React from 'react';
import Logo from './Logo.jsx';
import { useMemberTools } from '../member-tools.js';

export default function SiteFooter({ session, onSignOut }) {
  const tools = useMemberTools();
  return <footer className="footer app-site-footer">
    <div className="footer-inner">
      <div className="footer-brand-block">
        <Logo className="footer-logo" />
        <p>49ja, football and basketball predictions, with every result kept on record.</p>
      </div>
      <div className="footer-col footer-col-explore">
        <h2>Pages</h2>
        <a href="about.html">About</a>
        <a href="pricing.html">Pricing</a>
        <a href="predictions.html">49ja predictions</a>
        <a href="virtual-football.html">Virtual Football</a>
        <a href="virtual-results.html">Virtual Football results</a>
        <a href="football.html">Football</a>
        <a href="basketball.html">Basketball</a>
        <a href="history.html">Prediction history</a>
        <a href="analysis.html">Prediction analysis</a>
        <a href="guide.html">Prediction guide</a>
        <a href="calculator.html">Martingale calculator</a>
        <a href="suggestions.html">Strategy suggestions</a>
        <a href="videos.html">Video library</a>
      </div>
      <div className="footer-col footer-col-start">
        <h2>Account and help</h2>
        <a href="account.html">My account</a>
        <a href="free-trial.html">Free trial</a>
        {session.user || session.admin
          ? <button className="footer-logout" type="button" onClick={onSignOut}>{session.admin ? 'Exit owner session' : 'Sign out'}</button>
          : <a href="login.html">Log in</a>}
        {tools.betting && <a href="automation.html">Automation dashboard</a>}
        {tools.virtual && <a href="virtual-automation.html">Virtual automation</a>}
        <a href="contact.html">Contact support</a>
        <a href="privacy.html">Privacy policy</a>
        <a href="terms.html">Terms of service</a>
      </div>
    </div>
    <div className="footer-bottom">
      <span>© {new Date().getFullYear()} Emmy-Bet</span>
      <span className="footer-note">For educational purposes only. 18+. Predictions can lose. Bet only what you can afford.</span>
    </div>
  </footer>;
}

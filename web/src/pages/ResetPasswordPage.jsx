import React, { useEffect, useState } from 'react';
import { apiRequest } from '../auth.js';
import AuthLayout, { PasswordInput } from './AuthLayout.jsx';

// Opened from "Forgot password?" it asks for the email; opened from the emailed link it sets the new password.
export default function ResetPasswordPage() {
  const [token, setToken] = useState(() => /^#[a-f0-9]{64}$/.test(window.location.hash) ? window.location.hash.slice(1) : '');
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [notice, setNotice] = useState(''), [done, setDone] = useState(false);
  // Keep the secret out of the address bar and copied links.
  useEffect(() => { if (window.location.hash) window.history.replaceState(null, '', window.location.pathname); }, []);

  async function send(path, body) {
    setBusy(true); setMessage(''); setNotice('');
    try { return await apiRequest(path, { method: 'POST', body: JSON.stringify(body) }); }
    catch (error) { setMessage(error.status ? error.message : 'We could not reach the website. Check your connection and try again.'); return null; }
    finally { setBusy(false); }
  }
  async function askForLink(event) {
    event.preventDefault();
    const result = await send('/auth/forgot-password', { email: new FormData(event.currentTarget).get('email') });
    if (result) setNotice(`${result.message} Check your spam folder too.`);
  }
  async function choose(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (form.get('password') !== form.get('confirm-password')) return setMessage('The passwords do not match.');
    if (await send('/auth/reset-password', { token, password: form.get('password') })) setDone(true);
  }

  if (done) return <AuthLayout mode="login" title="Password changed" description="You are signed out everywhere. Log in with your new password.">
    <div className="auth-success-message" role="status"><a className="btn btn-primary" href="login.html">Log in</a></div>
  </AuthLayout>;
  return <AuthLayout mode="login" title={token ? 'Choose a new password' : 'Forgot your password?'} description={token ? 'Use at least 10 characters.' : 'Enter your account email and we will send you a link to choose a new one.'}>
    {token ? <form className="auth-form auth-form-professional" onSubmit={choose}>
      <label htmlFor="reset-password">New password</label>
      <PasswordInput id="reset-password" name="password" autoComplete="new-password" minLength="10" maxLength="1024" required />
      <label htmlFor="reset-confirm">Confirm new password</label>
      <PasswordInput id="reset-confirm" name="confirm-password" autoComplete="new-password" minLength="10" maxLength="1024" required />
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
      <p className="auth-password-hint">Link not working? <button type="button" className="auth-text-button" onClick={() => { setToken(''); setMessage(''); }}>Get a new link</button></p>
    </form> : <form className="auth-form auth-form-professional" onSubmit={askForLink}>
      <label htmlFor="reset-email">Email address</label>
      <input id="reset-email" name="email" type="email" placeholder="you@example.com" autoComplete="email" maxLength="254" required />
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send link'}</button>
      <p className="auth-password-hint">Remembered it? <a href="login.html">Log in</a>.</p>
    </form>}
    {message && <p className="auth-feedback" role="alert">{message}</p>}
    {notice && <p role="status">{notice}</p>}
  </AuthLayout>;
}

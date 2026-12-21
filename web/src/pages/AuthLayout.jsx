import React from 'react';

export default function AuthLayout({ mode, title, description, children }) {
  const isSignup = mode === 'signup';
  return (
    <main className="auth-page-wrap">
      <section className="auth-shell" aria-label={isSignup ? 'Create an Emmy-Bet account' : 'Sign in to Emmy-Bet'}>
        <div className="auth-form-panel">
          <div className="auth-form-heading"><h1>{title}</h1><p>{description}</p></div>
          {children}
          <p className="auth-switch-link">{isSignup ? 'Already have an account?' : 'New to Emmy-Bet?'} <a href={isSignup ? 'login.html' : 'signup.html'}>{isSignup ? 'Log in' : 'Create an account'}</a></p>
          <p className="auth-approval-note">Paid plans are activated after manual approval by the site owner.</p>
        </div>
      </section>
    </main>
  );
}

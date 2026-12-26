import React, { useEffect, useState } from 'react';
import { Ball, HeroBoard, NextDraw } from '../components/HomeHero.jsx';
import './auth-page.css';

const HISTORY_API = import.meta.env.VITE_HISTORY_API_URL || '/api/public-history';
const FREE_ACCOUNT = [
  ['5 free 49ja picks every 3 hours', 'Choose a game and see its pick in the last 10 seconds before the draw.'],
  ['Your own betting journal', 'Keep a private record of what you staked, won and lost.'],
  ['Quick to start', 'Your name and email are all we ask for. We send a code to confirm it is you.'],
];

// Newest settled draw: lights the board and fills the "Latest draw" row. The page works without it.
function useLatestDraw() {
  const [draw, setDraw] = useState(null);
  useEffect(() => {
    let active = true, timer;
    async function load() {
      try {
        const response = await fetch(`${HISTORY_API}?limit=5&offset=0&range=5`, { cache: 'no-store' });
        const body = response.ok ? await response.json() : {};
        const latest = (body.predictions || []).find(item => item.result?.balls?.length);
        if (active && latest) setDraw(latest);
      } catch { /* Keep the last draw shown. */ }
      if (active) timer = setTimeout(load, 15000);
    }
    load();
    return () => { active = false; clearTimeout(timer); };
  }, []);
  return draw;
}

export function PasswordInput(props) {
  const [shown, setShown] = useState(false);
  return <span className="auth-password">
    <input {...props} type={shown ? 'text' : 'password'} />
    <button type="button" onClick={() => setShown(value => !value)} aria-controls={props.id} aria-label={shown ? 'Hide password' : 'Show password'}>{shown ? 'Hide' : 'Show'}</button>
  </span>;
}

export default function AuthLayout({ mode, title, description, children }) {
  const isSignup = mode === 'signup';
  const draw = useLatestDraw();
  return (
    <main className="auth-stage">
      <HeroBoard balls={draw?.result.balls} cells={294} />
      <div className="auth-row">
        <div className="auth-brand">
          <p className="auth-wordmark" aria-label="Emmy-Bet">emmy<span>-</span>bet</p>
          <p className="auth-tagline">49ja and football predictions, with every result on record.</p>
        </div>
        <section className="auth-card" aria-label={isSignup ? 'Create an Emmy-Bet account' : 'Sign in to Emmy-Bet'}>
          <div className="auth-form-heading"><h1>{title}</h1><p>{description}</p></div>
          {children}
          <p className="auth-switch-link">{isSignup ? 'Already have an account?' : 'New to Emmy-Bet?'} <a href={isSignup ? 'login.html' : 'signup.html'}>{isSignup ? 'Log in' : 'Create an account'}</a></p>
          <p className="auth-approval-note">Paid plans are activated after manual approval by the site owner.</p>
        </section>
        {isSignup
          ? <ul className="auth-side auth-benefits">{FREE_ACCOUNT.map(([name, text]) => <li key={name}><strong>{name}</strong><span>{text}</span></li>)}</ul>
          : <div className="auth-side auth-draw">
            <p className="auth-draw-head"><strong>Latest draw</strong><span>{draw ? `#${draw.drawId}` : ''}</span></p>
            <div className="hero-balls" key={draw?.drawId || 'none'}>{draw ? draw.result.balls.map((number, index) => <Ball key={index} number={number} />) : <p>Loading the latest draw…</p>}</div>
            <NextDraw />
          </div>}
      </div>
    </main>
  );
}

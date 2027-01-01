import Bet49Pick from '../components/Bet49Pick';
import React, { useEffect, useState } from 'react';
import Skip49 from '../components/Skip49.jsx';
import TotalColorPick from '../components/TotalColorPick.jsx';
import { OptimizerCall } from '../components/OptimizerCall.jsx';
import StreakWarning, { useStreakWarnings } from '../components/StreakWarning.jsx';
import { GameTabs } from '../components/PageBand.jsx';
import { HeroBoard } from '../components/HomeHero.jsx';
import './free-trial.css';

const HISTORY_API = import.meta.env.VITE_HISTORY_API_URL || '/api/public-history';
const CLOCK_API = import.meta.env.VITE_CLOCK_API_URL || HISTORY_API.replace(/\/public-history(?:\?.*)?$/, '/public-clock');
const PREDICTION_API = import.meta.env.VITE_LIVE_PREDICTION_API_URL || HISTORY_API.replace(/\/public-history(?:\?.*)?$/, '/public-current-prediction');
const markets = [
  { id: 'betzero', name: 'BetZero', help: 'Four numbers. Wins when none of them is drawn.' },
  { id: 'bet49', name: 'Bet49', help: 'One number. Wins when it is drawn.' },
  { id: 'rainbow', name: 'Rainbow Color', help: 'One color. Wins when at least two drawn balls are that color.' },
  { id: 'totalColor', name: 'Total Color (3-way)', help: 'Three of the four outcomes. Wins when the draw ends on any of them.' },
  { id: 'totalColor1', name: 'Winning Color', help: 'One color. Wins when it is the winning color of the draw.' },
  { id: 'hilo', name: 'High / Low', help: 'Whether the six balls add up to a high or a low total.' },
];

function countdown(value) {
  if (value === null) return '--:--';
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}

function Ball({ value }) {
  const n = Number(value);
  const color = n === 49 ? 'yellow' : n % 3 === 1 ? 'red' : n % 3 === 2 ? 'blue' : 'green';
  return <span className={`ball-number ball-${color}`}>{value}</span>;
}

function Pick({ record, market }) {
  if (!record) return <span className="no-pick">Waiting for the next prediction</span>;
  const pick = record.predicted || {};
  if (market === 'betzero') return pick.betzero?.length ? <span className="pick-balls">{pick.betzero.map((n, i) => <Ball key={`${n}-${i}`} value={n} />)}</span> : <span className="no-pick">No active pick this draw</span>;
  if (market === 'bet49') return <Bet49Pick value={pick.bet49} />;
  if (market === 'rainbow') return pick.rainbow && pick.rainbow !== 'SKIP' ? <span className={`color-name color-${String(pick.rainbow).toLowerCase()}`}><i />{pick.rainbow}</span> : pick.rainbowSkip === '49' ? <Skip49 /> : <span className="no-pick">No active pick this draw</span>;
  if (market === 'hilo') return pick.hilo && pick.hilo !== 'SKIP' ? <span className={`range-tag range-${String(pick.hilo).toLowerCase()}`}>{pick.hilo}</span> : <span className="no-pick">No active pick this draw</span>;
  if (market === 'totalColor') {
    return <TotalColorPick pick={pick.totalColor} />;
  }
  if (market === 'totalColor1') return pick.totalColor1?.status === 'ACTIVE' ? <span className="pick-colors">{pick.totalColor1.top1.map(color => <span className={`color-name color-${String(color).toLowerCase()}`} key={color}><i />{color === 'black' ? 'No winning color' : color}</span>)}</span> : <span className="no-pick">No active pick this draw</span>;
  return <span className="no-pick">Waiting</span>;
}

function SummaryModelBadge({ label }) {
  if (!['ENTER', 'HOLD', 'LEARNING'].includes(label)) return null;
  return <span className={`summary-model-badge summary-model-${label.toLowerCase()}`} aria-label={`Summary model recommendation: ${label.toLowerCase()}`}>Summary · {label}</span>;
}

export default function FreeTrialPage() {
  const [selectedMarket, setSelectedMarket] = useState(() => {
    try { const saved = localStorage.getItem('balls49-trial-market'); return markets.some(item => item.id === saved) ? saved : 'betzero'; }
    catch { return 'betzero'; }
  });
  const [clock, setClock] = useState(null);
  const [prediction, setPrediction] = useState(null);
  const [previous, setPrevious] = useState(null);
  // From the server: { signIn: true } for guests, the free picks left for accounts, null with a plan. undefined until it answers.
  const [trial, setTrial] = useState(undefined);
  const [takenDraw, setTakenDraw] = useState(null);   // the draw this visitor asked a free pick for
  const [now, setNow] = useState(Date.now());
  const streakWarnings = useStreakWarnings();
  const secondsLeft = clock ? Math.max(0, Math.ceil((clock.deadline - now) / 1000)) : null;
  const revealOpen = secondsLeft !== null && secondsLeft > 0 && secondsLeft <= 10;
  const taking = Boolean(clock) && takenDraw === String(clock.drawId);
  const activePrediction = prediction && String(prediction.drawId) === String(clock?.drawId) ? prediction : null;
  const activePredictionKey = activePrediction
    ? `${activePrediction.drawId}:${selectedMarket}:${JSON.stringify(activePrediction.predicted || {})}`
    : 'waiting';

  useEffect(() => {
    let active = true;
    async function refreshClock() {
      try {
        const response = await fetch(CLOCK_API, { cache: 'no-store' });
        if (!response.ok) throw new Error('clock unavailable');
        const value = await response.json();
        if (active && Number.isFinite(Number(value.timeLeftSeconds)) && value.drawId) {
          // The reading was taken from Bet9ja ageMs ago, so the draw closes that much sooner.
          const receivedAt = Date.now();
          const ageMs = Math.max(0, Number(value.ageMs) || 0);
          setClock({ ...value, receivedAt, deadline: receivedAt - ageMs + Number(value.timeLeftSeconds) * 1000 });
        }
      } catch { if (active) setClock(current => current && Date.now() - current.receivedAt < 15000 ? current : null); }
    }
    refreshClock();
    const poll = window.setInterval(refreshClock, 2500);
    const tick = window.setInterval(() => setNow(Date.now()), 500);
    return () => { active = false; window.clearInterval(poll); window.clearInterval(tick); };
  }, []);

  useEffect(() => {
    let active = true;
    async function refreshPrediction() {
      try {
        const url = new URL(PREDICTION_API, window.location.href);
        url.searchParams.set('market', selectedMarket);
        if (taking) url.searchParams.set('take', '1');
        const response = await fetch(url, { cache: 'no-store', credentials: 'include' });
        if (!response.ok) throw new Error('prediction unavailable');
        const value = await response.json();
        if (active) { setPrediction(value.prediction || null); setPrevious(value.previous || null); setTrial(value.trial || null); }
      } catch { if (active) setPrediction(null); }
    }
    refreshPrediction();
    const poll = window.setInterval(refreshPrediction, 2000);
    return () => { active = false; window.clearInterval(poll); };
  }, [selectedMarket, taking]);

  function changeMarket(value) {
    setSelectedMarket(value);
    try { localStorage.setItem('balls49-trial-market', value); } catch { /* Selection persistence is optional. */ }
  }

  const live = clock && now - clock.receivedAt < 15000;
  const game = markets.find(item => item.id === selectedMarket);
  const revealed = activePrediction && revealOpen;
  const lastOutcome = previous?.result?.[selectedMarket];
  const backAt = trial?.resetsAt ? new Date(trial.resetsAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : null;
  // The last pick stays on show for its own draw, so "none left" waits for the next one.
  const noneLeft = trial?.left === 0 && !(taking && revealOpen && !trial.market);
  const canAsk = trial?.left > 0 && !taking && secondsLeft > 0;
  const message = trial?.market ? `You already used your pick for this draw on ${markets.find(item => item.id === trial.market)?.name || trial.market}. You can choose another game from the next draw.`
    : secondsLeft === null || trial === undefined ? 'Waiting for the live countdown'
      : secondsLeft === 0 ? 'Draw closing. Waiting for the next one.'
        : revealOpen ? 'Waiting for this draw’s pick'
          : `Your pick appears here in ${secondsLeft - 10} seconds`;

  return <main className="cp-page trial-page">
    <div className="trial-stage">
      <HeroBoard balls={previous?.result?.balls} cells={294} />
      <div className="cp-wrap trial-row">
        <div className="trial-copy">
          <h1>Try our 49ja picks free</h1>
          <p>Get 5 free picks every 3 hours, for any game. Each one shows in the last 10 seconds before the draw closes.</p>
          <ol className="trial-steps">
            <li><strong>Sign up free</strong><span>Your picks are saved to your account. <a href="signup.html">Create one</a></span></li>
            <li><strong>Choose a game</strong><span>Ask for its pick when you are ready to use one.</span></li>
            <li><strong>Watch the countdown</strong><span>At 00:10 your pick appears.</span></li>
          </ol>
        </div>
        <section className="trial-card" aria-label="Your free pick">
          <div className="trial-clock">
            <div><strong>{clock ? `Draw #${clock.drawId}` : 'Next draw'}</strong><span className={`countdown-live${live ? ' is-live' : ''}`}><i />{live ? 'Live' : 'Connecting'}</span></div>
            <b className={revealOpen ? 'is-open' : ''} aria-live="off">{countdown(secondsLeft)}</b>
          </div>
          <h2 id="trial-choose">Choose your game</h2>
          <GameTabs items={markets.map(item => [item.id, item.name])} value={selectedMarket} onChange={changeMarket} disabled={revealOpen && taking} />
          <p className="trial-help">{game?.help}{revealOpen && taking && ' Your choice is locked for this draw.'}</p>
          <div className={`trial-pick${revealed ? ' is-open' : ''}`}>
            {revealed ? <><span>Your free {game?.name} pick</span><Pick key={activePredictionKey} record={activePrediction} market={selectedMarket} /></>
              : trial?.signIn ? <><p>Sign up first to use your 5 free picks</p><div className="trial-actions"><a className="btn btn-primary" href="signup.html">Create free account</a><a className="btn btn-secondary" href="login.html">Log in</a></div></>
                : noneLeft ? <><p>You have used your {trial.limit} free picks.{backAt && ` Your next ${trial.limit} open at ${backAt}.`}</p><a className="btn btn-primary" href="pricing.html">See every pick with a plan</a></>
                  : canAsk ? <><p>Use a free pick on this draw?</p><button className="btn btn-primary" type="button" onClick={() => setTakenDraw(String(clock.drawId))}>Get the {game?.name} pick</button></>
                    : <p>{message}</p>}
          </div>
          {trial?.limit && <p className="trial-left"><span aria-hidden="true">{Array.from({ length: trial.limit }, (_, i) => <i key={i} className={i < trial.left ? 'is-left' : ''} />)}</span><span><strong>{trial.left} of {trial.limit}</strong> free picks left{backAt && trial.left > 0 && `. All ${trial.limit} are back at ${backAt}`}</span></p>}
          {revealed && <SummaryModelBadge label={activePrediction.summaryLabel} />}
          {revealed && <OptimizerCall optimizer={activePrediction.optimizer} />}
          <StreakWarning warnings={streakWarnings} market={selectedMarket} name={game.name} drawId={clock?.drawId} />
          <div className="trial-last"><span>Last draw{previous ? ` #${previous.drawId}` : ''}</span><Pick record={previous} market={selectedMarket} /><span className={`outcome-badge ${String(lastOutcome || 'pending').toLowerCase()}`}>{lastOutcome || 'Waiting'}</span></div>
        </section>
      </div>
    </div>
    <section className="cp-wrap trial-plans"><div><h2>Want every pick, and earlier?</h2><p>Premium covers selected games. Elite includes all six markets and Telegram access.</p></div><a className="btn btn-primary" href="predictions.html#plans">Compare plans</a></section>
  </main>;
}

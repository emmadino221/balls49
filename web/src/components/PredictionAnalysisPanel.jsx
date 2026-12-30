import React, { useEffect, useState } from 'react';
import { apiRequest } from '../auth.js';
import { Ring } from './Ring.jsx';
import MarketForm from './MarketForm.jsx';
import ColorTimes from './ColorTimes.jsx';
import TotalColorLearning from './TotalColorLearning.jsx';
import BetzeroLearning from './BetzeroLearning.jsx';
import GameLearning from './GameLearning.jsx';

// How often luck alone supports one picked number: 6 of 49 come out in a draw.
const USUAL = { betzero: 43 / 49, bet49: 6 / 49 };
// No percentage of the current pick: BetZero Single has none, and Rainbow shows its color counts instead.
const FORM_ONLY = ['betzeroSingle', 'rainbow'];
const word = value => value === 'black' ? 'No winning color' : /^[a-z]/.test(value) ? value[0].toUpperCase() + value.slice(1) : String(value);

// Rainbow has the practice prediction in its color counts. Every other game starts with the practice prediction, above everything else.
const LEARNING = { betzero: BetzeroLearning, totalColor: TotalColorLearning, betzeroSingle: GameLearning, bet49: GameLearning, totalColor1: GameLearning, hilo: GameLearning };
export default function PredictionAnalysisPanel(props) {
  const Learning = LEARNING[props.market];
  return !Learning ? <MarketAnalysis {...props} />
    : <div className="pi-analysis"><Learning key={props.market} market={props.market} member={Boolean(props.signedIn && props.hasAccess)} /><div className="pi-form"><MarketAnalysis {...props} /></div></div>;
}

function MarketAnalysis({ market, name, luck, drawId, hasAccess, signedIn }) {
  // Results of finished draws are public, so everyone sees that part.
  const form = <>{market === 'rainbow' && <ColorTimes member={Boolean(signedIn && hasAccess)} />}<MarketForm market={market} name={name} luck={luck} drawId={drawId} /></>;
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!hasAccess || !signedIn || FORM_ONLY.includes(market)) return undefined;
    let active = true;
    let timeout;
    let controller;
    let inFlight = false;

    async function load() {
      if (!active || document.hidden || inFlight) return;
      inFlight = true;
      controller = new AbortController();
      let nextDelay = 5000;
      try {
        const result = await apiRequest(`/account/analysis?market=${encodeURIComponent(market)}`, { signal: controller.signal });
        if (!active) return;
        setPayload({ ...result, receivedAt: Date.now() });
        setError(null);
        nextDelay = result.status === 'LIVE' ? 5000 : 2000;
      } catch (requestError) {
        if (!active || controller.signal.aborted) return;
        setPayload(null);
        setError(requestError);
      } finally {
        inFlight = false;
        if (active && !document.hidden) timeout = window.setTimeout(load, nextDelay);
      }
    }

    function refreshWhenVisible() {
      window.clearTimeout(timeout);
      if (document.hidden) controller?.abort();
      else load();
    }

    setPayload(null);
    setError(null);
    load();
    document.addEventListener('visibilitychange', refreshWhenVisible);
    window.addEventListener('focus', refreshWhenVisible);
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller?.abort();
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      window.removeEventListener('focus', refreshWhenVisible);
    };
  }, [hasAccess, market, signedIn]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const message = (title, text, action) => <div className="pi-analysis"><section><div className="pi-title"><h3>{title}</h3><p>{text}</p></div>{action && <div className="pi-actions">{action}</div>}</section>{form}</div>;
  if (FORM_ONLY.includes(market)) return <div className="pi-analysis">{form}</div>;
  if (!signedIn) return message('Sign in to see the current pick', 'Members see how each number or color of the current pick has done.', <a className="btn btn-primary" href="login.html">Log in</a>);
  if (!hasAccess || error?.status === 403) return message('Unlock the current pick', 'The current pick is included with Premium and Elite plans for this market.', <a className="btn btn-primary" href="pricing.html">View plans</a>);
  if (error) return message('The current pick is unavailable right now', `${error.message} It will try again by itself.`);
  if (!payload) return <div className="pi-analysis"><section><p role="status">Loading the current pick…</p></section>{form}</div>;

  const remaining = payload.secondsRemaining == null
    ? 0
    : Math.max(0, payload.secondsRemaining - Math.floor((now - payload.receivedAt) / 1000));
  const live = payload.status === 'LIVE' && remaining > 0 && now - payload.receivedAt < 20000;
  const selected = live ? payload.analysis.find(item => item.market === market) : null;

  const usual = USUAL[market];
  return <div className="pi-analysis pg">
    <section aria-label="Current pick">
      <div className="pi-title">{live && <span className="pi-live">{remaining}s left</span>}<h3>{live ? `Current pick, draw #${payload.drawId}` : 'Current pick'}</h3>
        <p>{!live ? 'Waiting for the next prediction.' : !selected?.items.length ? 'No active pick for this market on this draw.'
          : <>Each ring shows how often it went the right way in the last {selected.items[0].sampleSize} finished draws.{usual ? ' The yellow mark is what luck gives.' : ''} It is not the chance of winning the next draw.</>}</p></div>
      {live && selected?.items.length > 0 && <ul className="pi-picks">{selected.items.map((item, index) => <li key={`${item.value}-${index}`}>
        <Ring value={item.support === null ? 0 : item.support / 100} mark={usual} label={`${word(item.value)}: ${item.support ?? 'no'}% of ${item.sampleSize} draws`}>
          {item.type === 'number' ? <span className={`ball-number ball-${item.color}`}>{item.value}</span> : item.type === 'color' ? <span className={`pi-swatch is-${item.color || item.value}`} /> : <span className="pi-word">{item.value}</span>}</Ring>
        <strong>{item.support === null ? '--' : `${item.support}%`}</strong>
        <small>{item.type === 'color' && <b>{word(item.value)}. </b>}{item.description}, {item.count} of {item.sampleSize}{item.sampleSize < 20 ? '. Few draws so far' : ''}</small>
        {item.selected && selected.items.some(other => !other.selected) && <span className="pi-chosen">Our pick</span>}</li>)}</ul>}
    </section>
    {form}
  </div>;
}

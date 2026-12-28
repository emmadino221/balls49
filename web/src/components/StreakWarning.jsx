import React, { useEffect, useState } from 'react';
import './streak-warning.css';

// The losing streak warning (streak-warning.js on the server), with each visitor's own on/off button.
const HISTORY_API = import.meta.env.VITE_HISTORY_API_URL || '/api/public-history';
const WARNING_API = HISTORY_API.replace(/\/public-history(?:\?.*)?$/, '/public-streak-warnings');
const KEY = 'emmy-bet-streak-warning';
const savedOn = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
const inHundred = value => value < 0.01 ? 'less than 1' : `${Math.round(value * 100)}`;
const losses = n => `${n} ${n === 1 ? 'loss' : 'losses'}`;

export function useStreakWarnings() {
  const [on, setOn] = useState(savedOn);
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!on) return undefined;
    let active = true, timer;
    async function load() {
      try {
        const response = await fetch(WARNING_API, { cache: 'no-store' });
        if (!response.ok) throw new Error('unavailable');
        const value = await response.json();
        if (active) setData({ ...value, at: Date.now() });
      } catch {
        // A warning that is no longer up to date is taken away, not left on the screen.
        if (active) setData(current => current && Date.now() - current.at < 60000 ? current : null);
      } finally { if (active) timer = window.setTimeout(load, 5000); }
    }
    load();
    return () => { active = false; window.clearTimeout(timer); };
  }, [on]);
  const toggle = () => setOn(value => { try { localStorage.setItem(KEY, value ? 'off' : 'on'); } catch { /* Kept for this visit only. */ } return !value; });
  return { on, toggle, data: on ? data : null };
}

export const hasWarning = (warnings, market) => ['warning', 'long'].includes(warnings.data?.markets?.[market]?.level);

function words(name, w) {
  if (w.level === 'long') return ['Long losing streak now', `${name} has lost ${w.losses} in a row. Fewer than 1 in 20 of its losing streaks get to ${w.long}.`];
  const odds = `A streak of ${w.long} or more comes in the next ${w.ahead} picks about ${inHundred(w.chance)} times in 100. Usually it is ${inHundred(w.usual)}.`;
  if (w.level === 'warning') return ['Warning: a long losing streak may be forming', `${name} has lost ${w.losses} in a row. ${odds}`];
  if (w.level === 'watch') return ['Watch: losses are building up', `${name} has lost ${w.losses} in a row. ${odds}`];
  return ['No warning', w.losses ? `${name} has ${losses(w.losses)} in a row now. That is normal.` : `${name} won its last pick.`];
}

// market: the game on screen. drawId: the draw being played; a warning two or more results behind is not shown.
export default function StreakWarning({ warnings, market, name, drawId }) {
  const { on, toggle, data } = warnings;
  const w = data?.markets?.[market];
  const current = w && (!drawId || Number(drawId) - Number(data.afterDraw) <= 2);
  const [title, text] = current ? words(name, w) : [];
  const r = w?.record;
  return <section className={`streak-warning${current ? ` is-${w.level}` : ''}`} aria-label="Losing streak warning">
    <button type="button" className="streak-warning-switch" role="switch" aria-checked={on} onClick={toggle}>
      <i aria-hidden="true" /><span>Losing streak warning</span><b>{on ? 'On' : 'Off'}</b>
    </button>
    {on && !current && <p className="streak-warning-wait">Checking the latest results…</p>}
    {current && <>
      <div className="streak-warning-text" role="status"><strong>{title}</strong><p>{text}</p></div>
      <div className="streak-warning-run" role="img" aria-label={`${losses(w.losses)} in a row. A long streak is ${w.long}.`}>
        {Array.from({ length: w.long }, (_, i) => <i key={i} className={i < w.losses ? 'is-lost' : ''} />)}
      </div>
      <details>
        <summary>How this is worked out</summary>
        {r?.warned > 0 && r.other > 0 && <p>In the last {data.days} days, a long streak came after {inHundred(r.warnedLong / r.warned)} in 100 warnings, and {inHundred(r.otherLong / r.other)} in 100 times without one.</p>}
        <p>The losses in a row set the warning. Recent results, today, this hour, the gaps between long streaks and runs of wins are checked too, and count only when they have proved useful in the saved results.</p>
        {w.signs.length > 0 && <ul>{w.signs.map(sign => <li key={sign.id}>{sign.text}. <span>{sign.counted ? 'Counted' : 'Not counted: not proven'}</span></li>)}</ul>}
        <p>Draws are random. The next pick still loses about {inHundred(w.nextLoss)} times in 100, with or without a warning.</p>
      </details>
    </>}
  </section>;
}

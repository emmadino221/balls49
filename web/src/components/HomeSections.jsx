import React, { useEffect, useState } from 'react';
import TeamCrest from './TeamCrest.jsx';
import { bestPick } from '../football-picks.js';
import './home-sections.css';

const ballColor = number => (number === 49 ? 'yellow' : ['green', 'red', 'blue'][number % 3]);

// True once the element has been scrolled to; bars fill from zero at that moment.
export function useSeen() {
  const [element, ref] = useState(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || !element) return undefined;
    if (!('IntersectionObserver' in window)) { setSeen(true); return undefined; }
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) setSeen(true); }, { threshold: .25 });
    observer.observe(element);
    return () => observer.disconnect();
  }, [seen, element]);
  return [ref, seen];
}

function NumberList({ title, rows }) {
  return <div className="number-list"><h3>{title}</h3>
    <ol>{rows.map(({ number, count }) => <li key={number}><span className={`ball-number ball-${ballColor(number)}`}>{number}</span><span>{count} times</span></li>)}</ol>
  </div>;
}

// How often each of the 49 numbers came out in the loaded draws.
export function NumberChart({ draws }) {
  const [ref, seen] = useSeen();
  const counts = Array.from({ length: 49 }, (_, index) => ({ number: index + 1, count: 0 }));
  (draws || []).forEach(draw => draw.result.balls.forEach(ball => { const row = counts[Number(ball) - 1]; if (row) row.count += 1; }));
  const ranked = [...counts].sort((a, b) => b.count - a.count || a.number - b.number), most = ranked[0].count || 1;
  const empty = draws && !draws.length;
  return <section className="number-band" ref={ref} aria-labelledby="home-numbers" hidden={empty}>
    <div className="page-container">
      <h2 id="home-numbers">Which numbers came out most?</h2>
      <p>How many times each number came out in the last {draws?.length || 100} draws. Every draw is random, so a number is never due.</p>
      <div className={`number-chart${seen && draws ? ' is-seen' : ''}`} role="img" aria-label={draws ? `Number ${ranked[0].number} came out most, ${ranked[0].count} times. Number ${ranked[48].number} came out least, ${ranked[48].count} times.` : 'Loading'}>
        {counts.map(({ number, count }) => <span key={number} className={`number-bar is-${ballColor(number)}`} title={`Number ${number}: ${count} times`}>
          <small>{count}</small><i style={{ height: `${count / most * 100}%`, transitionDelay: `${number * 12}ms` }} /><b>{number}</b></span>)}
      </div>
      {draws && <div className="number-lists"><NumberList title="Came out most" rows={ranked.slice(0, 6)} /><NumberList title="Came out least" rows={ranked.slice(-6).reverse()} /></div>}
    </div>
  </section>;
}

export function NextMatch({ match }) {
  const [ref, seen] = useSeen();
  const chance = match?.prediction?.probabilities;
  if (!match || !['HOME', 'DRAW', 'AWAY'].every(side => Number.isFinite(chance?.[side]))) return null;
  const sides = [['HOME', match.home], ['DRAW', 'Draw'], ['AWAY', match.away]], pick = bestPick(match.prediction, match.home, match.away);
  return <section className="match-band" ref={ref} aria-labelledby="home-match">
    <div className="page-container">
      <div className="match-head"><h2 id="home-match">Next Premier League match</h2>
        <span>{new Date(match.kickoff).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</span></div>
      <div className="match-teams">
        <strong><TeamCrest id={match.homeId} name={match.home} size="lg" />{match.home}</strong><span>v</span>
        <strong><TeamCrest id={match.awayId} name={match.away} size="lg" />{match.away}</strong>
      </div>
      <div className={`match-bar${seen ? ' is-seen' : ''}`} aria-hidden="true">{sides.map(([side]) => <i key={side} className={`is-${side.toLowerCase()}`} style={{ flexGrow: chance[side] }} />)}</div>
      <ul className="match-chances">{sides.map(([side, name]) => <li key={side}><b>{Math.round(chance[side])}%</b>{side === 'DRAW' ? name : `${name} win`}</li>)}</ul>
      {pick && <p className="match-pick">Our pick: <strong>{pick.label}</strong> ({Math.round(pick.probability)}%)</p>}
      <a className="btn hero-btn-main" href="football.html">See all match predictions</a>
    </div>
  </section>;
}

export function TrialBand() {
  return <section className="trial-band"><div className="page-container">
    <div><h2>Try our 49ja picks free</h2><p>Sign up for 5 free picks every 3 hours, shown in the last 10 seconds before the draw.</p></div>
    <a className="btn btn-primary" href="free-trial.html">Start free trial</a>
  </div></section>;
}

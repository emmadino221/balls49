import React from 'react';
import { NAMES } from '../color-lead.js';
import { verdict } from '../color-next.js';

const pct = (n, of) => of ? `${(n / of * 100).toFixed(1).replace(/\.0$/, '')}%` : '--';
const WORDS = { learning: 'Too few picks to compare with luck yet.', luck: 'So far it does as well as luck, not better.', above: 'So far it does better than luck. It has to stay that way over many more draws.', below: 'So far it does worse than luck.' };

// A prediction made from the record, to see whether the record is worth anything. The live prediction never uses it.
export default function ColorPractice({ practice, pick, member }) {
  if (!practice) return null;
  const { real, back, recent, luck } = practice;
  return <section className="cn cp-practice" aria-labelledby="pr-title">
    <div className="pi-title"><h3 id="pr-title">Practice prediction</h3>
      <p>The record picks one color for the next draw, and we note whether it won, for the last 30 days. It is a test: our live Rainbow prediction does not use it.</p></div>
    <div className="pr-top">
      <div className="pr-pick">{!member ? <p>The practice pick for the next draw is shown to members with Rainbow in their plan.</p>
        : practice.learned < practice.ready ? <p>It makes its first pick after {practice.ready} draws. It has learned from {practice.learned} so far.</p>
          : pick ? <><span className={`ct-ball is-${pick.color}`} aria-hidden="true" /><div><h4>{NAMES[pick.color]}</h4><p>Practice pick for draw #{pick.drawId}. Wins when 2 or more balls are {NAMES[pick.color].toLowerCase()}.</p></div></>
            : <p>Waiting for the next practice pick.</p>}</div>
      <dl className="pi-facts"><div><dt>Won</dt><dd className="cp-win">{real.won.toLocaleString()}</dd></div><div><dt>Lost</dt><dd className="cp-loss">{(real.played - real.won).toLocaleString()}</dd></div>
        <div><dt>Win rate</dt><dd>{pct(real.won, real.played)}</dd></div><div><dt>Luck gives</dt><dd>{pct(luck, 1)}</dd></div><div><dt>Longest losing run</dt><dd>{real.longestLosing}</dd></div></dl>
    </div>
    {recent.length > 0 && <div><ol className="pi-strip" aria-label="Last practice results, oldest first">{recent.map(p => <li key={p.drawId} className={p.outcome === 'W' ? 'is-win' : 'is-loss'} title={`Draw #${p.drawId}: ${NAMES[p.color]}, ${p.outcome === 'W' ? 'won' : 'lost'}`}><span className="sr-only">{p.outcome === 'W' ? 'Won' : 'Lost'}</span></li>)}</ol>
      <p className="pg-key"><span><i className="pi-won" />Won</span><span><i className="pi-lost" />Lost</span><span>Newest last</span></p></div>}
    <p className="cn-sum">{real.played ? WORDS[verdict([real.won, real.played], luck)] : 'Counting starts with the next draw.'}{back.played > 0 && ` Tried on ${back.played.toLocaleString()} earlier draws, it won ${pct(back.won, back.played)}.`}</p>
  </section>;
}

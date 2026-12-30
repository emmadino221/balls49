import React from 'react';
import { verdict } from '../color-next.js';

const pct = (n, of) => of ? `${(n / of * 100).toFixed(1).replace(/\.0$/, '')}%` : '--';
const WORDS = { learning: 'Too few picks to compare with luck yet.', luck: 'So far it does as well as luck, not better.', above: 'So far it does better than luck. It has to stay that way over many more draws.', below: 'So far it does worse than luck.' };

// A prediction made from the record, to see whether the record is worth anything. The live prediction uses it only when the owner chooses Learning (Highest for BetZero's second one).
// pick: how the pick for the next draw is shown; describe: a finished pick in words.
export default function ColorPractice({ practice, pick, member, market, live, intro, describe, plan = market, title = 'Practice prediction', id = 'pr-title' }) {
  if (!practice) return null;
  const { real, back, recent, luck } = practice;
  return <section className="cn cp-practice" aria-labelledby={id}>
    <div className="pi-title"><h3 id={id}>{title}</h3>
      <p>{intro} {live ? `Our live ${market} prediction uses this pick now.` : `It is a test: our live ${market} prediction does not use it.`}</p></div>
    <div className="pr-top">
      <div className="pr-pick">{!member ? <p>The practice pick for the next draw is shown to members with {plan} in their plan.</p>
        : practice.learned < practice.ready ? <p>It makes its first pick after {practice.ready} draws. It has learned from {practice.learned} so far.</p>
          : pick || <p>Waiting for the next practice pick.</p>}</div>
      <dl className="pi-facts"><div><dt>Won</dt><dd className="cp-win">{real.won.toLocaleString()}</dd></div><div><dt>Lost</dt><dd className="cp-loss">{(real.played - real.won).toLocaleString()}</dd></div>
        <div><dt>Win rate</dt><dd>{pct(real.won, real.played)}</dd></div><div><dt>Luck gives</dt><dd>{pct(luck, 1)}</dd></div><div><dt>Highest losing streak</dt><dd>{real.longestLosing}</dd></div></dl>
    </div>
    {recent.length > 0 && <div><ol className="pi-strip" aria-label="Last practice results, oldest first">{recent.map(p => <li key={p.drawId} className={p.outcome === 'W' ? 'is-win' : 'is-loss'} title={`Draw #${p.drawId}: ${describe(p)}, ${p.outcome === 'W' ? 'won' : 'lost'}`}><span className="sr-only">{p.outcome === 'W' ? 'Won' : 'Lost'}</span></li>)}</ol>
      <p className="pg-key"><span><i className="pi-won" />Won</span><span><i className="pi-lost" />Lost</span><span>Newest last</span></p></div>}
    <p className="cn-sum">{real.played ? WORDS[verdict([real.won, real.played], luck)] : 'Counting starts with the next draw.'}{back.played > 0 && ` Tried on ${back.played.toLocaleString()} earlier draws, it won ${pct(back.won, back.played)}, and its highest losing streak was ${back.longestLosing}.`}</p>
  </section>;
}

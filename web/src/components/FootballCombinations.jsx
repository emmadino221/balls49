import React, { useState } from 'react';
import TeamCrest from './TeamCrest';

const RESULT = { WIN: 'Won', LOSS: 'Lost', VOID: 'Void' };

const Crest = ({ id, name }) => <TeamCrest id={id} name={name} size="sm" />;

// The combinations published automatically by football-service.js, one per size. Basketball uses it too, with its own words and badges.
export default function FootballCombinations({ data, Badge = Crest, unit = 'matches',
  intro = 'Our surest pick from each match across all six competitions: win or draw, over 1.5 goals or under 3.5 goals.',
  advice = 'Every pick must win, so longer lists lose far more often. In our test on past seasons, the surest 3 picks of a week all came in about 83 times in 100, 5 picks 66, 10 picks 29 and 20 picks only 6. Safer picks also pay lower odds.' }) {
  const [size, setSize] = useState(3);
  if (!data) return null;
  const one = unit === 'games' ? 'game' : 'match';
  const list = data.find(item => item.size === size);
  return <section className="football-combinations" aria-labelledby="combination-title">
    <h2 id="combination-title">Combinations</h2>
    <p>{intro}</p>
    <div className="football-market-tabs" role="group" aria-label="Combination size">{data.map(item => <button key={item.size} type="button" aria-pressed={item.size === size} onClick={() => setSize(item.size)}>{item.size} {unit}</button>)}</div>
    <article className="content-card football-combination-card fb-combination">
      {list.selections.length ? <>
        <header><h3>{size}-{one} combination</h3><span>Published {new Date(list.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</span></header>
        <ol>{list.selections.map(p => <li key={p.id}>
          <div className="combination-match"><strong className="rfx-inline-fixture"><b className="fb-combo-team"><Badge id={p.homeId} short={p.homeShort} name={p.home} />{p.home}</b> <i>vs</i> <b className="fb-combo-team"><Badge id={p.awayId} short={p.awayShort} name={p.away} />{p.away}</b></strong>
            <span>{RESULT[p.result] || `${p.probability}%`}</span></div>
          <p><strong>{p.label}</strong>{p.score ? `, final score ${p.score}` : ''}</p>
          <small>{p.league}, {new Date(p.kickoff).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small>
        </li>)}</ol>
      </> : <p>The next {size}-{one} combination appears here once there are enough upcoming {unit} with a pick.</p>}
    </article>
    <details><summary>How combinations work</summary>
      <p>Each list is published automatically and never changes afterwards. The next list of that size is published once every {one} in this one has started. Results fill in after full time.</p>
      <p>{advice}</p></details>
  </section>;
}

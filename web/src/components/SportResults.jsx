import React, { useState } from 'react';
import './sport-results.css';

// The parts shared by the football and basketball results: a tick or cross for every pick, the
// teams with their final score, the won and lost counts, and the finished matches by day.
const WORD = { WIN: 'Won', LOSS: 'Lost', VOID: 'Void', PENDING: 'To play' };
const known = outcome => (WORD[outcome] ? outcome : 'PENDING');
const PATHS = { WIN: 'M6 12.5l4 4 8-9', LOSS: 'M7 7l10 10M17 7L7 17', VOID: 'M7 12h10', PENDING: 'M12 6.5V12l3.5 2' };

export function Mark({ outcome, hidden = false }) {
  const o = known(outcome);
  return <span className={`sr-mark is-${o.toLowerCase()}`} role={hidden ? undefined : 'img'} aria-label={hidden ? undefined : WORD[o]} aria-hidden={hidden || undefined} title={WORD[o]}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[o]} /></svg></span>;
}

export const Outcome = ({ outcome, words = WORD }) => <strong className={`sr-outcome is-${known(outcome).toLowerCase()}`}>
  <Mark outcome={outcome} hidden />{words[known(outcome)]}</strong>;

// "2 - 1" as [2, 1], or null before the final score.
const goals = score => { const m = /^(\d+)\s*-\s*(\d+)$/.exec(score || ''); return m ? [Number(m[1]), Number(m[2])] : null; };

export function Teams({ p, Badge }) {
  const score = goals(p.score);
  const row = (id, short, name, mine, other) => <span className={`sr-team${score && mine > other ? ' is-winner' : ''}`}>
    <Badge id={id} short={short} name={name} /><span>{name}</span>{score && <b>{mine}</b>}</span>;
  return <div className="sr-teams">
    {row(p.homeId, p.homeShort, p.home, score?.[0], score?.[1])}{row(p.awayId, p.awayShort, p.away, score?.[1], score?.[0])}
  </div>;
}

// One match of a combination: its result, the teams and the pick.
export function CombinationPick({ p, Badge }) {
  const o = known(p.result);
  return <li className={`sr-leg is-${o.toLowerCase()}`}>
    <Mark outcome={o} />
    <Teams p={p} Badge={Badge} />
    <div className="sr-pick"><strong>{p.label}</strong>
      <small>{o === 'PENDING' && Number.isFinite(p.probability) ? `${p.probability}% chance, ` : ''}{p.league}</small>
      <small>{new Date(p.kickoff).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></div>
  </li>;
}

// items: [{ name, won, lost, note, last }]; last: outcomes of the newest picks, oldest first.
export function Record({ items, label }) {
  return <dl className="sr-record" aria-label={label}>{items.map(({ name, won, lost, note, last }) => <div key={name}>
    <dt>{name}</dt>
    <dd><span className="sr-count"><b>{won}</b> won</span><span className="sr-count"><b>{lost}</b> lost</span></dd>
    <dd className="sr-bar" aria-hidden="true">{won > 0 && <i className="is-win" style={{ flexGrow: won }} />}{lost > 0 && <i className="is-loss" style={{ flexGrow: lost }} />}</dd>
    <dd className="sr-note">{won + lost ? `${Math.round(won / (won + lost) * 100)}% won` : 'None finished yet'}{note ? `, ${note}` : ''}</dd>
    {last?.length > 0 && <dd className="sr-last"><small>Last {last.length}</small><span>{last.map((o, i) => <Mark key={i} outcome={o} />)}</span></dd>}
  </div>)}</dl>;
}

const PAGE = 20;
// matches: [{ p, picks: [{ name, label, probability, outcome }] }]
export function MatchResults({ matches, Badge, label }) {
  const [shown, setShown] = useState(PAGE);
  const sorted = [...matches].sort((a, b) => Date.parse(b.p.kickoff) - Date.parse(a.p.kickoff));
  const days = [];
  for (const match of sorted.slice(0, shown)) {
    const day = new Date(match.p.kickoff).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    if (days.at(-1)?.day === day) days.at(-1).list.push(match); else days.push({ day, list: [match] });
  }
  return <section className="sr-days" aria-label={label}>
    {days.map(({ day, list }) => <div key={day} className="sr-day"><h3>{day}</h3><ul>{list.map(({ p, picks }) => <li key={p.id} className="sr-match">
      <time dateTime={new Date(p.kickoff).toISOString()}>{new Date(p.kickoff).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</time>
      <Teams p={p} Badge={Badge} />
      <ul className="sr-picks">{picks.map(x => <li key={x.name} className={x.label ? `is-${known(x.outcome).toLowerCase()}` : 'is-none'}>
        {x.label ? <Mark outcome={x.outcome} /> : <span className="sr-mark is-none" aria-hidden="true" />}
        <span><small>{x.name}</small><strong>{x.label || 'No pick'}</strong></span></li>)}</ul>
    </li>)}</ul></div>)}
    {sorted.length > shown && <button type="button" className="btn btn-secondary sr-more" onClick={() => setShown(n => n + PAGE)}>Show more results</button>}
  </section>;
}

// The newest finished outcomes of one market, oldest first.
export const lastOutcomes = (list, count = 10) => [...list].filter(x => ['WIN', 'LOSS'].includes(x.outcome))
  .sort((a, b) => Date.parse(a.kickoff) - Date.parse(b.kickoff)).slice(-count).map(x => x.outcome);

import React, { useEffect, useState } from 'react';
import { apiRequest } from '../auth.js';
import { GAMES, PERIODS, daysBetween, expected, howOften, oneIn } from '../streak-odds.js';
import { useSeen } from './HomeSections.jsx';
import './streak-odds.css';

const whole = value => Math.round(value < 1000 ? value : Number(value.toPrecision(3))).toLocaleString('en-GB');
const sizeOf = count => (count <= 12 ? 'l' : count <= 24 ? 'm' : count <= 48 ? 's' : 'xs');

const dayName = day => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

function useRealStreaks() {
  const [real, setReal] = useState(null);
  useEffect(() => {
    let active = true;
    apiRequest('/public-daily-streaks').then(body => { if (active) setReal(body); }).catch(() => {});
    return () => { active = false; };
  }, []);
  return real;
}

// How long a losing streak can get in each 49ja game, and how often it comes.
export default function StreakOdds() {
  const [ballsRef, ballsSeen] = useSeen(), [marksRef, marksSeen] = useSeen();
  const [id, setId] = useState('betzero');
  const game = GAMES.find(item => item.id === id), { win, name } = game;
  const [losses, setLosses] = useState(() => expected(win, 1));
  const real = useRealStreaks(), last = real?.selected, lastLosses = last?.markets?.[id]?.worstLosses, worst = real?.worst?.markets?.[id];
  const marks = PERIODS.map(([label, days]) => ({ label, count: expected(win, days) }));
  const longest = marks.at(-1).count, most = Math.max(longest + 1, worst?.losses || 0), jump = Math.ceil(most / 15);
  const rows = Array.from({ length: Math.floor(most / jump) }, (_, i) => (i + 1) * jump);
  const often = howOften(daysBetween(win, losses));
  const choose = next => { setId(next.id); setLosses(expected(next.win, 1)); };
  return <section className="streak-band" aria-labelledby="home-streaks">
    <div className="page-container">
      <h2 id="home-streaks">How long can a losing streak get?</h2>
      <p className="so-lead">Every game has losing streaks, and no prediction can stop them. Choose a game to see how often they come if you play every draw.</p>
      <div className="so-games" role="group" aria-label="Game">{GAMES.map(item => <button type="button" key={item.id} aria-pressed={item.id === id} onClick={() => choose(item)}>{item.name}</button>)}</div>

      <div className="so-stage">
        <div className="so-result" aria-live="polite">
          <p><strong>{losses}</strong> {losses === 1 ? 'loss' : 'losses in a row'}</p>
          <p className="so-often">{often[0].toUpperCase() + often.slice(1)}</p>
          <p>The chance that your next {losses === 1 ? 'bet loses' : `${losses} bets all lose`} is 1 in {oneIn(win, losses) < 10 ? oneIn(win, losses).toFixed(1).replace('.0', '') : whole(oneIn(win, losses))}.</p>
        </div>
        <div ref={ballsRef} className={`so-balls is-${sizeOf(losses)}`} key={id} aria-hidden="true">{ballsSeen && Array.from({ length: losses }, (_, i) => <i key={i} style={{ '--turn': i % 90, '--pace': `${Math.min(90, 1100 / losses)}ms` }}><svg viewBox="0 0 24 24"><path d="m7.5 7.5 9 9m0-9-9 9" /></svg></i>)}</div>
      </div>

      <label className="so-slider"><span>Slide to change the streak</span>
        <input type="range" min="1" max={most} value={losses} aria-valuetext={`${losses} losses in a row, ${often}`} style={{ '--at': `${(losses - 1) / (most - 1) * 100}%` }} onChange={event => setLosses(Number(event.target.value))} /></label>

      <h3>The losing streak to expect in {name}</h3>
      <div ref={marksRef} className={`so-marks${marksSeen ? ' is-seen' : ''}`}>{marks.map(({ label, count }, i) => <button type="button" key={label} aria-pressed={count === losses} aria-label={`${label}: ${count} losses in a row`} onClick={() => setLosses(Math.max(1, count))}>
        <span className="so-column"><b>{count}</b><i style={{ '--share': count / longest, '--turn': i }} /></span><span>{label}</span></button>)}</div>

      {Number.isInteger(lastLosses) && <dl className="so-real">
        <div><dt>Our longest {name} losing streak on {dayName(last.day)}</dt><dd>{lastLosses} in a row</dd></div>
        {worst && <div><dt>Our longest since {dayName(real.worst.from)}, on {dayName(worst.day)}</dt><dd>{worst.losses} in a row</dd></div>}</dl>}
      <details><summary>See the {name} table</summary>
        <table><thead><tr><th scope="col">Losses in a row</th><th scope="col">Chance</th><th scope="col">How often</th></tr></thead>
          <tbody>{rows.map(n => <tr key={n}><th scope="row">{n}</th><td>1 in {n === 1 || oneIn(win, n) < 10 ? oneIn(win, n).toFixed(1) : whole(oneIn(win, n))}</td><td>{howOften(daysBetween(win, n))}</td></tr>)}</tbody></table>
      </details>
      <p className="so-note">These are averages for random draws, about 1,728 a day. A long streak can come sooner, or twice in one day. After many losses, a win is not due: the next bet has the same chance as always.</p>
    </div>
  </section>;
}

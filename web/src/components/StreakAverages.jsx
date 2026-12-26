import React, { useEffect, useState } from 'react';
import { apiRequest } from '../auth.js';
import { GAMES } from '../streak-odds.js';
import { useSeen } from './HomeSections.jsx';
import './streak-averages.css';

const RUN = 2600;   // how long the longest row takes to fill, in milliseconds
const dayName = day => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });

// The server adds each finished day by itself, so an open page only has to ask again now and then.
function useAverages() {
  const [data, setData] = useState(null);
  useEffect(() => {
    let active = true, timer;
    async function load() {
      try { const body = await apiRequest('/public-streak-averages'); if (active) setData(body); }
      catch { /* keep the last figures */ }
      finally { if (active) timer = setTimeout(load, 600000); }
    }
    load();
    return () => { active = false; clearTimeout(timer); };
  }, []);
  return data;
}

// Counts from 0 to `end` once `start` is true: slowly at first, so the short rows can be followed too.
function useCount(end, start) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!start || !end) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setCount(end); return undefined; }
    let frame, began;
    const step = now => {
      began ??= now;
      const part = Math.min(1, (now - began) / RUN);
      setCount(end * part ** 1.6);
      if (part < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [end, start]);
  return count;
}

// On phones the balls go on to a second line, so that they stay big enough to see.
function usePhone() {
  const [phone, setPhone] = useState(() => window.matchMedia('(max-width: 767px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 767px)'), change = () => setPhone(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  return phone;
}

// Balls grow in one after another. The last one stays smaller: 0.7 of a loss is a ball of 0.7 size.
// Less than a fifth would only look like a speck, so it is left out.
const ballsFor = losses => Math.ceil(losses - .2);
const Balls = React.memo(({ total, now, across }) => <svg viewBox={`0 0 ${across * 10} ${Math.ceil(ballsFor(total) / across) * 10}`} aria-hidden="true">
  {Array.from({ length: Math.max(0, ballsFor(now)) }, (_, i) => <g key={i} transform={`translate(${i % across * 10 + 5} ${Math.floor(i / across) * 10 + 5}) scale(${Math.min(1, now - i).toFixed(2)})`}>
    <circle r="4.4" fill="url(#sa-ball)" /><path d="m-1.5-1.5 3 3m0-3-3 3" /></g>)}
</svg>);

// One row for each game, sharing one ball size with the other list.
function Rows({ rows, places, days: allDays }) {
  const [ref, seen] = useSeen(), count = useCount(rows.at(-1).average, seen), across = usePhone() ? 22 : places;
  return <ol ref={ref} className="sa-rows">{rows.map(({ id, name, average, days }) => {
    const now = Math.min(average, count);
    return <li key={id} className={now >= average ? 'is-done' : undefined}>
      <span className="sa-name">{name}{days < allDays && <small>{days} {days === 1 ? 'day' : 'days'}</small>}</span>
      <div className="sa-track" style={{ '--at': now / places }}><Balls total={average} now={now} across={across} />
        <strong><span aria-hidden="true">{now.toFixed(1)}</span><span className="sr-only">{average} losses in a row</span></strong></div>
    </li>;
  })}</ol>;
}

const VIRTUAL = [['win', 'Win'], ['over', 'Over 1.5'], ['over25', 'Over 2.5'], ['under', 'Under 1.5'], ['gg', 'GG'], ['ng', 'NG']].map(([id, name]) => ({ id, name }));
const rowsFor = (games, data) => games.filter(game => data?.markets?.[game.id]?.average > 0).map(game => ({ ...game, ...data.markets[game.id] })).sort((a, b) => a.average - b.average);
const daysText = days => (days === 1 ? 'the last full day' : `the average of the last ${days} full days`);

// The average worst losing streak a day in each 49ja game and virtual football market, one ball for each loss in a row.
export default function StreakAverages() {
  const data = useAverages(), virtual = data?.virtual;
  const games = rowsFor(GAMES, data), football = rowsFor(VIRTUAL, virtual);
  const places = Math.ceil(Math.max(games.at(-1)?.average || 0, football.at(-1)?.average || 0));
  if (!places) return null;
  return <section className="average-band" aria-labelledby="home-averages">
    <div className="page-container">
      <h2 id="home-averages">The worst losing streak on an average day</h2>
      <p>We take the longest losing streak of every full day, then work out the average of those days. Each ball is one loss in a row.</p>
      <svg className="sa-defs" aria-hidden="true"><defs><radialGradient id="sa-ball" cx=".33" cy=".27" r=".8">
        <stop offset="0" stopColor="#ff9a90" /><stop offset=".34" stopColor="#dc4a41" /><stop offset=".78" stopColor="#a3221b" /><stop offset="1" stopColor="#7d1712" /></radialGradient></defs></svg>
      {games.length > 0 && <><h3>49ja games</h3>
        <p>This is {daysText(data.days)}, up to {dayName(data.to)}.</p>
        <Rows rows={games} places={places} days={data.days} /></>}
      {virtual && <><h3>Virtual football</h3>
        {football.length > 0 ? <><p>This is {daysText(virtual.days)}, up to {dayName(virtual.to)}. An Over 1.5 round has two picks, and it is lost if either one loses.</p>
          <Rows rows={football} places={places} days={virtual.days} /></>
          : <p>The first full day is still being counted. The averages appear here after midnight in Nigeria.</p>}</>}
      <p className="sa-note">Updated every day after midnight in Nigeria. Some days are worse than the average, so these numbers are not a limit.</p>
    </div>
  </section>;
}

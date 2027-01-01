import React, { useEffect, useState } from 'react';
import { apiRequest } from '../auth';
import { dayText, monthDays, monthText, moveMonth } from '../calendar-month.js';
import './daily-streak-history.css';

const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const FULL_DAY = 1296;   // fewer draws than this (a full day has about 1,728) means part of the day is missing

// A month at a time. Only days with a record can be chosen.
function Calendar({ dates, value, onChange }) {
  const [month, setMonth] = useState(value.slice(0, 7)), open = new Set(dates), first = dates.at(-1).slice(0, 7), last = dates[0].slice(0, 7);
  return <div className="ds-calendar" role="group" aria-label="Choose a day">
    <div className="ds-month"><button type="button" aria-label="Previous month" disabled={month <= first} onClick={() => setMonth(moveMonth(month, -1))}><i className="is-back" aria-hidden="true" /></button>
      <strong aria-live="polite">{monthText(month)}</strong>
      <button type="button" aria-label="Next month" disabled={month >= last} onClick={() => setMonth(moveMonth(month, 1))}><i aria-hidden="true" /></button></div>
    <div className="ds-days">{WEEK.map(name => <abbr key={name} title={name}>{name.slice(0, 3)}</abbr>)}
      {monthDays(month).map((day, i) => day
        ? <button type="button" key={day} disabled={!open.has(day)} aria-pressed={day === value} aria-label={dayText(day)} onClick={() => onChange(day)}>{Number(day.slice(8))}</button>
        : <span key={`gap-${i}`} />)}</div>
    <p>Faint days have no record. Today appears after midnight in Nigeria.</p>
  </div>;
}

// The longest losing streak of each prediction on one finished day, one ball for each loss in a row.
export default function DailyStreakHistory({ markets }) {
  const [day, setDay] = useState(''), [data, setData] = useState(null), [usual, setUsual] = useState(null), [error, setError] = useState(''), [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setLoading(true);
    async function load() {
      try {
        const response = await apiRequest(`/public-daily-streaks${day ? `?day=${encodeURIComponent(day)}` : ''}`);
        if (active) { setData(response); setError(''); }
      } catch (e) { if (active) setError(e.message); }
      finally { if (active) setLoading(false); }
    }
    load();
    const timer = setInterval(load, 60000);
    return () => { active = false; clearInterval(timer); };
  }, [day]);
  useEffect(() => {
    let active = true;
    apiRequest('/public-streak-averages').then(body => { if (active) setUsual(body); }).catch(() => { /* the averages are only an extra */ });
    return () => { active = false; };
  }, []);

  const dates = data?.dates || [], chosen = day || dates[0], picked = data?.selected, shown = picked?.day === chosen;
  const rows = picked ? markets.map(m => {
    const s = picked.markets[m.id];
    return { ...m, ...s, picks: s ? s.wins + s.losses : 0, average: usual?.markets?.[m.id]?.average };
  }).sort((a, b) => (b.picks ? b.worstLosses : -1) - (a.picks ? a.worstLosses : -1)) : [];
  return <section aria-labelledby="daily-streaks">
    <div className="cp-head"><div><h2 id="daily-streaks">Daily worst losing streaks</h2>
      <p className="cp-lead">Choose a day to see the most losses in a row each prediction had. Each ball is one loss.</p></div></div>
    {error && <p className="cp-message" role="alert">Could not load the daily records: {error}</p>}
    {!data && loading && <p className="cp-message" role="status">Loading the daily records…</p>}
    {data && !dates.length && !error && <p className="cp-message">No finished days yet. The first one appears after midnight in Nigeria.</p>}
    {dates.length > 0 && <div className="cp-panel ds-panel">
      <Calendar dates={dates} value={chosen} onChange={setDay} />
      {picked && <div className={`ds-day${shown ? '' : ' is-old'}`} aria-busy={!shown}>
        <div className="ds-title" role="status"><h3>{dayText(chosen)}</h3><span>{shown ? `${picked.draws.toLocaleString()} draws` : error ? 'Not loaded' : 'Loading…'}</span></div>
        {shown && picked.draws < FULL_DAY && <p className="ds-part">Part of this day is missing, so the real streaks may have been longer.</p>}
        <ol>{rows.map(r => <li key={r.id}>
          <div className="ds-name"><strong>{r.label}</strong>{r.picks > 0 && <span>{r.wins.toLocaleString()} won, {r.losses.toLocaleString()} lost</span>}</div>
          {r.picks > 0 ? <>
            <div className="ds-balls" aria-hidden="true">{Array.from({ length: r.worstLosses }, (_, i) => <i key={i} />)}</div>
            <p className="ds-count"><strong>{r.worstLosses}</strong><span>{r.worstLosses === 1 ? 'loss' : 'losses'} in a row</span>{r.average > 0 && <small>Average day: {r.average}</small>}</p></>
            : <p className="ds-none">No finished picks that day</p>}
        </li>)}</ol>
      </div>}
    </div>}
    <p className="cp-note">Each day runs from midnight to midnight in Nigeria, and streaks start again from zero. A win ends a streak; a skipped pick does not.{usual?.days > 1 && ` “Average day” is the average of the last ${usual.days} full days.`}</p>
  </section>;
}

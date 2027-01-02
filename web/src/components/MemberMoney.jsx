import React, { useEffect, useMemo, useRef, useState } from 'react';
import { dayText, monthDays, monthText, moveMonth } from '../calendar-month.js';
import { PRESETS, bars, chooseDay, moneyIn, presetRange } from '../money-range.js';
import './daily-streak-history.css';
import './member-money.css';

const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHOWN = 10;
export const signed = value => value == null ? '–' : `${value < 0 ? '−' : value > 0 ? '+' : ''}₦${Math.abs(Math.round(value)).toLocaleString('en-NG')}`;
export const compact = value => `${value < 0 ? '−' : ''}₦${Math.abs(value).toLocaleString('en-NG', { notation: 'compact', maximumFractionDigits: 1 })}`;
const tone = value => value > 0 ? 'is-up' : value < 0 ? 'is-down' : '';
const shortDay = day => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const fullDay = day => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
export const rangeText = ({ from, to }) => from === to ? fullDay(from) : `${fullDay(from)} to ${fullDay(to)}`;
const nameOf = row => row.name || row.member;

// The days the owner is looking at: a ready choice, or two days pressed on the calendar.
export function useMoneyRange(overview) {
  const [choice, setChoice] = useState({ id: 'week' });
  const first = useMemo(() => (overview?.rows || []).reduce((day, row) => { const own = row.money?.days?.[0]?.[0]; return own && (!day || own < day) ? own : day; }, null), [overview]);
  const today = overview?.today;
  const range = !today ? null : choice.id === 'dates' ? choice : presetRange(choice.id, today, first);
  return { range, choice, setChoice, first: first || today, today };
}

function RangeCalendar({ range, first, today, onChange }) {
  const [month, setMonth] = useState(range.to.slice(0, 7));
  return <div className="mm-calendar"><div className="ds-calendar" role="group" aria-label="Choose the first and last day">
    <div className="ds-month"><button type="button" aria-label="Previous month" disabled={month <= first.slice(0, 7)} onClick={() => setMonth(moveMonth(month, -1))}><i className="is-back" aria-hidden="true" /></button>
      <strong aria-live="polite">{monthText(month)}</strong>
      <button type="button" aria-label="Next month" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(moveMonth(month, 1))}><i aria-hidden="true" /></button></div>
    <div className="ds-days">{WEEK.map(name => <abbr key={name} title={name}>{name.slice(0, 3)}</abbr>)}
      {monthDays(month).map((day, i) => day
        ? <button type="button" key={day} disabled={day < first || day > today} aria-pressed={day === range.from || day === range.to} className={day > range.from && day < range.to ? 'is-between' : ''} aria-label={dayText(day)} onClick={() => onChange({ id: 'dates', ...chooseDay(range, day) })}>{Number(day.slice(8))}</button>
        : <span key={`gap-${i}`} />)}</div>
    <p role="status">{range.open ? `From ${fullDay(range.from)}. Now press the last day.` : 'Press the first day, then the last day.'}</p>
  </div></div>;
}

export function RangePicker({ money }) {
  const { range, choice, setChoice, first, today } = money, [open, setOpen] = useState(false);
  return <div className="mm-range">
    <div className="mm-tabs" role="group" aria-label="Choose the days">
      {PRESETS.map(([id, label]) => <button type="button" key={id} aria-pressed={choice.id === id} onClick={() => { setChoice({ id }); setOpen(false); }}>{label}</button>)}
      <button type="button" aria-pressed={choice.id === 'dates'} aria-expanded={open} onClick={() => setOpen(!open)}>Choose dates</button>
    </div>
    {open && <RangeCalendar range={choice.id === 'dates' ? choice : { from: range.from, to: range.to }} first={first} today={today} onChange={next => { setChoice(next); if (!next.open) setOpen(false); }} />}
  </div>;
}

// Every member's result side by side: losses to the left of the line, money made to the right.
export function MoneyStage({ rows, money, onOpen }) {
  const { range } = money, [all, setAll] = useState(false);
  const results = useMemo(() => rows.map(row => ({ row, result: range && moneyIn(row.money, range) })).filter(x => x.result).sort((a, b) => b.result.total - a.result.total), [rows, range?.from, range?.to, range?.all]);
  if (!range) return null;
  const members = results.filter(x => x.row.access !== 'owner'), up = members.filter(x => x.result.total > 0), down = members.filter(x => x.result.total < 0);
  const most = Math.max(1, ...results.map(x => Math.abs(x.result.total)));
  // A long list keeps both ends: the most made and the most lost.
  const shown = all || results.length <= SHOWN ? results : [...results.slice(0, SHOWN / 2), ...results.slice(-SHOWN / 2)];
  return <section className="mm-stage" aria-labelledby="mm-title">
    <header><div><h2 id="mm-title">Made or lost</h2><p>{rangeText(range)}</p></div>
      <dl><div><dt>Members up</dt><dd className="is-up">{up.length}</dd></div><div><dt>Members down</dt><dd className="is-down">{down.length}</dd></div></dl></header>
    <RangePicker money={money} />
    {!results.length ? <p className="mm-none">Nobody’s automation has a settled bet on these days. Try a longer time.</p> : <>
      <div className="mm-axis" aria-hidden="true"><span>Lost</span><span>Made</span></div>
      <ol className="mm-board">{shown.map(({ row, result }) => <li key={row.clientId}>
        <button type="button" onClick={() => onOpen(row.clientId)} aria-label={`${nameOf(row)}: ${result.total < 0 ? 'lost' : 'made'} ${signed(Math.abs(result.total)).replace('+', '')}. Show each day`}>
          <b>{nameOf(row)}</b>
          <span className="mm-track"><i className={tone(result.total)} style={{ width: `${Math.max(result.total ? .6 : 0, Math.abs(result.total) / most * 50)}%` }} /></span>
          <strong className={tone(result.total)}>{signed(result.total)}</strong>
        </button></li>)}</ol>
      {results.length > SHOWN && <button type="button" className="mm-more" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${results.length}`}</button>}
    </>}
    <p className="mm-small">Press a name to see each day. Your own session is shown but not counted as a member.</p>
  </section>;
}

// The small graph on a member's card.
export function MiniBars({ result, range }) {
  const list = bars(result.days, result.days[0]?.[0] > range.from ? result.days[0][0] : range.from, range.to), most = Math.max(1, ...list.map(b => Math.abs(b.total)));
  return <span className="mm-mini" aria-hidden="true">{list.map(b => <i key={b.from}><u className={tone(b.total)} style={{ height: `${b.total ? Math.max(6, Math.abs(b.total) / most * 50) : 0}%` }} /></i>)}</span>;
}

export function useWidth() {
  const ref = useRef(null), [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return undefined;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return [ref, width];
}

export function steps(low, high) {
  const raw = Math.max(1, high - low) / 4, size = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(n => n * size).find(n => n >= raw), list = [];
  for (let n = Math.floor(low / step); n <= Math.ceil(high / step - 1e-9); n++) list.push(n * step);
  return list;
}

// Each day's result as a bar above or below the zero line. Point at or press a bar to read it.
export function DayBars({ list }) {
  const [ref, width] = useWidth(), [at, setAt] = useState(null), H = 270, left = 62, right = 6, top = 12, bottom = 30;
  const totals = list.map(b => b.total), lines = steps(Math.min(0, ...totals), Math.max(0, ...totals)), low = lines[0], high = lines.at(-1) || 1;
  const y = n => top + (high - n) / (high - low || 1) * (H - top - bottom), slot = (width - left - right) / list.length, thick = Math.max(2, Math.min(34, slot - Math.max(2, slot * .28)));
  const every = Math.max(1, Math.ceil(list.length / Math.max(2, Math.floor((width - left) / 74)))), current = at !== null ? list[at] : null;
  const move = event => { const box = ref.current.getBoundingClientRect(); setAt(Math.max(0, Math.min(list.length - 1, Math.floor((event.clientX - box.left - left) / slot)))); };
  return <div className="mm-chart" ref={ref} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)}>
    {width > 0 && <svg width={width} height={H} role="img" aria-label="Money made or lost over time. The same numbers are in the list below.">
      {lines.map(n => <g key={n}><line className={n === 0 ? 'is-zero' : ''} x1={left} x2={width - right} y1={y(n)} y2={y(n)} /><text x={left - 10} y={y(n) + 4} textAnchor="end">{compact(n)}</text></g>)}
      {list.map((b, i) => {
        const x = left + i * slot + (slot - thick) / 2, tall = Math.max(b.total ? 2 : 0, Math.abs(y(b.total) - y(0)));
        return <g key={b.from} className={at !== null && at !== i ? 'is-dim' : ''}>
          {b.total !== 0 && <rect className={tone(b.total)} x={x} width={thick} y={b.total > 0 ? y(0) - tall : y(0)} height={tall} rx={Math.min(4, thick / 3, tall / 2)} />}
          {i % every === 0 && <text x={left + (i + .5) * slot} y={H - 8} textAnchor="middle">{shortDay(b.from)}</text>}
        </g>;
      })}
    </svg>}
    {current && <div className="mm-tip" style={{ left: Math.max(76, Math.min(width - 76, left + (at + .5) * slot)) }}><b className={tone(current.total)}>{current.bets ? signed(current.total) : 'No bets'}</b><span>{current.from === current.to ? shortDay(current.from) : `${shortDay(current.from)} to ${shortDay(current.to)}`}</span></div>}
  </div>;
}

export function MoneyDialog({ row, money, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (row && !dialog.open) dialog.showModal();
    if (!row && dialog.open) dialog.close();
  }, [row]);
  const { range } = money, result = row && range && moneyIn(row.money, range);
  const start = result?.days[0]?.[0] > range?.from ? result.days[0][0] : range?.from;
  return <dialog ref={ref} className="monitor-dialog mm-cine mm-dialog" onClose={onClose} aria-labelledby="mm-member">
    {row && range && <div className="monitor-dialog-body">
      <header><div><h2 id="mm-member">{nameOf(row)}</h2><p>{rangeText(range)}</p></div><button type="button" className="monitor-icon-button" onClick={onClose} aria-label="Close">×</button></header>
      <RangePicker money={money} />
      {!result ? <p>No settled bets on these days.</p> : <>
        <div className="mm-answer"><span>{result.total < 0 ? 'Lost about' : result.total > 0 ? 'Made about' : 'Broke even'}</span><strong className={tone(result.total)}>{signed(Math.abs(result.total)).replace('+', '')}</strong></div>
        {result.days.length > 0 && <>
          <DayBars key={`${start}-${range.to}`} list={bars(result.days, start, range.to)} />
          <dl className="mm-facts">
            <div><dt>Best day</dt><dd className={tone(result.best[1])}>{signed(result.best[1])}</dd><small>{shortDay(result.best[0])}</small></div>
            <div><dt>Worst day</dt><dd className={tone(result.worst[1])}>{signed(result.worst[1])}</dd><small>{shortDay(result.worst[0])}</small></div>
            <div><dt>Days up</dt><dd>{result.up}</dd></div><div><dt>Days down</dt><dd>{result.down}</dd></div>
          </dl>
          <details className="mm-list"><summary>Every day as a list</summary><table><thead><tr><th scope="col">Day</th><th scope="col">Made or lost</th></tr></thead>
            <tbody>{[...result.days].reverse().map(([day, n]) => <tr key={day}><td>{fullDay(day)}</td><td className={tone(n)}>{signed(n)}</td></tr>)}</tbody></table></details>
        </>}
        {result.estimated && <p>Days before {fullDay(row.money.since)} are estimates from the sessions the bot still had saved. Older sessions are not included.</p>}
      </>}
    </div>}
  </dialog>;
}

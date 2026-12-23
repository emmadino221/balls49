import React, { useMemo, useState } from 'react';
import { Plot, useWidth } from './PredictionGraphs.jsx';
import { numberStats } from '../prediction-graphs.js';
import './prediction-graphs.css';

const pct = v => v === null || v === undefined ? '--' : `${(v * 100).toFixed(1).replace(/\.0$/, '')}%`;
const two = n => String(n).padStart(2, '0');

// The day as a clock: 24 hours round the dial, each reaching out as far as its win rate.
export function HourDial({ bins, luck, selected, currentHour, onSelect }) {
  const C = 200, IN = 62, OUT = 164, top = Math.max(.01, luck || 0, ...bins.map(b => b.rate || 0)), far = v => IN + (OUT - IN) * v / top;
  const spot = (hour, r) => { const a = (hour / 24) * 2 * Math.PI - Math.PI / 2; return [C + r * Math.cos(a), C + r * Math.sin(a)].map(n => n.toFixed(2)); };
  const slice = (h, r) => `M${spot(h + .06, IN)}L${spot(h + .06, r)}A${r},${r} 0 0 1 ${spot(h + .94, r)}L${spot(h + .94, IN)}A${IN},${IN} 0 0 0 ${spot(h + .06, IN)}Z`;
  const b = bins[selected];
  return <svg className="pg-dial" viewBox="0 0 400 400" role="group" aria-label="Win rate at each hour of the day">
    {bins.map(r => <g key={r.hour} role="button" tabIndex={0} aria-pressed={r.hour === selected} className={r.hour === currentHour ? 'is-now' : ''}
      aria-label={`${two(r.hour)}:00, win rate ${pct(r.rate)} from ${r.n} results${r.hour === currentHour ? ', the current hour' : ''}`}
      onClick={() => onSelect(r.hour)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(r.hour); } }}>
      <path className="is-back" d={slice(r.hour, OUT)} />{r.rate > 0 && <path className="is-rate" d={slice(r.hour, far(r.rate))} />}
      {r.hour === currentHour && <circle cx={spot(r.hour + .5, 182)[0]} cy={spot(r.hour + .5, 182)[1]} r="13" />}
      <text x={spot(r.hour + .5, 182)[0]} y={Number(spot(r.hour + .5, 182)[1]) + 5} textAnchor="middle">{two(r.hour)}</text></g>)}
    {luck !== null && luck !== undefined && <circle className="is-luck" cx={C} cy={C} r={far(luck)} />}
    <text className="is-big" x={C} y={C + 4} textAnchor="middle">{b.rate === null ? '--' : `${Math.round(b.rate * 100)}%`}</text>
    <text x={C} y={C + 25} textAnchor="middle">{two(selected)}:00 to {two((selected + 1) % 24)}:00</text>
  </svg>;
}

// A grid of squares you can point at, tap, or walk with the arrow keys. The line above it reads the square out.
function Squares({ rows, columns, left, height, label, hint, draw, read, head }) {
  const [ref, width] = useWidth(), [at, setAt] = useState(null);
  const step = (width - left) / columns, H = rows.length * height + (head ? 22 : 0), top = head ? 22 : 0;
  const cell = at && rows[at.y]?.cells[at.x];
  const find = e => {
    const box = e.currentTarget.getBoundingClientRect(), x = Math.floor((e.clientX - box.left - left) / step), y = Math.floor((e.clientY - box.top - top) / height);
    setAt(x >= 0 && x < columns && y >= 0 && y < rows.length ? { x, y } : null);
  };
  const key = e => {
    const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!by) return;
    e.preventDefault();
    setAt(p => p ? { x: Math.max(0, Math.min(columns - 1, p.x + by[0])), y: Math.max(0, Math.min(rows.length - 1, p.y + by[1])) } : { x: 0, y: 0 });
  };
  return <><p className="pg-read" role="status">{cell ? read(cell, rows[at.y]) : hint}</p>
    <div className="pg-plot pg-squares" ref={ref} style={{ minHeight: H }}>{width > 0 && <svg width={width} height={H} role="img" aria-label={label} tabIndex={0}
      onPointerMove={find} onPointerDown={find} onPointerLeave={e => { if (e.pointerType === 'mouse') setAt(null); }} onKeyDown={key}>
      {head && head(step, left)}
      {rows.map((row, y) => <g key={row.key}>{row.label && <text className={row.strong ? 'is-value' : ''} x="0" y={top + y * height + height / 2 + 4}>{row.label}</text>}
        {row.cells.map((c, x) => c && <g key={x}>{draw(c, left + x * step, top + y * height, step, height)}</g>)}</g>)}
      {cell && <rect className="pg-pick" x={left + at.x * step} y={top + at.y * height} width={step} height={height} rx="4" />}
    </svg>}</div></>;
}

const dayName = d => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${d}T00:00:00Z`));
// Every hour of every kept day against luck.
export function DayHourMap({ days }) {
  if (!days.length) return <p className="pg-empty">No finished results in this filter yet.</p>;
  return <><p className="pg-key"><span><i className="is-red" />Worse than luck</span><span><i className="is-plain" />About the same</span><span><i className="is-blue" />Better than luck</span></p>
    <Squares rows={days.map(d => ({ key: d.day, label: dayName(d.day), cells: d.hours }))} columns={24} left={54} height={24} label="Win rate against luck for each hour of each day"
      hint="Point at a square, or tap it, to read that hour."
      head={(step, left) => [0, 6, 12, 18, 23].map(h => <text key={h} x={left + (h + .5) * step} y="13" textAnchor="middle">{two(h)}</text>)}
      read={(c, row) => <><strong>{row.label}, {two(c.hour)}:00</strong> {c.n ? `won ${c.wins} of ${c.n} (${pct(c.rate)})${c.luck === null ? '' : `, luck ${pct(c.luck)}`}` : 'no results'}</>}
      draw={(c, x, y, w, h) => <><rect className="is-plain" x={x + 1} y={y + 1} width={w - 2} height={h - 2} rx="3" opacity={c.n ? 1 : .35} />
        {c.level !== null && <rect className={c.level < 0 ? 'fill-red' : 'fill-blue'} x={x + 1} y={y + 1} width={w - 2} height={h - 2} rx="3" opacity={Math.abs(c.level)} />}</>} /></>;
}

const RESULT = { WIN: 'won', LOSS: 'lost', SKIP: 'no pick' };
// Wins are big squares and losses small ones, so they differ without colour too.
export function ResultsWall({ predictions, markets }) {
  const [ref, width] = useWidth(), one = markets.length === 1, left = one ? 0 : width < 600 ? 70 : 150, size = width < 600 ? 14 : 18;
  const columns = Math.max(10, Math.floor((width - left) / size)), outcome = (p, m) => ({ drawId: p.drawId, result: ['WIN', 'LOSS'].includes(p.result?.[m.resultKey]) ? p.result[m.resultKey] : 'SKIP' });
  const done = predictions.filter(p => p.status !== 'PENDING'), fit = Math.min(columns, Math.max(10, done.length));
  const rows = one
    ? Array.from({ length: Math.ceil(Math.min(done.length, columns * 10) / columns) }, (_, y) => ({ key: y, name: markets[0].label, cells: done.slice(y * columns, (y + 1) * columns).map(p => outcome(p, markets[0])) }))
    : markets.map(m => ({ key: m.id, name: m.label, label: width < 600 ? m.short : m.label, strong: true, cells: done.slice(0, fit).map(p => outcome(p, m)) }));
  return <div ref={ref}><p className="pg-key"><span><i className="is-green" />Won</span><span><i className="is-red is-small" />Lost</span><span><i className="is-none is-dot" />No pick</span></p>
    {width > 0 && <Squares rows={rows} columns={one ? columns : fit} left={left} height={one ? size + 2 : 28} label="Won and lost picks, newest first" hint="The newest draw is first. Point at a square, or tap it, to read it."
      read={(c, row) => <><strong>Draw #{c.drawId}</strong> {row.name} {RESULT[c.result]}</>}
      draw={(c, x, y, w, h) => { const s = c.result === 'WIN' ? Math.min(w, h) - 2 : c.result === 'LOSS' ? Math.min(w, h) * .55 : 4; return <rect className={c.result === 'WIN' ? 'fill-green' : c.result === 'LOSS' ? 'fill-red' : 'is-skip'} x={x + (w - s) / 2} y={y + (h - s) / 2} width={s} height={s} rx={c.result === 'SKIP' ? 2 : 3} />; }} />}</div>;
}

// How often each ball came out, with the luck line.
export function BallCounts({ rows }) {
  const stats = useMemo(() => numberStats(rows, 'betzero'), [rows]), H = 230, usual = rows.length * 6 / 49;
  const max = Math.max(usual, ...stats.map(s => s.drawn), 1), y = v => 14 + (1 - v / max) * (H - 42), at = (i, w) => 30 + (i + .5) * (w - 30) / 49;
  return <Plot height={H} count={rows.length ? 49 : 0} at={at} label="How many times each ball came out"
    tip={i => <><strong>Ball {i + 1}</strong><span>Came out {stats[i].drawn} times</span><span>Luck: about {Math.round(usual)}</span></>}>
    {(w, h) => { const size = Math.max(3, (w - 30) / 49 - 3); return <>
      {[0, Math.round(max / 2), max].map(v => <g key={v}><line className="pg-grid" x1="30" x2={w} y1={y(v)} y2={y(v)} /><text x="24" y={y(v) + 4} textAnchor="end">{v % 1 ? v.toFixed(1) : v}</text></g>)}
      {stats.map((s, i) => <rect key={i} className={`fill-${s.color}`} opacity={h === null || h === i ? 1 : .45} x={at(i, w) - size / 2} y={y(s.drawn)} width={size} height={H - 28 - y(s.drawn)} rx="2" />)}
      <line className="pg-luck" x1="30" x2={w} y1={y(usual)} y2={y(usual)} />
      {[1, 10, 20, 30, 40, 49].map(n => <text key={n} x={n === 49 ? w : at(n - 1, w)} y={H - 8} textAnchor={n === 49 ? 'end' : 'middle'}>{n}</text>)}</>; }}
  </Plot>;
}

// Every run in order: losses rise, wins fall. Runs that reached the chosen length stand out.
export function RunSkyline({ runs, level, type }) {
  const H = 270, [ref, width] = useWidth(), shown = runs.slice(-Math.max(20, Math.floor(width / 9)));
  const up = Math.max(1, ...shown.filter(r => r.type === 'LOSS').map(r => r.length)), down = Math.max(1, ...shown.filter(r => r.type === 'WIN').map(r => r.length));
  const unit = (H - 44) / (up + down), mid = 20 + up * unit, at = (i, w) => (i + .5) * w / Math.max(1, shown.length);
  return <div ref={ref}><p className="pg-key"><span><i className="is-red" />Losses in a row</span><span><i className="is-green" />Wins in a row</span><span><i className="is-yellow" />Reached {level} {type === 'WIN' ? level === 1 ? 'win' : 'wins' : level === 1 ? 'loss' : 'losses'}</span></p>
    <Plot height={H} count={shown.length} at={at} label="Winning and losing runs in order"
      tip={i => <><strong>{shown[i].length} {shown[i].type === 'WIN' ? shown[i].length === 1 ? 'win' : 'wins' : shown[i].length === 1 ? 'loss' : 'losses'} in a row</strong><span>{shown[i].from === shown[i].to ? `Draw #${shown[i].from}` : `Draws #${shown[i].from} to #${shown[i].to}`}</span></>}>
      {(w, h) => { const size = Math.max(3, Math.min(26, w / shown.length - 2)); return <>
        {shown.map((r, i) => { const tall = r.length * unit, lost = r.type === 'LOSS'; return <rect key={r.from} className={r.type === type && r.length >= level ? 'fill-yellow pg-edge' : lost ? 'fill-red' : 'fill-green'}
          opacity={h === null || h === i ? 1 : .5} x={at(i, w) - size / 2} width={size} y={lost ? mid - tall : mid + 1} height={tall - 1} rx="2" />; })}
        <line className="pg-cross" x1="0" x2={w} y1={mid} y2={mid} />
        <text x="0" y="12">Longest here: {up} {up === 1 ? 'loss' : 'losses'}</text><text x="0" y={H - 6}>Older. Longest here: {down} {down === 1 ? 'win' : 'wins'}</text><text x={w} y={H - 6} textAnchor="end">Newer</text></>; }}
    </Plot></div>;
}

// Draws between two streaks, oldest first, with the average.
export function GapBars({ gaps, average }) {
  const H = 230, max = Math.max(1, average || 0, ...gaps), y = v => 14 + (1 - v / max) * (H - 42), at = (i, w) => 36 + (i + .5) * (w - 36) / gaps.length;
  return <Plot height={H} count={gaps.length} at={at} label={`Recent gaps: ${gaps.join(', ')} draws`} tip={i => <><strong>{gaps[i]} draws</strong><span>before it happened again</span></>}>
    {(w, h) => { const size = Math.max(3, Math.min(36, (w - 36) / gaps.length - 4)); return <>
      {[...new Set([0, Math.round(max / 2), Math.round(max)])].map(v => <g key={v}><line className="pg-grid" x1="36" x2={w} y1={y(v)} y2={y(v)} /><text x="28" y={y(v) + 4} textAnchor="end">{v}</text></g>)}
      {gaps.map((g, i) => <rect key={i} className={`pg-bar${h === i ? ' is-on' : ''}`} x={at(i, w) - size / 2} y={y(g)} width={size} height={Math.max(1, H - 28 - y(g))} rx="3" />)}
      {average ? <line className="pg-mark" x1="36" x2={w} y1={y(average)} y2={y(average)} /> : null}
      <text x="36" y={H - 8}>Older</text><text x={w} y={H - 8} textAnchor="end">Newer</text></>; }}
  </Plot>;
}

// Bars that grow right when a side did better than the middle line and left when it did worse.
// The soft band is how far chance alone usually moves a result with that many picks.
export function AgainstLine({ rows, middle }) {
  const scale = Math.max(.05, ...rows.flatMap(r => r.bars.map(b => Math.max(Math.abs(b.gap), Math.min(b.chance, .15))))) * 1.08;
  const wide = v => `${Math.min(50, Math.abs(v) / scale * 50)}%`, points = v => `${v > 0 ? '+' : v < 0 ? '-' : ''}${(Math.abs(v) * 100).toFixed(1)}`;
  return <div className="pg-against"><p className="pg-against-head" aria-hidden="true"><span>Worse</span><b>{middle}</b><span>Better</span></p>
    <ul>{rows.map(r => <li key={r.name}><strong>{r.name}</strong><div>{r.bars.map(b => { const beyond = Math.abs(b.gap) > b.chance; return <p key={b.kind || r.name} className={`is-${b.kind || 'play'}`}>
      {b.kind && <span className="pg-against-kind">{b.kind === 'play' ? 'PLAY' : 'WAIT'}</span>}
      <span className="pg-against-track" aria-hidden="true"><i className="is-chance" style={{ left: `calc(50% - ${wide(b.chance)})`, right: `calc(50% - ${wide(b.chance)})` }} />
        <i className="is-bar" style={b.gap < 0 ? { right: '50%', width: wide(b.gap) } : { left: '50%', width: wide(b.gap) }} /></span>
      <span className="pg-against-value"><b>{points(b.gap)}</b> points<span className="sr-only">{beyond ? ', more than chance usually gives' : ', inside what chance usually gives'}</span></span></p>; })}</div></li>)}</ul></div>;
}

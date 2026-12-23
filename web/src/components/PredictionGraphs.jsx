import React, { useEffect, useMemo, useRef, useState } from 'react';
import { NUMBER_GAMES, colorCounts, hitSpread, losingRuns, numberStats, pickRecord, rollingRate } from '../prediction-graphs.js';
import './prediction-graphs.css';

const pct = v => v === null || v === undefined ? '--' : `${(v * 100).toFixed(1).replace(/\.0$/, '')}%`;
const RESULT = { WIN: 'Won', LOSS: 'Lost', SKIP: 'No pick' };
const COLOR_NAME = { red: 'Red', blue: 'Blue', green: 'Green', black: 'No winning colour', HIGH: 'High', LOW: 'Low' };

// Charts are drawn at their real width, so their text stays readable on a phone.
export function useWidth() {
  const ref = useRef(null), [width, setWidth] = useState(0);
  useEffect(() => {
    const seen = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    seen.observe(ref.current);
    return () => seen.disconnect();
  }, []);
  return [ref, width];
}

// The plot area with its reading line: move or tap to read a value, or use the arrow keys.
export function Plot({ height, count, at, tip, label, children }) {
  const [ref, width] = useWidth(), [hover, setHover] = useState(null);
  const index = hover === null || !count ? null : Math.min(hover, count - 1);
  const find = e => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let best = 0;
    for (let i = 1; i < count; i++) if (Math.abs(at(i, width) - x) < Math.abs(at(best, width) - x)) best = i;
    setHover(best);
  };
  const key = e => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!by || !count) return;
    e.preventDefault();
    setHover(h => Math.max(0, Math.min(count - 1, h === null ? count - 1 : h + by)));
  };
  const x = index === null ? 0 : at(index, width);
  return <div className="pg-plot" ref={ref} style={{ minHeight: height }}>
    {width > 0 && count > 0 && <svg width={width} height={height} role="img" aria-label={label} tabIndex={0}
      onPointerMove={find} onPointerDown={find} onPointerLeave={() => setHover(null)} onKeyDown={key} onBlur={() => setHover(null)}>{children(width, index)}</svg>}
    {index !== null && <div className="pg-tip" role="status" style={x > width / 2 ? { right: Math.max(0, width - x + 10) } : { left: x + 10 }}>{tip(index)}</div>}
  </div>;
}

const LEFT = 40, RIGHT = 12, TOP = 14, BOTTOM = 26;

// Win rate as a line, with the luck line dashed.
export function RateLine({ points, luck, label, ends }) {
  const H = 230;
  if (points.length < 2) return <p className="pg-empty">This graph starts once there are enough results.</p>;
  const luckAt = i => points[i].luck ?? luck;
  const all = points.flatMap((p, i) => [p.value, luckAt(i)]).filter(Number.isFinite);
  const top = Math.min(1, Math.ceil((Math.max(...all) + .02) * 10) / 10), low = Math.max(0, Math.floor((Math.min(...all) - .02) * 10) / 10);
  const at = (i, w) => LEFT + i * (w - LEFT - RIGHT) / (points.length - 1), y = v => TOP + (top - v) / (top - low) * (H - TOP - BOTTOM);
  const line = (w, get) => points.map((_, i) => [i, get(i)]).filter(([, v]) => Number.isFinite(v)).map(([i, v], k) => `${k ? 'L' : 'M'}${at(i, w).toFixed(1)},${y(v).toFixed(1)}`).join('');
  return <><p className="pg-key"><span><i className="is-line" />Our picks</span><span><i className="is-dash" />Luck alone</span></p>
    <Plot height={H} count={points.length} at={at} label={label} tip={i => <><strong>{points[i].label}</strong><span>Our picks {pct(points[i].value)}</span><span>Luck {pct(luckAt(i))}</span></>}>
      {(w, h) => <>
        {[low, (low + top) / 2, top].map(v => <g key={v}><line className="pg-grid" x1={LEFT} x2={w - RIGHT} y1={y(v)} y2={y(v)} /><text x={LEFT - 8} y={y(v) + 4} textAnchor="end">{Math.round(v * 100)}%</text></g>)}
        <path className="pg-area" d={`${line(w, i => points[i].value)}L${w - RIGHT},${H - BOTTOM}L${LEFT},${H - BOTTOM}Z`} />
        <path className="pg-luck" d={line(w, luckAt)} /><path className="pg-line" d={line(w, i => points[i].value)} />
        <text x={LEFT} y={H - 6}>{ends[0]}</text><text x={w - RIGHT} y={H - 6} textAnchor="end">{ends[1]}</text>
        {h !== null && <><line className="pg-cross" x1={at(h, w)} x2={at(h, w)} y1={TOP} y2={H - BOTTOM} /><circle className="pg-dot" cx={at(h, w)} cy={y(points[h].value)} r="5" /></>}
      </>}
    </Plot></>;
}

// Bars with their count on top. A bar may carry a luck mark, and the first can be the winning one.
export function Bars({ bars, label, axis, tip, winFirst }) {
  const H = 230, bottom = 42;
  if (!bars.some(b => b.count)) return <p className="pg-empty">Nothing to show yet.</p>;
  const max = Math.max(...bars.map(b => Math.max(b.count, b.luck || 0))), y = v => TOP + 10 + (1 - v / max) * (H - TOP - 10 - bottom);
  const at = (i, w) => (i + .5) * w / bars.length;
  return <Plot height={H} count={bars.length} at={at} label={label} tip={i => tip(bars[i])}>
    {(w, h) => { const size = Math.min(56, w / bars.length - 6); return <>
      <line className="pg-grid" x1="0" x2={w} y1={H - bottom} y2={H - bottom} />
      {bars.map((b, i) => { const x = at(i, w), t = y(b.count), r = Math.min(4, H - bottom - t); return <g key={b.label}>
        {b.count > 0 && <path className={`pg-bar${winFirst ? i ? ' is-loss' : ' is-win' : ''}${h === i ? ' is-on' : ''}`} d={`M${x - size / 2},${H - bottom}V${t + r}q0,${-r} ${r},${-r}H${x + size / 2 - r}q${r},0 ${r},${r}V${H - bottom}Z`} />}
        {b.luck !== undefined && <line className="pg-mark" x1={x - size / 2 - 3} x2={x + size / 2 + 3} y1={y(b.luck)} y2={y(b.luck)} />}
        <text className="is-value" x={x} y={Math.min(t, b.luck === undefined ? t : y(b.luck)) - 6} textAnchor="middle">{b.count}</text>
        <text x={x} y={H - bottom + 16} textAnchor="middle">{b.label}</text></g>; })}
      <text x={w / 2} y={H - 4} textAnchor="middle">{axis}</text></>; }}
  </Plot>;
}

const VIEWS = { drawn: 'Came out', picked: 'We picked', right: 'Picks that were right' };
// All 49 balls: the bigger the ball, the higher its count.
function NumberBoard({ rows, market }) {
  const [view, setView] = useState('drawn'), [chosen, setChosen] = useState(null);
  const stats = useMemo(() => numberStats(rows, market), [rows, market]);
  const values = stats.map(s => s[view]), max = Math.max(1, ...values), min = view === 'drawn' ? Math.min(...values) : 0;
  const s = stats[(chosen ?? values.indexOf(Math.max(...values)) + 1) - 1], usual = rows.length * 6 / 49;
  const size = v => v ? 50 + 50 * (max === min ? 1 : (v - min) / (max - min)) : 0;
  return <section className="cp-panel pg-main">
    <div className="cp-head"><div><h2>The 49-ball board</h2><p className="cp-lead">The bigger the ball, the higher its count. Tap a ball to read it.</p></div>
      <div className="cp-switch" role="group" aria-label="What the board counts">{Object.entries(VIEWS).map(([id, name]) => <button type="button" key={id} aria-pressed={view === id} onClick={() => setView(id)}>{name}</button>)}</div></div>
    <div className="pg-board-row">
      <div className="pg-board" role="group" aria-label={`Numbers 1 to 49: ${VIEWS[view]}`}>{stats.map(n => <button type="button" key={n.number} aria-pressed={n.number === s.number} aria-label={`${n.number}: ${n[view]} times`}
        onClick={() => setChosen(n.number)} onPointerEnter={e => { if (e.pointerType === 'mouse') setChosen(n.number); }}>
        <i className={`is-${n.color}`} style={{ width: `${size(n[view])}%` }} /><span className={n[view] ? `on-${n.color}` : ''}>{n.number}</span></button>)}</div>
      <div className="pg-number" aria-live="polite"><div className={`pg-big is-${s.color}`}>{s.number}</div>
        <dl><div><dt>Came out</dt><dd>{s.drawn} times{rows.length > 0 && ` (${pct(s.drawn / rows.length)})`}</dd></div><div><dt>Luck would give</dt><dd>about {Math.round(usual)}</dd></div>
          <div><dt>Longest wait</dt><dd>{s.longestWait} draws</dd></div><div><dt>We picked it</dt><dd>{s.picked} times</dd></div>
          <div><dt>{market === 'bet49' ? 'It came out as picked' : 'It stayed out as picked'}</dt><dd>{s.picked ? `${s.right} of ${s.picked} (${pct(s.right / s.picked)})` : 'Never picked'}</dd></div></dl></div>
    </div>
  </section>;
}

// The latest draws as stacks of six balls, with the result of our pick under each.
function ColorStacks({ rows }) {
  const H = 250, all = rows.slice(-90), fit = w => all.slice(-Math.max(10, Math.floor(w / 15)));
  const [ref, width] = useWidth(), shown = fit(width);
  return <section className="cp-panel pg-main" ref={ref}>
    <h2>Every draw, ball by ball</h2><p className="cp-lead">Each stack is one draw of six balls, oldest on the left. The mark below shows how our colour pick did.</p>
    <p className="pg-key">{['red', 'blue', 'green', 'yellow'].map(c => <span key={c}><i className={`is-${c}`} />{c === 'yellow' ? 'Yellow (49)' : COLOR_NAME[c]}</span>)}<span><b className="is-win">W</b>won</span><span><b className="is-loss">L</b>lost</span></p>
    <Plot height={H} count={shown.length} at={(i, w) => (i + .5) * w / shown.length} label="Ball colours in the latest draws"
      tip={i => { const c = colorCounts(shown[i].balls); return <><strong>Draw #{shown[i].drawId}</strong><span>{c.red} red, {c.blue} blue, {c.green} green{c.yellow ? ', 1 yellow' : ''}</span><span>{RESULT[shown[i].outcome]}</span></>; }}>
      {(w, h) => { const step = w / shown.length, d = Math.min(30, step - 2, 34), gap = (H - 30) / 6; return shown.map((r, i) => {
        const balls = Object.entries(colorCounts(r.balls)).flatMap(([c, n]) => Array(n).fill(c)), x = (i + .5) * step;
        return <g key={r.drawId} opacity={h === null || h === i ? 1 : .45}>{balls.map((c, k) => <rect key={k} className={`fill-${c}`} x={x - d / 2} width={d} y={H - 30 - (k + 1) * gap + 2} height={gap - 2} rx={Math.min(d / 2, 6)} />)}
          <text className={`is-${r.outcome.toLowerCase()}`} x={x} y={H - 10} textAnchor="middle">{{ WIN: 'W', LOSS: 'L' }[r.outcome] || '-'}</text></g>; }); }}
    </Plot>
  </section>;
}

// High / Low: the total of each draw around the middle line.
export function TotalsPlot({ rows }) {
  const H = 320, shown = rows.slice(-150), top = 270, low = 30, y = v => 14 + (top - Math.max(low, Math.min(top, v))) / (top - low) * (H - 28);
  const at = (i, w) => LEFT + (i + .5) * (w - LEFT - 6) / shown.length;
  return <section className="cp-panel pg-main">
    <h2>Every draw's total</h2><p className="cp-lead">Each dot is the six balls of one draw added up, oldest on the left. 152 and over is High, 148 and under is Low, and the band between is neither.</p>
    <p className="pg-key"><span><i className="is-dot is-win" />High / Low pick won</span><span><i className="is-dot is-loss" />Lost</span><span><i className="is-dot is-none" />No pick</span></p>
    <Plot height={H} count={shown.length} at={at} label="Total of each of the latest draws" tip={i => <><strong>Draw #{shown[i].drawId}</strong><span>Total {shown[i].total}</span><span>{RESULT[shown[i].outcome]}</span></>}>
      {(w, h) => <><rect className="pg-band" x={LEFT} width={w - LEFT} y={y(152)} height={y(148) - y(152)} />
        {[50, 100, 150, 200, 250].map(v => <g key={v}>{v !== 150 && <line className="pg-grid" x1={LEFT} x2={w} y1={y(v)} y2={y(v)} />}<text x={LEFT - 8} y={y(v) + 4} textAnchor="end">{v}</text></g>)}
        <text className="is-value" x={LEFT + 6} y={24}>High</text><text className="is-value" x={LEFT + 6} y={H - 16}>Low</text>
        {shown.map((r, i) => { const cx = at(i, w), cy = y(r.total), s = h === i ? 7 : 4.5; return r.outcome === 'LOSS'
          ? <circle key={r.drawId} className="pg-lost" cx={cx} cy={cy} r={s - 1} /> : <circle key={r.drawId} className={r.outcome === 'WIN' ? 'pg-won' : 'pg-none'} cx={cx} cy={cy} r={r.outcome === 'WIN' ? s : 3} />; })}</>}
    </Plot>
  </section>;
}

// Colours and High / Low: how often each pick won, against how often it would have won in all draws.
function PickRows({ rows, market }) {
  if (!rows.length) return <p className="pg-empty">No finished draws yet.</p>;
  return <ul className="pg-rows">{pickRecord(rows, market).map(g => <li key={g.key}>
    <strong>{market === 'totalColor' ? `All but ${COLOR_NAME[g.key].toLowerCase()}` : COLOR_NAME[g.key]}</strong><span>{g.picked ? pct(g.won / g.picked) : 'Not picked'}</span>
    <span className="pg-track"><i style={{ width: `${g.picked ? g.won / g.picked * 100 : 0}%` }} /><b style={{ left: `${g.hits / g.draws * 100}%` }} /></span>
    <small>{g.picked ? `Won ${g.won} of ${g.picked} picks. ` : ''}In all draws: {pct(g.hits / g.draws)}</small></li>)}</ul>;
}

const ORDERS = [['picked', 'Most picked'], ['all', 'Highest'], ['number', 'By number']];
// Every number's percentage: in all draws, and in the draws where we picked it.
function NumberPercentages({ rows, market }) {
  const [order, setOrder] = useState('picked'), [open, setOpen] = useState(false);
  const comesOut = market === 'bet49', luck = comesOut ? 6 / 49 : 43 / 49, verb = comesOut ? 'came out' : 'stayed out';
  const list = useMemo(() => numberStats(rows, market).map(s => ({ ...s, all: rows.length ? (comesOut ? s.drawn : rows.length - s.drawn) / rows.length : 0 })), [rows, market, comesOut]);
  if (!rows.length) return null;
  const low = Math.min(luck, ...list.map(s => s.all)), high = Math.max(luck, ...list.map(s => s.all)), at = v => `${high === low ? 50 : 3 + (v - low) / (high - low) * 94}%`;
  const sorted = [...list].sort((a, b) => order === 'number' ? 0 : b[order] - a[order] || a.number - b.number);
  return <section className="cp-panel">
    <div className="cp-head"><div><h2>Percentage for each number</h2><p className="cp-lead">How often each number {verb}. The real chance is {pct(luck)} for every number in every draw.</p></div>
      <div className="cp-switch" role="group" aria-label="Order of the numbers">{ORDERS.map(([id, name]) => <button type="button" key={id} aria-pressed={order === id} onClick={() => setOrder(id)}>{name}</button>)}</div></div>
    <table className="pg-table"><thead><tr><th scope="col">Number</th><th scope="col" className="is-graph">Upright line: the real chance</th><th scope="col">All draws</th><th scope="col">When we picked it</th></tr></thead>
      <tbody>{sorted.slice(0, open ? 49 : 10).map(s => <tr key={s.number}>
        <th scope="row"><span className={`pg-big is-${s.color}`}>{s.number}</span></th>
        <td className="is-graph"><span className="pg-dots" aria-hidden="true"><b style={{ left: at(luck) }} /><i className={`is-${s.color}`} style={{ left: at(s.all) }} /></span></td>
        <td><strong>{pct(s.all)}</strong></td><td>{s.picked ? <><strong>{pct(s.right / s.picked)}</strong><small>{s.right} of {s.picked}</small></> : <small>Never picked</small>}</td></tr>)}</tbody></table>
    <button type="button" className="btn btn-secondary pg-all" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'Show 10 numbers' : 'Show all 49 numbers'}</button>
  </section>;
}

export default function PredictionGraphs({ rows, market, name, luck, daily }) {
  const runs = useMemo(() => losingRuns(rows), [rows]), rolling = useMemo(() => rollingRate(rows), [rows]);
  const spread = useMemo(() => market === 'betzero' ? hitSpread(rows) : [], [rows, market]);
  const wins = rows.filter(r => r.outcome === 'WIN').length, losses = rows.filter(r => r.outcome === 'LOSS').length;
  const numbers = NUMBER_GAMES.includes(market);
  return <>
    <dl className="cp-stats cp-panel">
      <div><dt>{name} win rate</dt><dd>{wins + losses ? pct(wins / (wins + losses)) : '--'}</dd></div>
      <div><dt>Luck alone would win</dt><dd>{pct(luck)}</dd></div>
      <div><dt>Won and lost</dt><dd><span className="cp-win">{wins}</span> <small>and</small> <span className="cp-loss">{losses}</span></dd></div>
      <div><dt>Longest losing run</dt><dd>{runs.longest}</dd></div>
    </dl>
    {numbers ? <><NumberBoard key={market} rows={rows} market={market} /><NumberPercentages rows={rows} market={market} /></> : market === 'hilo' ? <TotalsPlot rows={rows} /> : <ColorStacks rows={rows} />}
    <div className={!numbers || market === 'betzero' ? 'pg-pair' : 'pg-one'}>
      {(!numbers || market === 'betzero') && <section className="cp-panel">{market === 'betzero'
        ? <><h2>How many of our 4 came out</h2><p className="cp-lead">We win on 0. The yellow line is what luck alone gives.</p>
          <Bars bars={spread} winFirst axis="Picked numbers that came out" label="Draws by how many picked numbers came out" tip={b => <><strong>{b.label} came out</strong><span>{b.count} draws</span><span>Luck: about {Math.round(b.luck)}</span></>} /></>
        : <><h2>Percentage for each pick</h2><p className="cp-lead">The bar is how often it won when we picked it. The upright line is how often it would have won in all draws.</p><PickRows rows={rows} market={market} /></>}</section>}
      <section className="cp-panel"><h2>How long losing runs last</h2><p className="cp-lead">How many times we lost that many in a row.</p>
        <Bars bars={runs.bars} axis="Losses in a row" label="Losing runs by length" tip={b => <><strong>{b.label} in a row</strong><span>Happened {b.count} {b.count === 1 ? 'time' : 'times'}</span></>} /></section>
    </div>
    <section className="cp-panel"><h2>Win rate through the day</h2><p className="cp-lead">The win rate of the last 50 results, measured after every draw.</p>
      <RateLine points={rolling} luck={luck} label={`${name} win rate over the last 50 results`} ends={['Older', 'Latest']} /></section>
    <section className="cp-panel"><h2>Win rate day by day</h2><p className="cp-lead">The last 30 days, one point a day.</p>
      <RateLine points={daily.map(d => ({ label: `${d.day} (${d.wins} of ${d.n})`, value: d.winRate, luck: d.luckRate }))} label={`${name} daily win rate`} ends={[daily[0]?.day, daily.at(-1)?.day]} /></section>
  </>;
}

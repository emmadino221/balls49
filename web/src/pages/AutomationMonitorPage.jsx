import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest } from '../auth.js';
import './automation-monitor.css';
import PageBand from '../components/PageBand.jsx';
import SignInPanel from '../components/SignInPanel.jsx';
import './member-pages.css';
import { MiniBars, MoneyDialog, MoneyStage, compact, rangeText, signed, steps, useMoneyRange, useWidth } from '../components/MemberMoney.jsx';
import { moneyIn } from '../money-range.js';

// Owner only: every member's automation session, refreshed every 10 seconds.
const REFRESH_MS = 10000;
const STATUS = {
  running: ['Running', 'Automation is on and the betting site tab is connected.'],
  paused: ['Paused by you', 'You paused this member. They cannot start automation until you resume it.'],
  'running-offline': ['On, not connected', 'Automation is switched on but the betting site tab has stopped checking in.'],
  connected: ['Connected, stopped', 'The betting site tab is open but automation is stopped.'],
  offline: ['Offline', 'Not connected right now.'],
  never: ['Never connected', 'Has extension access but has not used it since the worker started.'],
};
const FILTERS = [['all', 'All members'], ['active', 'Running or connected'], ['running', 'Running'], ['running-offline', 'On, not connected'], ['paused', 'Paused by you'], ['connected', 'Connected, stopped'], ['offline', 'Offline'], ['never', 'Never connected']];
const ACCESS = { owner: 'Owner', active: 'Access active', expired: 'Access expired', revoked: 'Access revoked', unknown: 'No access record' };

const naira = (value, sign = false) => value === null || value === undefined ? '–'
  : `${value < 0 ? '−' : sign && value > 0 ? '+' : ''}₦${Math.abs(value).toLocaleString('en-NG', { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 })}`;
const tone = value => value > 0 ? 'is-up' : value < 0 ? 'is-down' : '';
function ago(time, now) {
  if (!time) return null;
  const s = Math.max(0, Math.round((now - time) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(time).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

// Path through the points, lifting the pen where readings stop for more than 15 minutes.
const GAP_MS = 15 * 60000;
const linePath = (points, x, y) => points.map((p, i) => `${i && p[0] - points[i - 1][0] <= GAP_MS ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
const timeLabel = time => new Date(time).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

// Tiny balance line for a table row: the last 24 hours.
function Sparkline({ points }) {
  if (points.length < 2) return null;
  const W = 110, H = 30, values = points.map(p => p[1]);
  const lo = Math.min(...values), hi = Math.max(...values), t0 = points[0][0], t1 = points.at(-1)[0];
  const x = t => 2 + (t1 === t0 ? W / 2 : (t - t0) / (t1 - t0) * (W - 4));
  const y = v => hi === lo ? H / 2 : 3 + (hi - v) / (hi - lo) * (H - 6);
  const d = linePath(points, x, y);
  return <svg className="monitor-spark" viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><path d={d} /><circle cx={x(t1)} cy={y(values.at(-1))} r="2.6" /></svg>;
}

// The balance over the last 24 hours. Point at or press the line to read it.
function BalanceChart({ points }) {
  const [ref, width] = useWidth(), [hover, setHover] = useState(null), H = 260, left = 62, right = 12, top = 14, bottom = 30;
  const values = points.map(p => p[1]), low = Math.min(...values), high = Math.max(...values), room = high === low ? Math.max(1, high * .05) : 0;
  const lines = steps(low - room, high + room), lo = lines[0], hi = lines.at(-1), t0 = points[0][0], t1 = Math.max(points.at(-1)[0], t0 + 1);
  const x = t => left + (t - t0) / (t1 - t0) * (width - left - right), y = v => top + (hi - v) / (hi - lo) * (H - top - bottom);
  const parts = points.reduce((list, p, i) => { if (!i || p[0] - points[i - 1][0] > GAP_MS) list.push([]); list.at(-1).push(p); return list; }, []);
  const gap = [1, 2, 3, 6, 12].map(h => h * 3600000).find(ms => (t1 - t0) / ms <= Math.max(2, (width - left) / 84)) || 86400000, hours = [];
  for (let t = Math.ceil(t0 / gap) * gap; t <= t1; t += gap) hours.push(t);
  const move = event => {
    const at = t0 + (event.clientX - ref.current.getBoundingClientRect().left - left) / (width - left - right) * (t1 - t0);
    setHover(points.reduce((best, p, i) => Math.abs(p[0] - at) < Math.abs(points[best][0] - at) ? i : best, 0));
  };
  const point = hover !== null ? points[hover] : null, last = points.at(-1);
  return <div className="mm-chart mm-balance-chart" ref={ref} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)}>
    {width > 0 && <svg width={width} height={H} role="img" aria-label={`Balance from ${naira(points[0][1])} to ${naira(last[1])}, lowest ${naira(low)}, highest ${naira(high)}`}>
      <defs><linearGradient id="mm-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#ffd23f" stopOpacity=".34" /><stop offset="1" stopColor="#ffd23f" stopOpacity="0" /></linearGradient></defs>
      {lines.map(n => <g key={n}><line x1={left} x2={width - right} y1={y(n)} y2={y(n)} /><text x={left - 10} y={y(n) + 4} textAnchor="end">{compact(n)}</text></g>)}
      {hours.map(t => x(t) > left + 16 && x(t) < width - 24 && <text key={t} x={x(t)} y={H - 8} textAnchor="middle">{timeLabel(t)}</text>)}
      {parts.map(part => <path key={part[0][0]} className="mm-area" d={`${linePath(part, x, y)}L${x(part.at(-1)[0]).toFixed(1)},${H - bottom}L${x(part[0][0]).toFixed(1)},${H - bottom}Z`} />)}
      <path className="mm-line" d={linePath(points, x, y)} />
      {!point && <circle className="mm-dot" cx={x(last[0])} cy={y(last[1])} r="5" />}
      {point && <g><line className="is-zero" x1={x(point[0])} x2={x(point[0])} y1={top} y2={H - bottom} /><circle className="mm-dot" cx={x(point[0])} cy={y(point[1])} r="6" /></g>}
    </svg>}
    {point && <div className="mm-tip" style={{ left: Math.max(76, Math.min(width - 76, x(point[0]))) }}><b>{naira(point[1])}</b><span>{timeLabel(point[0])}</span></div>}
  </div>;
}

function useDialog(open) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return ref;
}

const FEW = 6;   // rows shown before "Show all"
const STARTED_BY = { start: 'started automation', wipe: 'wiped the session', first: 'from the first saved balance' };
const ENDED_BY = { start: 'Started again', wipe: 'Wiped' };
const dateTime = time => time ? new Date(time).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–';

function BalanceDialog({ row, onClose }) {
  const ref = useDialog(!!row), [all, setAll] = useState(false);
  useEffect(() => setAll(false), [row?.clientId]);
  const points = row?.balanceHistory || [], values = points.map(p => p[1]), session = row?.session || { past: [] }, past = session.past || [];
  return <dialog ref={ref} className="monitor-dialog mm-cine" onClose={onClose} aria-labelledby="monitor-balance-title">
    {row && <div className="monitor-dialog-body">
      <header><div><h2 id="monitor-balance-title">{row.name || row.member}</h2><p>{session.startedAt ? `This session: since ${dateTime(session.startedAt)} (${STARTED_BY[session.startedBy] || 'started'})` : 'This session'}</p></div><button type="button" className="monitor-icon-button" onClick={onClose} aria-label="Close">×</button></header>
      <div className="mm-hero"><div className="mm-answer"><span>Balance now</span><strong>{naira(row.balance)}</strong></div>
        <div className="mm-side"><span>Betting result this session</span><strong className={tone(row.sessionProfit)}>{naira(row.sessionProfit, true)}</strong></div></div>
      {points.length < 2 ? <p>The graph appears after a few more minutes. The bot saves one balance every 5 minutes while this member’s betting site tab is open.</p> : <>
        <BalanceChart points={points} />
        <dl className="mm-facts is-three"><div><dt>Started with</dt><dd>{naira(session.startBalance)}</dd></div><div><dt>Highest</dt><dd>{naira(Math.max(...values))}</dd></div><div><dt>Lowest</dt><dd>{naira(Math.min(...values))}</dd></div></dl>
        <p className="mm-hint">Up to the last 24 hours. A gap means the betting site tab was closed.</p>
      </>}
      <section className="mm-rows"><h3>Previous sessions</h3>
        {!past.length ? <p>None yet. This session moves here when the member starts again or wipes it.</p> : <>
          <ol>{(all ? past : past.slice(0, FEW)).map(p => <li key={`${p.startedAt}-${p.endedAt}`} className="mm-past">
            <div><b>{dateTime(p.startedAt)}</b><small>to {dateTime(p.endedAt)}</small></div>
            <div><b>{naira(p.startBalance)} to {naira(p.endBalance)}</b><small>{ENDED_BY[p.endedBy] || p.endedBy}</small></div>
            <strong className={tone(p.profit)}>{naira(p.profit, true)}</strong></li>)}</ol>
          {past.length > FEW && <button type="button" className="mm-more" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${past.length}`}</button>}
          <p className="mm-hint">The amount on the right is what the automation won or lost. The balance can also change when money is added or taken out.</p></>}
      </section>
    </div>}
  </dialog>;
}

// Bet slips: what each member's automation placed, as the worker recorded it.
const GAME_NAMES = { betzero: 'BetZero', bet49: 'Bet49', rainbow: 'Rainbow', hilo: 'High / Low', totalColor: 'Total Color 3-way', totalColor1: 'Winning Color', totalColor2: 'Total Color 2-way', betzeroSingle: 'BZ Single Rollover' };
const COLORS = { red: 'Red', blue: 'Blue', green: 'Green', black: 'No winning colour', yellow: 'Gold' };
const RESULT_LABEL = { WIN: 'Won', LOSS: 'Lost', PENDING: 'Waiting', SKIP: 'Skipped', UNKNOWN: 'Unknown' };
const ballShade = n => n === 49 ? 'yellow' : n % 3 === 1 ? 'red' : n % 3 === 2 ? 'blue' : 'green';
const isBall = v => /^\d{1,2}$/.test(String(v).trim()) && Number(v) >= 1 && Number(v) <= 49;
function slipResult(slip) {
  const results = slip.games.map(g => g.result);
  if (!results.length) return 'UNKNOWN';
  if (results.includes('PENDING')) return 'PENDING';
  if (results.every(r => r === 'WIN')) return 'WIN';
  if (results.every(r => r === 'LOSS')) return 'LOSS';
  return results.includes('WIN') ? 'PART' : 'UNKNOWN';
}
const SLIP_LABEL = { ...RESULT_LABEL, PART: 'Part won' };
function Picks({ values, limit = 10 }) {
  if (!values?.length) return <span className="monitor-muted">–</span>;
  const shown = values.slice(0, limit);
  return <span className="monitor-picks">{shown.map((v, i) => isBall(v) ? <i key={i} className={`monitor-ball is-${ballShade(Number(v))}`} title={`Ball ${v}`}>{Number(v)}</i>
    : COLORS[String(v).toLowerCase()] ? <span key={i} className={`monitor-chip is-${String(v).toLowerCase()}`}><i aria-hidden="true" />{COLORS[String(v).toLowerCase()]}</span>
    : <span key={i} className="monitor-tag">{String(v)}</span>)}{values.length > limit && <small>+{values.length - limit}</small>}</span>;
}
const slipStake = slip => slip.games.reduce((total, g) => total + (g.stake || 0), 0);

// The newest slip in the table: draw, result and picks, opening the member's slips.
function SlipCell({ row, now, onOpen }) {
  const slip = row.slips?.[0];
  if (!slip) return <span className="monitor-muted">No bets yet</span>;
  const result = slipResult(slip);
  return <button type="button" className="monitor-slip-button" onClick={onOpen} aria-label={`Show ${row.name || row.member}'s bet slips`}>
    <span className="monitor-slip-line"><b>#{slip.drawId}</b><span className={`monitor-result is-${result.toLowerCase()}`}>{SLIP_LABEL[result]}</span></span>
    <Picks values={slip.games.flatMap(g => g.selections)} limit={4} />
    <small className="monitor-sub">{naira(slipStake(slip))} · {ago(slip.at, now) || ''}</small>
  </button>;
}

const MARK = { WIN: 'W', LOSS: 'L', PART: 'P', PENDING: '', SKIP: '', UNKNOWN: '' };
function SlipDialog({ row, now, onClose }) {
  const ref = useDialog(!!row), [all, setAll] = useState(false);
  useEffect(() => setAll(false), [row?.clientId]);
  const slips = row?.slips || [], [latest, ...older] = slips, settled = slips.flatMap(s => s.games).filter(g => g.result === 'WIN' || g.result === 'LOSS');
  const won = settled.filter(g => g.result === 'WIN').length, finished = slips.filter(s => slipResult(s) !== 'PENDING');
  return <dialog ref={ref} className="monitor-dialog mm-cine" onClose={onClose} aria-labelledby="monitor-slip-title">
    {row && <div className="monitor-dialog-body">
      <header><div><h2 id="monitor-slip-title">{row.name || row.member}</h2><p>Bets placed by their automation</p></div><button type="button" className="monitor-icon-button" onClick={onClose} aria-label="Close">×</button></header>
      {!latest ? <p>No bets recorded yet. They appear here once the extension places one.</p> : <>
        <div className="mm-hero"><div className="mm-answer"><span>{slipResult(latest) === 'PENDING' ? 'Playing now' : 'Latest bet'}</span><strong>Draw {latest.drawId}</strong></div>
          <div className="mm-side"><span>Total stake</span><strong>{naira(slipStake(latest))}</strong></div></div>
        <ul className="mm-ticket">{latest.games.map((g, i) => <li key={i}>
          <div><span>{GAME_NAMES[g.game] || g.game}</span><Picks values={g.selections} /></div>
          <div><b>{naira(g.stake)}</b>{g.selections.length > 1 && g.unitStake ? <small>{naira(g.unitStake)} each</small> : null}<span className={`monitor-result is-${g.result.toLowerCase()}`}>{RESULT_LABEL[g.result]}</span></div>
        </li>)}</ul>
        {settled.length > 0 && <section className="mm-form"><h3><b className="is-up">{won} won</b> and <b className="is-down">{settled.length - won} lost</b></h3>
          <div role="img" aria-label={`Last ${finished.length} draws, oldest first: ${[...finished].reverse().map(s => SLIP_LABEL[slipResult(s)].toLowerCase()).join(', ')}`}>{[...finished].reverse().map(s => <i key={s.drawId} className={`is-${slipResult(s).toLowerCase()}`}>{MARK[slipResult(s)]}</i>)}</div>
          <p className="mm-hint">The last {finished.length} finished draws, one ball for each. The newest is at the end.</p></section>}
        {older.length > 0 && <section className="mm-rows"><h3>Earlier bets</h3>
          <ol>{(all ? older : older.slice(0, FEW)).map(slip => <li key={slip.drawId} className="mm-bet">
            <div><b>{slip.drawId}</b><small>{ago(slip.at, now)}</small></div>
            <div>{slip.games.map((g, i) => <p key={i}><span>{GAME_NAMES[g.game] || g.game}</span><Picks values={g.selections} limit={6} /></p>)}</div>
            <b>{naira(slipStake(slip))}</b><span className={`monitor-result is-${slipResult(slip).toLowerCase()}`}>{SLIP_LABEL[slipResult(slip)]}</span></li>)}</ol>
          {older.length > FEW && <button type="button" className="mm-more" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${older.length}`}</button>}</section>}
        <p className="mm-hint">Check the member’s own betting history for the exact slip.</p>
      </>}
    </div>}
  </dialog>;
}

function PauseDialog({ target, onClose, onDone }) {
  const ref = useDialog(!!target);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { if (target) { setNote(''); setError(''); } }, [target]);
  const pausing = target && !target.paused;
  async function confirm(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      await apiRequest('/admin/automation-pause', { method: 'POST', body: JSON.stringify({ clientId: target.clientId, paused: pausing, note }) });
      onDone(pausing ? `Paused ${target.name || target.member}. They cannot start automation until you resume it.` : `Resumed ${target.name || target.member}. They can start automation again.`);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <dialog ref={ref} className="monitor-dialog monitor-dialog-small mm-cine" onClose={onClose} aria-labelledby="monitor-pause-title">
    {target && <form className="monitor-dialog-body" onSubmit={confirm}>
      <header><h2 id="monitor-pause-title">{pausing ? 'Pause' : 'Resume'} {target.name || target.member}?</h2><button type="button" className="monitor-icon-button" onClick={onClose} aria-label="Close">×</button></header>
      {pausing ? <>
        <p>Their automation stops now. They cannot start it from the extension, the website or Telegram until you resume it. A bet that is already placed still settles.</p>
        <label>Note for the member <small>optional, shown with the pause message</small><input value={note} maxLength="200" onChange={event => setNote(event.target.value)} placeholder="For example: contact support about your stakes" /></label>
      </> : <p>This lifts your pause. Their automation stays stopped until they start it again themselves.</p>}
      {error && <p className="monitor-error" role="alert">{error}</p>}
      <footer><button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button><button type="submit" className={`btn ${pausing ? 'monitor-danger' : 'btn-primary'}`} disabled={busy}>{busy ? 'Saving…' : pausing ? 'Pause automation' : 'Resume automation'}</button></footer>
    </form>}
  </dialog>;
}

function MemberCard({ row, now, range, onMoney, onBalance, onSlips, onPause }) {
  const name = row.name || row.member, result = range && moneyIn(row.money, range);
  return <li className="mm-card">
    <header>
      <div className="mm-who"><h3 title={name}>{name}</h3>
        <p className={['expired', 'revoked'].includes(row.access) ? 'is-ended' : ''}>{row.name ? `${row.member}, ` : ''}{row.name ? ACCESS[row.access].toLowerCase() : ACCESS[row.access]}{row.accessExpiresAt && row.access === 'active' ? ` until ${new Date(row.accessExpiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : ''}</p></div>
      <div className="mm-state"><span className={`monitor-status is-${row.status}`} title={STATUS[row.status][1]}><i aria-hidden="true" />{STATUS[row.status][0]}</span>
        {!row.online && row.status !== 'never' && <small>{row.lastSeen ? `Last seen ${ago(row.lastSeen, now)}` : 'Not seen since the bot started'}</small>}</div>
      {row.access !== 'owner' && (row.access === 'active' || row.paused) && <button type="button" className={`btn ${row.paused ? 'btn-primary' : 'monitor-danger-quiet'}`} onClick={onPause}>{row.paused ? 'Resume' : 'Pause'}</button>}
    </header>
    {row.status !== 'never' && <div className="mm-grid">
      <div><h4>Made or lost</h4>{result ? <button type="button" className="mm-open" onClick={onMoney} aria-label={`${name}: ${signed(result.total)}, ${rangeText(range)}. Show each day`}>
        <strong className={`mm-big ${tone(result.total)}`}>{signed(result.total)}</strong>
        {result.days.length > 1 && <MiniBars result={result} range={range} />}<em>Show each day</em></button> : <small>No settled bets on the days you chose</small>}</div>
      <div><h4>Balance</h4><strong className="mm-big">{naira(row.balance)}</strong>{row.balanceAt && <small>{ago(row.balanceAt, now)}</small>}
        {row.balanceHistory?.length > 1 ? <button type="button" className="monitor-spark-button" onClick={onBalance} aria-label={`Show ${name}'s balance this session and previous sessions`}><Sparkline points={row.balanceHistory} /></button>
          : row.session?.past?.length > 0 && <button type="button" className="monitor-text-button" onClick={onBalance}>Past sessions</button>}</div>
      <div><h4>This session</h4><strong className={`mm-big ${tone(row.sessionProfit)}`}>{naira(row.sessionProfit, true)}</strong><small>{row.wins} won, {row.losses} lost</small>
        {(row.rolloverWins > 0 || row.rolloverLosses > 0) && <small>Rollover: {row.rolloverWins} won, {row.rolloverLosses} lost</small>}
        {row.currentLossStreak > 1 && <small className="is-down">{row.currentLossStreak} losses in a row</small>}</div>
      <div><h4>Latest bet</h4><SlipCell row={row} now={now} onOpen={onSlips} /></div>
    </div>}
    {(row.markets.length > 0 || row.pendingBet || row.dailyLossLimit || row.paused || row.controller === 'website' || (!row.running && row.reason)) && <div className="mm-foot">
      {row.markets.map(market => <span key={market.key} className={market.maxSteps && market.step >= market.maxSteps - 1 ? 'is-deep' : ''}><b>{market.name}</b> step {market.step}{market.maxSteps ? ` of ${market.maxSteps}` : ''}, {naira(market.stake)}{market.key === 'rollover' && (market.draw ? `, draw ${Math.min(market.draw.played + 1, market.draw.length)} of ${market.draw.length}` : market.phase === 'PAUSED' ? ', paused after its last loss step' : ', waiting for a pick')}</span>)}
      {row.pendingBet && <span className="is-alert">Bet waiting to settle</span>}
      {row.dailyLossLimit && <span>Daily loss limit on</span>}
      {row.controller === 'website' && <span>Controlled from the website</span>}
      {row.paused ? <p>Paused {ago(row.pausedAt, now)}{row.pauseNote ? `: ${row.pauseNote}` : ''}</p> : !row.running && row.reason && <p>{row.reason}</p>}
    </div>}
  </li>;
}

export default function AutomationMonitorPage() {
  const [state, setState] = useState({ loading: true });
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('running');
  const [now, setNow] = useState(Date.now());
  const [refresh, setRefresh] = useState(0);
  const [chartId, setChartId] = useState(null);
  const [pauseRow, setPauseRow] = useState(null);
  const [slipId, setSlipId] = useState(null);
  const [moneyId, setMoneyId] = useState(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const overview = await apiRequest('/admin/automation-overview');
        if (active) { setState({ overview }); setNow(Date.now()); }
      } catch (error) {
        if (active) setState(current => error.status === 401 ? { signedOut: true } : { ...current, loading: false, error: error.message });
      }
    }
    load();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, REFRESH_MS);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { active = false; clearInterval(timer); clearInterval(tick); };
  }, [refresh]);

  const overview = state.overview;
  const rows = useMemo(() => {
    const text = query.trim().toLowerCase();
    return (overview?.rows || []).filter(row =>
      (filter === 'all' || (filter === 'active' ? row.online || row.running : row.status === filter))
      && (!text || row.member.toLowerCase().includes(text) || (row.name || '').toLowerCase().includes(text)));
  }, [overview, query, filter]);
  const totals = overview?.totals;
  const money = useMoneyRange(overview);

  return <main className="cp-page monitor-page">
    <PageBand title="Automation monitor" text="Who is running automation right now, and what each member has made or lost. Only the owner can see this page.">
      {totals && <><span>Running now</span><strong>{totals.running}</strong><span>{totals.running === 1 ? 'member' : 'members'}</span></>}</PageBand>
    <div className="cp-wrap cp-body member-body">

    {state.loading && <section className="content-card" role="status">Loading automation sessions…</section>}
    {state.signedOut && <SignInPanel owner title="Owner sign-in required" text="Sign in with the owner key to see members’ automation." points={['Who is running right now', 'Balances and session results', 'Pause and resume a member']} />}
    {state.error && !overview && <section className="content-card"><h2>Sessions could not be loaded</h2><p role="alert">{state.error}</p><button type="button" className="btn btn-secondary" onClick={() => { setState({ loading: true }); setRefresh(value => value + 1); }}>Try again</button></section>}

    {overview && <>
      {money.range ? <MoneyStage rows={overview.rows} money={money} onOpen={setMoneyId} />
        : <section className="content-card"><h2>Made or lost</h2><p>The amounts appear here once the bot has been updated too.</p></section>}
      <dl className="mm-live" aria-label="Right now">
        <div><dt>Connected now</dt><dd>{totals.connected}</dd></div>
        <div><dt>Members with access</dt><dd>{totals.members}</dd></div>
        <div><dt>Paused by you</dt><dd>{totals.paused}</dd></div>
        <div><dt>Balance of connected members</dt><dd>{naira(totals.connectedBalance)}</dd></div>
      </dl>

      <section className="monitor-toolbar" aria-label="Filters">
        <label>Search<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Email or name" /></label>
        <label>Status<select value={filter} onChange={event => setFilter(event.target.value)}>{FILTERS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <p className="monitor-updated" aria-live="polite">
          {state.error ? <span className="is-down">Last refresh failed: {state.error}</span> : <>Updated {ago(overview.generatedAt, now) || 'just now'} · refreshes every 10 s</>}
        </p>
        <button type="button" className="btn btn-secondary" onClick={() => setRefresh(value => value + 1)}>Refresh now</button>
      </section>

      {notice && <p className="monitor-notice" role="status">{notice}<button type="button" className="monitor-icon-button" onClick={() => setNotice('')} aria-label="Dismiss">×</button></p>}
      {!overview.rows.length ? <section className="content-card"><h2>No automation members yet</h2><p>Members appear here once you give them extension access from the owner tools.</p></section>
        : !rows.length ? <section className="content-card"><h2>{filter === 'running' && !query.trim() ? 'No extension is running right now' : 'No members match'}</h2><p>{filter === 'running' && !query.trim() ? 'This page opens on running extensions. Pick another status to see everyone else.' : 'Nobody matches this search and status.'}</p><button type="button" className="btn btn-secondary" onClick={() => { setQuery(''); setFilter('all'); }}>Show all members</button></section>
        : <ul className="mm-cards">{rows.map(row => <MemberCard key={row.clientId} row={row} now={now} range={money.range} onMoney={() => setMoneyId(row.clientId)} onBalance={() => setChartId(row.clientId)} onSlips={() => setSlipId(row.clientId)} onPause={() => setPauseRow(row)} />)}</ul>}
      <p className="monitor-footnote">Made or lost is the result of each member’s own automation: the stakes it placed and the payouts it won. Deposits, withdrawals and bets placed by hand do not change it, so it is close to, but not exactly, what their betting account shows. Days run from midnight to midnight in Nigeria. A new session begins when a member starts automation again or wipes their session. Names and email addresses show only their first letters.</p>
    </>}
    <MoneyDialog row={moneyId ? overview?.rows.find(row => row.clientId === moneyId) || null : null} money={money} onClose={() => setMoneyId(null)} />
    <BalanceDialog row={chartId ? overview?.rows.find(row => row.clientId === chartId) || null : null} onClose={() => setChartId(null)} />
    <SlipDialog row={slipId ? overview?.rows.find(row => row.clientId === slipId) || null : null} now={now} onClose={() => setSlipId(null)} />
    <PauseDialog target={pauseRow} onClose={() => setPauseRow(null)} onDone={message => { setPauseRow(null); setNotice(message); setRefresh(value => value + 1); }} />
  </div>
  </main>;
}

import React, { useEffect, useRef, useState } from 'react';
import { MARKETS } from '../market-dashboard.js';
import { apiRequest } from '../auth.js';
import './market-dashboard.css';

const HISTORY_API = import.meta.env.VITE_HISTORY_API_URL || '/api/public-history';
const CLOCK_API = import.meta.env.VITE_CLOCK_API_URL || HISTORY_API.replace(/\/public-history(?:\?.*)?$/, '/public-clock');
const PREDICTION_API = import.meta.env.VITE_LIVE_PREDICTION_API_URL || HISTORY_API.replace(/\/public-history(?:\?.*)?$/, '/public-current-prediction');
const SHOWN = 12;
const OUTCOME_MARK = { WIN: 'W', LOSS: 'L', SKIP: '–' };
const OUTCOME_TEXT = { WIN: 'won', LOSS: 'lost', SKIP: 'skipped' };

// Ball colours as Bet9ja shows them: 1, 4, 7… red; 2, 5, 8… blue; 3, 6, 9… green; 49 has no colour.
const ballColour = n => n === 49 ? 'yellow' : n % 3 === 1 ? 'red' : n % 3 === 2 ? 'blue' : 'green';

// The winning colour, as Winning Color settles it: the colour with most balls (49 left out); a tie is black.
function winningColour(balls) {
  const count = { red: 0, blue: 0, green: 0 };
  for (const n of balls) if (n !== 49) count[ballColour(n)]++;
  const top = Math.max(...Object.values(count));
  const leaders = Object.keys(count).filter(c => count[c] === top);
  return leaders.length === 1 ? leaders[0] : 'black';
}

const Ball = ({ n }) => <span className={`ball-number ball-${ballColour(n)}`} title={n === 49 ? '49 (no colour)' : `${n} ${ballColour(n)}`}>{n}</span>;
const Colour = ({ c }) => <span className={`ld-colour is-${c}`}><i />{c}</span>;
const nums = v => (Array.isArray(v) ? v : [v]).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 49);
const skipped = <span className="md-muted">Skips this draw</span>;

// One market's pick for the next draw, as the predictions page gives it.
function Pick({ market, p }) {
  if (p === undefined) return <span className="md-muted">…</span>;
  if (market === 'betzero' || market === 'betzeroSingle') {
    const list = nums(p);
    return list.length ? <><span className="ld-balls">{list.map(n => <Ball key={n} n={n} />)}</span><small>{list.length > 1 ? 'none of these to come out' : 'must not come out'}</small></> : skipped;
  }
  if (market === 'bet49') {
    const list = nums(p);
    return list.length ? <><span className="ld-balls">{list.map(n => <Ball key={n} n={n} />)}</span><small>to come out</small></> : skipped;
  }
  if (market === 'rainbow') return p && p !== 'SKIP' ? <><Colour c={String(p).toLowerCase()} /><small>2 or more balls of this colour</small></> : skipped;
  if (market === 'totalColor1') {
    const c = p?.status === 'ACTIVE' ? p.top1?.[0] : null;
    return c ? <><Colour c={String(c).toLowerCase()} /><small>wins the draw</small></> : skipped;
  }
  if (market === 'totalColor') {
    const list = p?.status === 'ACTIVE' ? (p.topColors || []).map(c => String(c).toLowerCase()) : [];
    return list.length ? <><span className="ld-colours">{list.map(c => <Colour key={c} c={c} />)}</span>{p.noWinColor && <small>{String(p.noWinColor).toLowerCase()} left out</small>}</> : skipped;
  }
  if (market === 'hilo') return p && p !== 'SKIP' ? <><strong>{String(p)[0] + String(p).slice(1).toLowerCase()}</strong><small>{p === 'HIGH' ? 'total above 151' : 'total 148 or less'}</small></> : skipped;
  return null;
}

// The rule behind a pick (owner only): which rule, which draw of it this is, and how close it is to switching.
function RuleTag({ r }) {
  if (!r) return null;
  const where = r.drawOfRule ? <>draw <b>{r.drawOfRule}</b> of this rule</> : 'draw count unknown';
  const since = r.replaced ? <>new · replaced <i>{r.replaced.label}</i> after {r.replaced.run} losses in a row</>
    : r.startDraw ? <>since draw {r.startDraw}{r.fromStart ? ' (first draw kept)' : ''}</> : null;
  return <span className="ld-rule">
    <span><b>{r.label}</b> · {where}</span>
    {since && <span>{since}</span>}
    {Number.isInteger(r.run) && <span>losing run {r.run} · switches after {r.switchAfter} losses in a row</span>}
  </span>;
}

function countdown(seconds) {
  if (seconds === null) return '--:--';
  const s = Math.max(0, seconds);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// drawDate "15-DEC-2026 23:4" keeps only the Nigeria hour reliably (the minute is cut short).
const drawClock = d => {
  const m = /(\d{1,2})-([A-Z]{3})-\d{4} (\d{1,2}):/.exec(String(d || ''));
  return m ? `${m[1]} ${m[2][0]}${m[2].slice(1).toLowerCase()}, ${m[3].padStart(2, '0')}:00 hour` : '';
};

// BetZero's Fast and Slow (owner only, /admin/stay-statistics): followed every draw beside the markets.
// Bet49 four numbers plays Fast's 4 numbers to come out, so it wins exactly when BetZero Fast loses.
const STAY = [['fast', 'BetZero Fast', 0], ['slow', 'BetZero Slow', 1], ['fast', 'Bet49 four numbers', 0, true]];
const flipRecord = r => r && { bets: r.bets, losses: r.bets - r.losses, run: r.winRun ?? 0, longest: r.longestWin ?? 0, winRun: r.run, longestWin: r.longest };
const flipMark = x => x === 'W' ? 'L' : x === 'L' ? 'W' : x;
function StayPick({ list, r, four }) {
  return <>{list ? <><span className="ld-balls">{list.map(n => <Ball key={n} n={n} />)}</span><small>{four ? '1 or more to come out · 4 single bets at 7.80' : 'none of these to come out'}</small></> : skipped}
    {r && <span className="ld-rule"><span><b>{r.bets ? `${Math.round(100 * (r.bets - r.losses) / r.bets)}% won` : 'No results yet'}</b> · {r.bets} draws</span>
      <span>losing run {r.run} · longest {r.longest}</span><span>winning run {r.winRun ?? 0} · longest {r.longestWin ?? 0}</span></span>}</>;
}

// The live draw clock and the latest draws with their balls, colours and how each market did.
// onNewDraw(drawId) is called when a newer settled draw arrives, so the analysis can refresh.
export default function LiveDraws({ onNewDraw }) {
  const [clock, setClock] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [draws, setDraws] = useState([]);
  const [error, setError] = useState('');
  const [picks, setPicks] = useState(null);   // { drawId, markets: { market: pick }, rules: { market: rule } }
  const latest = useRef(0), clockDraw = useRef(0), reload = useRef(null);
  const onNew = useRef(onNewDraw);
  onNew.current = onNewDraw;

  useEffect(() => {
    let active = true, poll, controller;
    async function refreshClock() {
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const response = await fetch(CLOCK_API, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Clock unavailable');
        const body = await response.json();
        if (!Number.isFinite(Number(body.timeLeftSeconds)) || !body.drawId) throw new Error('Invalid clock');
        if (active) {
          const receivedAt = Date.now(), age = Math.max(0, Number(body.ageMs) || 0);
          setClock(c => Number(c?.drawId) > Number(body.drawId) ? c
            : { drawId: Number(body.drawId), receivedAt, deadline: receivedAt - age + Number(body.timeLeftSeconds) * 1000 });
          // A new draw is open, so the one before has just come out: fetch the draws now.
          if (Number(body.drawId) > clockDraw.current) { clockDraw.current = Number(body.drawId); reload.current?.(); }
        }
      } catch {
        if (active) setClock(c => c && Date.now() - c.receivedAt < 15000 ? c : null);
      } finally {
        clearTimeout(timeout);
        if (active) poll = setTimeout(refreshClock, 2500);
      }
    }
    refreshClock();
    const tick = setInterval(() => setNow(Date.now()), 500);
    return () => { active = false; controller?.abort(); clearTimeout(poll); clearInterval(tick); };
  }, []);

  useEffect(() => {
    let active = true, timer, controller, retries = 0;
    async function load() {
      clearTimeout(timer);
      controller?.abort();
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch(`${HISTORY_API}?limit=${SHOWN}`, { credentials: 'include', cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Could not load the latest draws.');
        const body = await response.json();
        const rows = (Array.isArray(body?.predictions) ? body.predictions : [])
          .map(p => ({ ...p, drawId: Number(p.drawId), balls: (p.result?.balls || []).map(Number).filter(n => n >= 1 && n <= 49) }))
          .filter(p => p.drawId > 0 && p.balls.length === 6)
          .sort((a, b) => b.drawId - a.drawId);
        if (!active) return;
        setDraws(rows); setError('');
        const newest = rows[0]?.drawId || 0;
        if (newest > latest.current) { latest.current = newest; onNew.current?.(newest); retries = 0; }
        // The draw that just closed may not be settled yet: look again shortly.
        else if (clockDraw.current && newest < clockDraw.current - 1 && retries < 6) { retries++; timer = setTimeout(load, 5000); return; }
      } catch (e) {
        if (active && e.name !== 'AbortError') setError(e.message);
      } finally {
        clearTimeout(timeout);
      }
      if (active) timer = setTimeout(load, 30000);
    }
    reload.current = () => { retries = 0; clearTimeout(timer); timer = setTimeout(load, 3000); };
    load();
    return () => { active = false; reload.current = null; clearTimeout(timer); controller?.abort(); };
  }, []);

  // The next draw's picks: fetched for every market once the bot has made them for the draw the
  // clock shows, then again when the clock moves on.
  const openDraw = clock?.drawId || 0;
  useEffect(() => {
    if (!openDraw || picks?.drawId === openDraw) return undefined;
    let active = true, timer;
    const controller = new AbortController();
    async function load() {
      try {
        const results = await Promise.all(MARKETS.map(async ([market]) => {
          const url = new URL(PREDICTION_API, window.location.href);
          url.searchParams.set('market', market);
          const response = await fetch(url, { cache: 'no-store', credentials: 'include', signal: controller.signal });
          if (!response.ok) throw new Error('Prediction feed unavailable');
          return [market, (await response.json())?.prediction];
        }));
        const ready = results.filter(([, p]) => p && Number(p.drawId) === openDraw);
        if (active && ready.length) setPicks({ drawId: openDraw, markets: Object.fromEntries(ready.map(([m, p]) => [m, p.predicted?.[m]])),
          rules: Object.fromEntries(ready.map(([m, p]) => [m, p.rule || null])) });
        if (active && ready.length === MARKETS.length) return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
      if (active) timer = setTimeout(load, 3000);
    }
    load();
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [openDraw, picks?.drawId]);
  const showPicks = picks && picks.drawId === openDraw ? picks : null;

  // Fast and Slow: loaded when the draw changes, and again until the bot has picked for the open draw.
  const [stay, setStay] = useState(null);
  const stayDraw = stay?.tracking?.recent?.[0]?.drawId || 0;
  useEffect(() => {
    if (!openDraw) return undefined;
    let active = true, timer;
    async function load() {
      try { const body = await apiRequest('/admin/stay-statistics'); if (active) setStay(body); if (Number(body?.tracking?.recent?.[0]?.drawId) === openDraw) return; }
      catch { /* owner only; the markets still show */ }
      if (active) timer = setTimeout(load, 4000);
    }
    if (stayDraw !== openDraw) load();
    return () => { active = false; clearTimeout(timer); };
  }, [openDraw, stayDraw]);
  const stayNow = stay?.tracking?.recent?.find(r => r.drawId === openDraw) || null;
  const stayResult = new Map((stay?.tracking?.recent || []).map(r => [r.drawId, r.result]));

  const secondsLeft = clock ? Math.max(0, Math.ceil((clock.deadline - now) / 1000)) : null;
  const live = clock && now - clock.receivedAt < 15000;

  return <section className="md ld" aria-labelledby="ld-title">
    <div className="ld-top">
      <div><span className="overline">LIVE · UPDATES AFTER EVERY DRAW</span><h2 id="ld-title">Draw clock and latest draws</h2>
        <p>The next draw's picks, the draws that came out, and the analysis below all refresh on their own after each draw.</p></div>
      <div className={`ld-clock${secondsLeft !== null && secondsLeft <= 10 ? ' is-final' : ''}`} aria-label="Time left until the next draw">
        <span>{clock ? `Next draw #${clock.drawId}` : 'Waiting for the live clock…'}</span>
        <strong aria-live="off">{countdown(secondsLeft)}</strong>
        <small className={live ? 'is-live' : ''}><i />{live ? 'LIVE' : 'CONNECTING'}</small>
      </div>
    </div>
    <div className="ld-picks" aria-labelledby="ld-picks-title">
      <h3 id="ld-picks-title">Current predictions{openDraw ? ` for draw #${openDraw}` : ''}</h3>
      <ul>
        {MARKETS.map(([id, name]) => <li key={id}><span>{name}</span>
          {showPicks ? <><Pick market={id} p={showPicks.markets[id]} /><RuleTag r={showPicks.rules?.[id]} /></> : <span className="md-muted">{openDraw ? 'Waiting for the bot…' : 'Waiting for the clock…'}</span>}</li>)}
        {stay?.tracking && STAY.map(([key, name, , four]) => <li key={name}><span>{name}</span>
          {stayNow ? <StayPick list={stayNow[key]} r={four ? flipRecord(stay.tracking[key]) : stay.tracking[key]} four={four} /> : <span className="md-muted">Waiting for the bot…</span>}</li>)}
      </ul>
    </div>
    {error && <p className="md-error" role="alert">{error} Showing the last draws loaded.</p>}
    <div className="md-table-wrap">
      <table className="md-table ld-table">
        <caption className="sr-only">Latest draws, newest first, with each market's result</caption>
        <thead><tr><th scope="col">Draw</th><th scope="col">Balls</th><th scope="col">Total</th><th scope="col">Winning colour</th>
          {MARKETS.map(([id, name]) => <th scope="col" key={id}>{name}</th>)}
          {stay?.tracking && STAY.map(([, name]) => <th scope="col" key={name}>{name}</th>)}</tr></thead>
        <tbody>
          {draws.length === 0 && <tr><td colSpan={4 + MARKETS.length + (stay?.tracking ? STAY.length : 0)}>{error ? 'No draws loaded.' : 'Loading the latest draws…'}</td></tr>}
          {draws.map(d => {
            const total = d.balls.reduce((a, b) => a + b, 0), colour = winningColour(d.balls);
            const range = String(d.result?.range || '').toLowerCase();
            const side = range ? range[0].toUpperCase() + range.slice(1) : total > 151 ? 'High' : total <= 148 ? 'Low' : 'Mid';
            return <tr key={d.drawId} className={d.drawId === latest.current ? 'is-new' : ''}>
              <th scope="row">#{d.drawId}<small>{drawClock(d.drawDate)}</small></th>
              <td><span className="ld-balls">{d.balls.map((n, i) => <Ball key={i} n={n} />)}</span></td>
              <td>{total}<small>{side}</small></td>
              <td><Colour c={colour} /></td>
              {MARKETS.map(([id, name]) => {
                const outcome = d.result?.[id];
                const mark = OUTCOME_MARK[outcome];
                return <td key={id}>{mark ? <span className={`ld-out is-${outcome.toLowerCase()}`} title={`${name} ${OUTCOME_TEXT[outcome]}`}>{mark}</span> : <span className="md-muted">…</span>}</td>;
              })}
              {stay?.tracking && STAY.map(([, name, k, four]) => {
                const saved = stayResult.get(d.drawId)?.[k], x = four ? flipMark(saved) : saved, outcome = x === 'W' ? 'WIN' : x === 'L' ? 'LOSS' : x === '-' ? 'SKIP' : null;
                return <td key={name}>{outcome ? <span className={`ld-out is-${outcome.toLowerCase()}`} title={`${name} ${OUTCOME_TEXT[outcome]}`}>{OUTCOME_MARK[outcome]}</span> : <span className="md-muted">…</span>}</td>;
              })}
            </tr>;
          })}
        </tbody>
      </table>
    </div>
  </section>;
}

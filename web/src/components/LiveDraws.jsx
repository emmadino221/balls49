import React, { useEffect, useRef, useState } from 'react';
import { MARKETS } from '../market-dashboard.js';
import './market-dashboard.css';

const HISTORY_API = import.meta.env.VITE_HISTORY_API_URL || '/api/public-history';
const CLOCK_API = import.meta.env.VITE_CLOCK_API_URL || HISTORY_API.replace(/\/public-history(?:\?.*)?$/, '/public-clock');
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

// The live draw clock and the latest draws with their balls, colours and how each market did.
// onNewDraw(drawId) is called when a newer settled draw arrives, so the analysis can refresh.
export default function LiveDraws({ onNewDraw }) {
  const [clock, setClock] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [draws, setDraws] = useState([]);
  const [error, setError] = useState('');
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

  const secondsLeft = clock ? Math.max(0, Math.ceil((clock.deadline - now) / 1000)) : null;
  const live = clock && now - clock.receivedAt < 15000;

  return <section className="md ld" aria-labelledby="ld-title">
    <div className="ld-top">
      <div><span className="overline">LIVE · UPDATES AFTER EVERY DRAW</span><h2 id="ld-title">Draw clock and latest draws</h2>
        <p>The analysis below refreshes on its own each time a draw comes out.</p></div>
      <div className={`ld-clock${secondsLeft !== null && secondsLeft <= 10 ? ' is-final' : ''}`} aria-label="Time left until the next draw">
        <span>{clock ? `Next draw #${clock.drawId}` : 'Waiting for the live clock…'}</span>
        <strong aria-live="off">{countdown(secondsLeft)}</strong>
        <small className={live ? 'is-live' : ''}><i />{live ? 'LIVE' : 'CONNECTING'}</small>
      </div>
    </div>
    {error && <p className="md-error" role="alert">{error} Showing the last draws loaded.</p>}
    <div className="md-table-wrap">
      <table className="md-table ld-table">
        <caption className="sr-only">Latest draws, newest first, with each market's result</caption>
        <thead><tr><th scope="col">Draw</th><th scope="col">Balls</th><th scope="col">Total</th><th scope="col">Winning colour</th>
          {MARKETS.map(([id, name]) => <th scope="col" key={id}>{name}</th>)}</tr></thead>
        <tbody>
          {draws.length === 0 && <tr><td colSpan={4 + MARKETS.length}>{error ? 'No draws loaded.' : 'Loading the latest draws…'}</td></tr>}
          {draws.map(d => {
            const total = d.balls.reduce((a, b) => a + b, 0), colour = winningColour(d.balls);
            const range = String(d.result?.range || '').toLowerCase();
            const side = range ? range[0].toUpperCase() + range.slice(1) : total > 151 ? 'High' : total <= 148 ? 'Low' : 'Mid';
            return <tr key={d.drawId} className={d.drawId === latest.current ? 'is-new' : ''}>
              <th scope="row">#{d.drawId}<small>{drawClock(d.drawDate)}</small></th>
              <td><span className="ld-balls">{d.balls.map((n, i) => <span key={i} className={`ball-number ball-${ballColour(n)}`} title={n === 49 ? '49 (no colour)' : `${n} ${ballColour(n)}`}>{n}</span>)}</span></td>
              <td>{total}<small>{side}</small></td>
              <td><span className={`ld-colour is-${colour}`}><i />{colour}</span></td>
              {MARKETS.map(([id, name]) => {
                const outcome = d.result?.[id];
                const mark = OUTCOME_MARK[outcome];
                return <td key={id}>{mark ? <span className={`ld-out is-${outcome.toLowerCase()}`} title={`${name} ${OUTCOME_TEXT[outcome]}`}>{mark}</span> : <span className="md-muted">…</span>}</td>;
              })}
            </tr>;
          })}
        </tbody>
      </table>
    </div>
  </section>;
}

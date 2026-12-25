import React, { useEffect, useState } from 'react';
import './home-hero.css';

const CLOCK_API = import.meta.env.VITE_CLOCK_API_URL || '/api/public-clock';
const TICKER_DRAWS = 14;
const SECONDS_PER_DRAW = 5;

const ballColor = number => (number === 49 ? 'yellow' : ['green', 'red', 'blue'][number % 3]);
const rangeName = range => (range === 'HIGH' ? 'High' : range === 'LOW' ? 'Low' : range);
export const Ball = ({ number }) => <span className={`ball-number ball-${ballColor(Number(number))}`}>{number}</span>;

// The open draw and the seconds left. Counts down here, so the server is asked only now and then.
function useNextDraw() {
  const [clock, setClock] = useState(null);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    let active = true, timer;
    async function load() {
      let wait = 10000;
      try {
        const response = await fetch(CLOCK_API, { cache: 'no-store' });
        if (!response.ok) throw new Error('Clock unavailable');
        const body = await response.json(), left = Number(body.timeLeftSeconds);
        if (!Number.isFinite(left) || !body.drawId) throw new Error('Invalid clock');
        const deadline = Date.now() - Math.max(0, Number(body.ageMs) || 0) + left * 1000;
        if (active) setClock({ drawId: Number(body.drawId), deadline });
        // Ask again just after this draw closes, to pick up the next one.
        wait = Math.min(10000, Math.max(3000, deadline - Date.now() + 1000));
      } catch { if (active) setClock(null); }
      if (active) timer = setTimeout(load, wait);
    }
    load();
    const tick = setInterval(() => setNow(Date.now()), 500);
    return () => { active = false; clearTimeout(timer); clearInterval(tick); };
  }, []);
  return clock && { drawId: clock.drawId, seconds: Math.max(0, Math.ceil((clock.deadline - now) / 1000)) };
}

export function NextDraw() {
  const next = useNextDraw();
  if (!next) return <p className="hero-next"><span>Next draw</span><strong>--:--</strong></p>;
  const time = `${String(Math.floor(next.seconds / 60)).padStart(2, '0')}:${String(next.seconds % 60).padStart(2, '0')}`;
  return <p className="hero-next"><span>{next.seconds ? 'Next draw' : 'Drawing now'} #{next.drawId}</span><strong>{time}</strong></p>;
}

// A 49ja number board behind a green section, the latest draw's numbers lit. Repeats to fill wide screens.
export function HeroBoard({ balls, cells = 98 }) {
  const lit = new Set((balls || []).map(Number));
  return <div className="hero-board" aria-hidden="true">{Array.from({ length: cells }, (_, index) => {
    const number = index % 49 + 1;
    return <span key={index} className={lit.has(number) ? 'is-lit' : ''}>{number}</span>;
  })}</div>;
}

export default function HomeHero({ draws }) {
  const latest = draws?.[0];
  return <section className="home-hero" aria-label="Introduction">
    <HeroBoard balls={latest?.result.balls} />
    <div className="home-hero-row">
      <div className="home-hero-copy">
        <h1>49ja and football predictions, with every result on record</h1>
        <p>We publish a pick for each 49ja market before the draw, then mark it won or lost. Check how we have done before you follow anything. For educational purposes only.</p>
        <div className="home-actions">
          <a className="btn hero-btn-main" href="predictions.html">See 49ja predictions</a>
          <a className="btn hero-btn-line" href="football.html">See football predictions</a>
        </div>
      </div>
      <div className="hero-draw">
        <div className="hero-draw-head"><h2>Latest draw</h2><span>{latest ? `#${latest.drawId}` : ''}</span></div>
        {/* The key restarts the roll-in, so the balls arrive again with each new draw. */}
        <div className="hero-balls" key={latest?.drawId || 'none'}>
          {latest ? latest.result.balls.map((number, index) => <Ball key={index} number={number} />)
            : <p>{draws ? 'The latest draw could not be loaded.' : 'Loading the latest draw…'}</p>}
        </div>
        <dl><div><dt>Total</dt><dd>{latest?.result.total ?? '–'}</dd></div><div><dt>Range</dt><dd>{latest ? rangeName(latest.result.range) : '–'}</dd></div></dl>
        <NextDraw />
      </div>
    </div>
  </section>;
}

// Draw results sliding past in one line. The list is swapped only when a lap ends, so nothing jumps.
export function DrawTicker({ draws }) {
  const [shown, setShown] = useState(null);
  const [paused, setPaused] = useState(false);
  useEffect(() => { if (!shown && draws?.length) setShown(draws.slice(0, TICKER_DRAWS)); }, [draws, shown]);
  if (!shown) return draws && !draws.length ? null : <div className="draw-ticker" aria-hidden="true" />;
  const list = copy => <ul aria-hidden={copy || undefined}>{shown.map(({ drawId, result }) => <li key={drawId}>
    <b>#{drawId}</b><span className="ticker-balls">{result.balls.map((number, index) => <Ball key={index} number={number} />)}</span>
    <span>{result.total} {rangeName(result.range)}</span>
  </li>)}</ul>;
  return <section className={`draw-ticker${paused ? ' is-paused' : ''}`} aria-label="Recent 49ja results">
    <strong className="ticker-label">Results</strong>
    <div className="ticker-window">
      <div className="ticker-track" style={{ animationDuration: `${shown.length * SECONDS_PER_DRAW}s` }}
        onAnimationIteration={() => setShown(draws.slice(0, TICKER_DRAWS))}>{list(false)}{list(true)}</div>
    </div>
    <button type="button" className="ticker-pause" onClick={() => setPaused(value => !value)} aria-label={paused ? 'Play moving results' : 'Pause moving results'}>
      <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">{paused ? <path d="M4 2.5v11l9-5.5z" /> : <path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z" />}</svg>
    </button>
  </section>;
}

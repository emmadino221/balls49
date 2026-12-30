import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest } from '../auth.js';
import { MARKETS, marketSummary, parseTimeHistory } from '../market-dashboard.js';
import { settledDraws } from '../prediction-graphs.js';
import PredictionGraphs from '../components/PredictionGraphs.jsx';
import ColorTimes from '../components/ColorTimes.jsx';
import TotalColorLearning from '../components/TotalColorLearning.jsx';
import BetzeroLearning from '../components/BetzeroLearning.jsx';
import GameLearning, { LEARNS } from '../components/GameLearning.jsx';
import PageBand, { GameTabs } from '../components/PageBand.jsx';
import FloatingTimer from '../components/FloatingTimer.jsx';
import { useOpenDraw } from '../draw-clock.js';
import SignInPanel from '../components/SignInPanel.jsx';

const HISTORY_API = import.meta.env.VITE_HISTORY_API_URL || '/api/public-history';
const TIME_API = HISTORY_API.replace(/public-history(?:\?.*)?$/, 'public-time-history');
const RANGES = [[100, 'Last 100'], [300, 'Last 300'], [Infinity, 'All today']];

// Every draw of today. The server gives 1,000 at a time and starts again at midnight, so after the
// first load only the newest are asked for, and older pages only when some are missing.
async function dayDraws(get, before) {
  const size = before.length ? 100 : 1000, page = async (limit, offset) => get(`${HISTORY_API}?limit=${limit}&offset=${offset}`);
  const first = await page(size, 0), total = Number(first.total) || 0;
  const all = new Map((total < before.length ? [] : before).map(p => [String(p.drawId), p]));
  const add = list => (list || []).forEach(p => all.set(String(p.drawId), p));
  add(first.predictions);
  for (let offset = size; offset < total && all.size < total; offset += 1000) add((await page(1000, offset)).predictions);
  return [...all.values()];
}

// How the picks and numbers have done, in graphs. Finished draws only: live picks are on the 49ja page.
export default function AnalysisPage() {
  const [access, setAccess] = useState(null), [denied, setDenied] = useState(null), [retry, setRetry] = useState(0);
  const [draws, setDraws] = useState(null), [days, setDays] = useState([]), [error, setError] = useState('');
  const [market, setMarket] = useState('betzero'), [range, setRange] = useState(Infinity);

  useEffect(() => {
    let active = true;
    setDenied(null);
    apiRequest('/account/analysis').then(({ games }) => {
      if (!active) return;
      // BetZero Single comes with Bet49, as on the 49ja page.
      const open = MARKETS.map(([id]) => id).filter(id => games.includes(id === 'betzeroSingle' ? 'bet49' : id));
      setAccess(open); setMarket(m => open.includes(m) ? m : open[0] || '');
    }).catch(e => { if (active) setDenied(e); });
    return () => { active = false; };
  }, [retry]);

  // A new draw is open, so the one before it has come out: load it, and look again until it is settled.
  const openDraw = useOpenDraw(), waiting = useRef(0), onDraw = useRef(null), kept = useRef(new Map()), todays = useRef([]);
  useEffect(() => { waiting.current = openDraw - 1; onDraw.current?.(); }, [openDraw]);

  useEffect(() => {
    if (!access) return undefined;
    let active = true, timer, controller, tries = 0;
    async function load() {
      clearTimeout(timer);
      controller?.abort();
      const mine = controller = new AbortController(), timeout = setTimeout(() => mine.abort(), 15000);
      // The first load brings 30 days; later ones only the newest draws, with a few again in case they were unfinished.
      const after = Math.max(0, [...kept.current.keys()].reduce((a, b) => Math.max(a, b), 0) - 20);
      let newest = 0;
      const get = async url => { const r = await fetch(url, { cache: 'no-store', signal: mine.signal }); if (!r.ok) throw new Error('unavailable'); return r.json(); };
      try {
        const [today, past] = await Promise.all([dayDraws(get, todays.current), get(`${TIME_API}?days=30&after=${after}`)]);
        if (active && mine === controller) {
          for (const r of parseTimeHistory(past)) kept.current.set(r.drawId, r);
          todays.current = today; setDraws(today); setDays([...kept.current.values()]); setError('');
          newest = Math.max(0, ...today.filter(p => p.result?.balls?.length).map(p => Number(p.drawId)));
        }
      } catch { if (active && mine === controller) setError('The latest draws could not be loaded. Trying again shortly.'); }
      finally { clearTimeout(timeout); if (active && mine === controller && !document.hidden) timer = setTimeout(load, newest && newest < waiting.current && tries++ < 6 ? 5000 : 60000); }
    }
    const visible = () => { if (!document.hidden) load(); };
    onDraw.current = () => { tries = 0; clearTimeout(timer); if (!document.hidden) timer = setTimeout(load, 3000); };
    load();
    document.addEventListener('visibilitychange', visible);
    return () => { active = false; onDraw.current = null; clearTimeout(timer); controller?.abort(); document.removeEventListener('visibilitychange', visible); };
  }, [access]);

  const rows = useMemo(() => settledDraws(draws, market).slice(-range), [draws, market, range]);
  const summary = useMemo(() => marketSummary(days, market, { days: 30 }), [days, market]);
  const luck = useMemo(() => rows.length ? marketSummary(days, market, { fromDraw: rows[0].drawId }).luckRate : null, [days, market, rows]);
  const open = MARKETS.filter(([id]) => access?.includes(id)), name = MARKETS.find(([id]) => id === market)?.[1];

  return <main className="cp-page">
    <PageBand title="Prediction analysis" text="How our picks and the numbers have done, in graphs. It uses finished draws only, and updates after every draw.">
      {rows.length > 0 && <><span>Finished draws</span><strong>{rows.length.toLocaleString()}</strong></>}</PageBand>
    <div className="cp-wrap cp-body pg">
      {denied?.status === 401 ? <SignInPanel title="Sign in to view analysis" text="Analysis is for members with a plan. Sign in to open yours." points={['Every number on a 49-ball board', 'Your markets\' win rates against luck', 'How long losing runs last']} />
        : denied ? <section className="cp-panel"><h2>{denied.status === 403 ? 'Analysis comes with a plan' : 'Analysis is unavailable right now'}</h2><p className="cp-lead" role="alert">{denied.message}</p>
          <div className="cp-call-actions">{denied.status === 403 && <a className="btn cp-btn-main" href="pricing.html">View plans</a>}<button type="button" className="btn btn-secondary" onClick={() => setRetry(n => n + 1)}>Try again</button></div></section>
        : !access ? <p className="cp-message" role="status">Loading your analysis…</p>
        : !open.length ? <section className="cp-panel"><h2>No markets in your plan yet</h2><p className="cp-lead">Analysis opens for each market in your plan.</p></section>
        : <>
          <FloatingTimer />
          <div className="pg-range"><GameTabs items={open} value={market} onChange={setMarket} />
            <div className="cp-switch" role="group" aria-label="How many draws">{RANGES.map(([n, label]) => <button type="button" key={n} aria-pressed={range === n} onClick={() => setRange(n)}>{label}</button>)}</div></div>
          {error && <p className="cp-message" role="alert">{error}</p>}
          {market === 'rainbow' && <section className="cp-panel"><ColorTimes member /></section>}
          {market === 'betzero' && <section className="cp-panel"><BetzeroLearning member /></section>}
          {market === 'totalColor' && <section className="cp-panel"><TotalColorLearning member /></section>}
          {LEARNS.includes(market) && <section className="cp-panel"><GameLearning key={market} market={market} member /></section>}
          {!draws ? !error && <p className="cp-message" role="status">Loading finished draws…</p>
            : <PredictionGraphs rows={rows} market={market} name={name} luck={luck} daily={summary.daily} />}
          <p className="cp-note">Draws are random. A number that came out often, or stayed away, is not more or less likely in the next draw.</p>
        </>}
    </div>
  </main>;
}

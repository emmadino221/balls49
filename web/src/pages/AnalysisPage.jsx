import React, { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../auth.js';
import { MARKETS, marketSummary, parseTimeHistory } from '../market-dashboard.js';
import { settledDraws } from '../prediction-graphs.js';
import PredictionGraphs from '../components/PredictionGraphs.jsx';
import PageBand, { GameTabs } from '../components/PageBand.jsx';
import SignInPanel from '../components/SignInPanel.jsx';

const HISTORY_API = import.meta.env.VITE_HISTORY_API_URL || '/api/public-history';
const TIME_API = HISTORY_API.replace(/public-history(?:\?.*)?$/, 'public-time-history');
const RANGES = [[100, 'Last 100'], [300, 'Last 300'], [1000, 'All today']];

// How the picks and numbers have done, in graphs. Finished draws only: live picks are on the 49ja page.
export default function AnalysisPage() {
  const [access, setAccess] = useState(null), [denied, setDenied] = useState(null), [retry, setRetry] = useState(0);
  const [draws, setDraws] = useState(null), [days, setDays] = useState([]), [error, setError] = useState('');
  const [market, setMarket] = useState('betzero'), [range, setRange] = useState(1000);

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

  useEffect(() => {
    if (!access) return undefined;
    let active = true, timer, controller;
    async function load() {
      clearTimeout(timer);
      controller?.abort();
      const mine = controller = new AbortController(), timeout = setTimeout(() => mine.abort(), 15000);
      const get = async url => { const r = await fetch(url, { cache: 'no-store', signal: mine.signal }); if (!r.ok) throw new Error('unavailable'); return r.json(); };
      try {
        const [today, past] = await Promise.all([get(`${HISTORY_API}?limit=1000`), get(`${TIME_API}?days=30&after=0`)]);
        if (active && mine === controller) { setDraws(today.predictions || []); setDays(parseTimeHistory(past)); setError(''); }
      } catch { if (active && mine === controller) setError('The latest draws could not be loaded. Trying again shortly.'); }
      finally { clearTimeout(timeout); if (active && mine === controller && !document.hidden) timer = setTimeout(load, 60000); }
    }
    const visible = () => { if (!document.hidden) load(); };
    load();
    document.addEventListener('visibilitychange', visible);
    return () => { active = false; clearTimeout(timer); controller?.abort(); document.removeEventListener('visibilitychange', visible); };
  }, [access]);

  const rows = useMemo(() => settledDraws(draws, market).slice(-range), [draws, market, range]);
  const summary = useMemo(() => marketSummary(days, market, { days: 30 }), [days, market]);
  const luck = useMemo(() => rows.length ? marketSummary(days, market, { fromDraw: rows[0].drawId }).luckRate : null, [days, market, rows]);
  const open = MARKETS.filter(([id]) => access?.includes(id)), name = MARKETS.find(([id]) => id === market)?.[1];

  return <main className="cp-page">
    <PageBand title="Prediction analysis" text="How our picks and the numbers have done, in graphs. It uses finished draws only.">
      {rows.length > 0 && <><span>Finished draws</span><strong>{rows.length.toLocaleString()}</strong></>}</PageBand>
    <div className="cp-wrap cp-body pg">
      {denied?.status === 401 ? <SignInPanel title="Sign in to view analysis" text="Analysis is for members with a plan. Sign in to open yours." points={['Every number on a 49-ball board', 'Your markets\' win rates against luck', 'How long losing runs last']} />
        : denied ? <section className="cp-panel"><h2>{denied.status === 403 ? 'Analysis comes with a plan' : 'Analysis is unavailable right now'}</h2><p className="cp-lead" role="alert">{denied.message}</p>
          <div className="cp-call-actions">{denied.status === 403 && <a className="btn cp-btn-main" href="pricing.html">View plans</a>}<button type="button" className="btn btn-secondary" onClick={() => setRetry(n => n + 1)}>Try again</button></div></section>
        : !access ? <p className="cp-message" role="status">Loading your analysis…</p>
        : !open.length ? <section className="cp-panel"><h2>No markets in your plan yet</h2><p className="cp-lead">Analysis opens for each market in your plan.</p></section>
        : <>
          <div className="pg-range"><GameTabs items={open} value={market} onChange={setMarket} />
            <div className="cp-switch" role="group" aria-label="How many draws">{RANGES.map(([n, label]) => <button type="button" key={n} aria-pressed={range === n} onClick={() => setRange(n)}>{label}</button>)}</div></div>
          {error && <p className="cp-message" role="alert">{error}</p>}
          {!draws ? !error && <p className="cp-message" role="status">Loading finished draws…</p>
            : <PredictionGraphs rows={rows} market={market} name={name} luck={luck} daily={summary.daily} />}
          <p className="cp-note">Draws are random. A number that came out often, or stayed away, is not more or less likely in the next draw.</p>
        </>}
    </div>
  </main>;
}

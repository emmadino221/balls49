import React, { useEffect, useMemo, useState } from 'react';
import { losingRuns, rollingRate, settledDraws } from '../prediction-graphs.js';
import { RateLine } from './PredictionGraphs.jsx';
import { Ring } from './Ring.jsx';
import './prediction-insight.css';

const HISTORY_API = import.meta.env.VITE_HISTORY_API_URL || '/api/public-history';

// How one market has done lately: a win ring, its last results and its win rate as a line. Finished draws only.
export default function MarketForm({ market, name, luck, drawId }) {
  const [draws, setDraws] = useState(null), [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(`${HISTORY_API}?limit=200`, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('unavailable');
        const value = await response.json();
        if (active) { setDraws(value.predictions || []); setFailed(false); }
      } catch { if (active) setFailed(true); }
    }
    load();
    // A little after a new draw opens, the one before it is settled.
    const late = window.setTimeout(load, 12000);
    return () => { active = false; controller.abort(); window.clearTimeout(late); };
  }, [drawId]);
  const rows = useMemo(() => settledDraws(draws, market), [draws, market]);
  const played = rows.filter(r => r.outcome !== 'SKIP'), wins = played.filter(r => r.outcome === 'WIN').length;
  const line = useMemo(() => rollingRate(rows, 20), [rows]);
  if (!draws) return <p className="cp-lead" role="status">{failed ? 'Results are not available right now.' : 'Loading results…'}</p>;
  if (!played.length) return <p className="cp-lead">No finished picks yet today. This fills up after the first draws.</p>;
  const last = played.slice(-40), rate = wins / played.length;
  return <section className="pi-form pg" aria-label={`${name}: recent results`}>
    <div className="pi-form-top">
      <Ring value={rate} mark={luck} size={148} label={`Won ${Math.round(rate * 100)}% of ${played.length} picks`}><strong>{Math.round(rate * 100)}%</strong><span>won</span></Ring>
      <div><div className="pi-title"><h3>Recent results</h3><p>{wins} won and {played.length - wins} lost in the last {played.length} picks.{luck > 0 && ` Luck alone would win about ${Math.round(luck * 100)}%, the yellow mark on the ring.`} Longest losing run: {losingRuns(played).longest}.</p></div>
        <ol className="pi-strip" aria-label="Last results, oldest first">{last.map(r => <li key={r.drawId} className={`is-${r.outcome.toLowerCase()}`} title={`Draw #${r.drawId}: ${r.outcome === 'WIN' ? 'won' : 'lost'}`}><span className="sr-only">{r.outcome === 'WIN' ? 'Won' : 'Lost'}</span></li>)}</ol>
        <p className="pg-key"><span><i className="pi-won" />Won</span><span><i className="pi-lost" />Lost</span><span>Newest on the right</span></p></div>
    </div>
    {line.length > 1 && luck > 0 && <><div className="pi-title"><h3>Win rate, draw by draw</h3><p>The win rate of the last 20 picks, measured after every draw.</p></div>
      <RateLine points={line} luck={luck} label={`${name} win rate over the last 20 picks`} ends={['Older', 'Latest']} /></>}
  </section>;
}

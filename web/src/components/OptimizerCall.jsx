import React, { useEffect, useState } from 'react';

const HISTORY_API = import.meta.env.VITE_HISTORY_API_URL || '/api/public-history';
const OPTIMIZER_API = HISTORY_API.replace(/\/public-history(?:\?.*)?$/, '/public-optimizer');
const pct = value => value === null || value === undefined ? '–' : `${Math.round(value * 100)}%`;

// The AI Optimize call for one market's current prediction, with the reasons behind it.
export function OptimizerCall({ optimizer }) {
  if (!optimizer || !['PLAY', 'WAIT'].includes(optimizer.call)) return null;
  const play = optimizer.call === 'PLAY';
  return <div className="optimizer-call">
    <span className={`summary-model-badge optimizer-badge${play ? ' summary-model-enter' : ''}`} aria-label={`AI Optimize: ${play ? 'play this draw' : 'wait'}`}>AI Optimize · {optimizer.call}</span>
    <small className="optimizer-reasons">{optimizer.reasons?.length ? optimizer.reasons.join('. ') + '.' : 'No signal stands out for this draw.'}</small>
  </div>;
}

// How PLAY and WAIT draws did against luck over the last 30 days.
export function OptimizerRecord({ markets }) {
  const [board, setBoard] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch(OPTIMIZER_API, { cache: 'no-store' });
        if (!response.ok) throw new Error('unavailable');
        const value = await response.json();
        if (active) { setBoard(value); setFailed(false); }
      } catch { if (active) setFailed(true); }
    }
    load();
    const poll = window.setInterval(load, 60000);
    return () => { active = false; window.clearInterval(poll); };
  }, []);
  return <section className="content-card optimizer-record" aria-labelledby="optimizer-record-title">
    <h2 id="optimizer-record-title">AI Optimize record</h2>
    <p>AI Optimize says PLAY when the signals add up to at least one point in favour: the Summary model, the market’s recent form, the current hour’s record, and its losing run. A signal against cancels one in favour. Draws are random, so this table shows whether PLAY draws really win more often than WAIT draws and luck. Last 30 days.</p>
    {failed && !board ? <p role="status">The record is not available right now.</p> : !board ? <p role="status">Loading the record…</p> :
      <div className="optimizer-table-wrap"><table className="optimizer-table">
        <thead><tr><th scope="col">Market</th><th scope="col">PLAY draws won</th><th scope="col">WAIT draws won</th><th scope="col">Luck</th><th scope="col">Verdict</th></tr></thead>
        <tbody>{markets.map(market => {
          const row = board.markets?.[market.id];
          if (!row) return null;
          return <tr key={market.id}><th scope="row">{market.name}</th>
            <td>{pct(row.play.winRate)} <small>of {row.play.draws}</small></td>
            <td>{pct(row.wait.winRate)} <small>of {row.wait.draws}</small></td>
            <td>{pct(row.play.luckRate ?? row.wait.luckRate)}</td>
            <td>{row.verdict}</td></tr>;
        })}</tbody>
      </table></div>}
  </section>;
}

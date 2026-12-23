import React, { useEffect, useState } from 'react';
import { AgainstLine } from './HistoryGraphs.jsx';
import './prediction-graphs.css';
import './prediction-insight.css';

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

// How PLAY and WAIT draws did against luck over the last 30 days, refreshed every minute.
export function useOptimizerBoard() {
  const [board, setBoard] = useState(null), [failed, setFailed] = useState(false);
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
  const luck = market => { const row = board?.markets?.[market]; return row?.play.luckRate ?? row?.wait.luckRate ?? null; };
  return { board, failed, luck };
}

// A win rate as "out of 100 draws". Yellow squares are wins above luck, outlined ones are wins missing.
function Hundred({ kind, side, luck }) {
  const name = kind === 'play' ? 'PLAY draws' : 'WAIT draws';
  if (!side?.draws) return <div className="pi-board"><div className="pi-title"><h3>{name}</h3><p>None finished yet.</p></div></div>;
  const won = Math.round(side.winRate * 100), usual = Math.round((side.luckRate ?? luck ?? side.winRate) * 100);
  return <div className="pi-board"><div className="pi-hundred" role="img" aria-label={`${name}: ${won} of 100 won. Luck gives ${usual}.`}>{Array.from({ length: 100 }, (_, i) =>
    <i key={i} className={i < won ? i < usual ? 'is-won' : 'is-extra' : i < usual ? 'is-short' : ''} />)}</div>
    <div className="pi-title"><h3>{name}</h3><strong className="pi-big">{pct(side.winRate)}</strong><p>won {side.wins.toLocaleString()} of {side.draws.toLocaleString()}. Luck gives {usual}%.</p></div></div>;
}

export function OptimizerRecord({ markets, active, record }) {
  const { board, failed } = record, row = board?.markets?.[active], name = markets.find(m => m.id === active)?.name;
  const bar = (kind, side) => side.draws && side.luckRate !== null ? { kind, gap: side.winRate - side.luckRate, chance: 1.96 * Math.sqrt(side.luckRate * (1 - side.luckRate) / side.draws) } : null;
  const rows = markets.map(m => ({ name: m.name, bars: board?.markets?.[m.id] ? [bar('play', board.markets[m.id].play), bar('wait', board.markets[m.id].wait)].filter(Boolean) : [] })).filter(r => r.bars.length);
  return <section className="content-card optimizer-record pi-optimizer pg" aria-labelledby="optimizer-record-title">
    <div className="pi-title"><h2 id="optimizer-record-title">AI Optimize record: {name}</h2><p>AI Optimize says PLAY when its signals agree. If it works, PLAY draws should win more often than WAIT draws and luck. This is every draw of the last 30 days.</p></div>
    {!board ? <p role="status">{failed ? 'The record is not available right now.' : 'Loading the record…'}</p> : <>
      {row ? <><div className="pi-boards"><Hundred kind="play" side={row.play} luck={row.wait.luckRate} /><Hundred kind="wait" side={row.wait} luck={row.play.luckRate} /></div>
        <p className="pg-key"><span><i className="is-hundred-won" />Won, out of 100</span><span><i className="is-hundred-extra" />Won above luck</span><span><i className="is-hundred-short" />Short of luck</span></p>
        <p className="pi-verdict">{row.verdict}.</p></> : <p>No record for this game yet.</p>}
      {rows.length > 0 && <div><div className="pi-title"><h3>All games against luck</h3><p>A bar to the right did better than luck, to the left did worse. Inside the soft band, the difference is no more than chance usually gives.</p></div><AgainstLine rows={rows} middle="Luck" /></div>}</>}
  </section>;
}

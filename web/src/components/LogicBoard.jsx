import React, { useEffect, useState } from 'react';
import { MARKETS } from '../market-dashboard.js';
import { apiRequest } from '../auth.js';
import { useDrawClock } from '../draw-clock.js';
import Skip49 from './Skip49.jsx';
import './market-dashboard.css';
import './logic-board.css';

const ballColour = n => n === 49 ? 'yellow' : n % 3 === 1 ? 'red' : n % 3 === 2 ? 'blue' : 'green';
const Colour = ({ c }) => <span className={`ld-colour is-${c}`}><i />{c}</span>;
const NUMBERS = ['betzero', 'betzeroSingle', 'bet49'];
const GOAL = {
  betzero: 'Wins when none of its 4 numbers come out', betzeroSingle: 'Wins when its number does not come out',
  bet49: 'Wins when its number comes out (4 numbers: when at least one does)', rainbow: 'Wins when 2 or more balls have its colour',
  totalColor1: 'Wins when its colour wins the draw', totalColor: 'Wins unless the result it leaves out comes', hilo: 'Wins when the total lands on its side',
};
const MARK = { W: ['win', 'won'], L: ['loss', 'lost'], '-': ['skip', 'no pick'] };

function LogicPick({ market, pick, skip }) {
  if (!pick && skip === '49') return <Skip49 />;
  if (!pick) return <span className="md-muted">No pick this draw</span>;
  if (NUMBERS.includes(market)) return <span className="ld-balls">{pick.map(n => <span key={n} className={`ball-number ball-${ballColour(n)}`}>{n}</span>)}</span>;
  if (market === 'totalColor') return <span className="ld-colours">{(pick.length === 3 ? pick : [...pick, 'black']).map(c => <Colour key={c} c={c} />)}</span>;
  if (market === 'hilo') return <strong>{pick === 'HIGH' ? 'High' : 'Low'}</strong>;
  return <Colour c={pick} />;
}

function Logic({ market, l, draws, ready }) {
  const wins = l.bets - l.losses, rate = l.bets ? Math.round(1000 * wins / l.bets) / 10 : null;
  return <li className={`lb-logic${l.live ? ' is-live' : ''}`}>
    <div className="lb-name"><b>{l.short}</b><small>{l.long}</small>{l.live && <span className="lb-live">Live prediction uses this now</span>}</div>
    <div className="lb-pick"><small>Next pick</small>{ready ? <LogicPick market={market} pick={l.pick} skip={l.skip} /> : <span className="md-muted">Waiting for the bot…</span>}</div>
    <div className="lb-rate"><small>Win rate</small><strong>{rate === null ? '–' : `${rate}%`}</strong><small>luck {Math.round(l.luck * 1000) / 10}%</small></div>
    <div className="lb-count"><small>{l.bets.toLocaleString('en-GB')} draws</small><span><b className="stay-w">{wins.toLocaleString('en-GB')} won</b> <b className="stay-l">{l.losses.toLocaleString('en-GB')} lost</b></span></div>
    <div className="lb-runs"><span>Losing run <b>{l.run}</b>, longest <b>{l.longest}</b></span><span>Winning run <b>{l.winRun}</b>, longest <b>{l.longestWin}</b></span></div>
    <div className="lb-recent" role="img" aria-label={`Latest results, oldest first: ${[...l.recent].map(x => MARK[x][1]).join(', ') || 'none yet'}`}>
      {[...l.recent].map((x, i) => <span key={draws[i]} className={`is-${MARK[x][0]}`} title={`Draw #${draws[i]}: ${MARK[x][1]}`}>{x === '-' ? '–' : x}</span>)}
    </div>
  </li>;
}

// Owner only: every logic's own pick and record, for every draw, apart from the live predictions.
export default function LogicBoard({ refresh = 0 }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [market, setMarket] = useState('all');
  // Once the clock moves on, the picks on screen are for the closed draw: look often for the new ones.
  const openDraw = useDrawClock()?.drawId || 0;
  const ready = !!data?.ready && !(openDraw > data.drawId), every = ready ? 10000 : 2500;
  useEffect(() => {
    let disposed = false, timer;
    async function load() {
      try { const body = await apiRequest('/admin/logic-statistics'); 
        // Between draws the bot has no prediction for a few seconds: keep the last board on screen.
        if (!disposed) { setData(old => body.markets || !old ? body : old); setError(''); } }
      catch (e) { if (!disposed) setError(e.status === 401 ? 'Sign in through Owner Tools to see the logics.' : 'Could not load the logics. Trying again shortly.'); }
      finally { if (!disposed) timer = setTimeout(load, every); }
    }
    load();
    return () => { disposed = true; clearTimeout(timer); };
  }, [refresh, every]);

  const shown = MARKETS.filter(([id]) => (market === 'all' || market === id) && data?.markets?.[id]?.length);
  return <section className="md lb" aria-labelledby="lb-title">
    <div className="md-head">
      <div><h2 id="lb-title">Every logic, on its own</h2>
        <p>Each logic picks for every draw and keeps its own wins and losses, whether or not the live prediction is using it. To play one, choose it under Logics to Play in the extension.{data?.since ? ` Counted since draw #${data.since} and always adding up: the totals never reset.` : ''}</p></div>
      <label className="lr-select">Market <select value={market} onChange={e => setMarket(e.target.value)}>
        <option value="all">All markets</option>{MARKETS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
    </div>
    {error && <p className="md-error" role="alert">{error}</p>}
    {!data && !error && <p className="md-empty">Loading the logics…</p>}
    {data && !data.markets && <p className="md-empty">The bot has not sent the logic records yet. They appear after its next prediction once the bot is updated.</p>}
    {shown.map(([id, name]) => <div className="lb-market" key={id}>
      <div className="lb-title"><h3>{name}</h3><span>{GOAL[id]}</span></div>
      <ul>{data.markets[id].map(l => <Logic key={l.rule} market={id} l={l} draws={data.draws} ready={ready} />)}</ul>
    </div>)}
    {shown.length > 0 && <p>"Luck" is how often that kind of pick wins by chance. Draws are random, so every logic drifts towards it, and a good run so far does not make the next pick more likely to win. BetZero Fast, Slow and Bet49 4 numbers were followed first, so they can show more draws than the rest, and Learning and Highest were added last. Learning is each game's practice prediction on the Analysis pages, and Highest is BetZero's second one, the four highest.</p>}
  </section>;
}

import React, { useEffect, useState } from 'react';
import { ballColor } from '../prediction-graphs.js';
import { TEAM_NAMES, teamInfo } from '../virtual-teams.js';
import './assistant-tips.css';

// The assistant's tip cards: each draw's pick as the game's own balls on a floodlit stage, with the
// PLAY / WAIT call and the losing streaks.
const COLOURS = ['red', 'blue', 'green', 'yellow'];
const cap = text => text.charAt(0).toUpperCase() + text.slice(1);
export const isColour = text => COLOURS.includes(String(text).toLowerCase());
export const PickBall = ({ number, small }) => <span className={`ball-number ball-${ballColor(Number(number))}${small ? ' is-small' : ''}`}>{number}</span>;
export const ColourBall = ({ colour, small }) => <span className={`ball-number ball-${String(colour).toLowerCase()}${small ? ' is-small' : ''}`} aria-hidden="true" />;

const CAPTIONS = {
  betzero: 'None of these should be drawn', betzeroSingle: 'This number should not be drawn', bet49: 'Bet49 numbers',
  rainbow: 'Rainbow colour', totalColor: 'One of these should win', totalColor1: 'Winning colour'
};

// pick: { numbers }, { colours, not } or { side }, as the server sends it.
function Pick({ market, pick }) {
  if (pick.numbers) return <div className="tip-pick">
    <div className="tip-balls">{pick.numbers.map(n => <PickBall key={n} number={n} />)}</div>
    <p className="tip-caption">{market === 'bet49' && pick.numbers.length === 1 ? 'Bet49 number' : CAPTIONS[market]}</p>
  </div>;
  if (pick.colours) return <div className="tip-pick">
    <div className="tip-balls">{pick.colours.map(c => <span className="tip-colour" key={c}>
      {isColour(c) ? <ColourBall colour={c} /> : <span className="ball-number tip-no-colour" aria-hidden="true">–</span>}<b>{isColour(c) ? cap(c) : 'No winner'}</b></span>)}</div>
    <p className="tip-caption">{CAPTIONS[market]}{pick.not ? `, not ${pick.not}` : ''}</p>
  </div>;
  const high = pick.side === 'HIGH';
  return <div className="tip-pick">
    <p className="tip-side"><svg viewBox="0 0 24 24" aria-hidden="true"><path d={high ? 'M12 4l8 9h-5v7H9v-7H4z' : 'M12 20l-8-9h5V4h6v7h5z'} /></svg>{pick.side}</p>
  </div>;
}

const Call = ({ call }) => <span className={`tip-call is-${call === 'PLAY' ? 'play' : 'wait'}`}>{call}</span>;

function Countdown({ until }) {
  const [now, setNow] = useState(Date.now);
  const over = !until || now >= until;
  useEffect(() => {
    if (over) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [over]);
  if (over) return null;
  const left = Math.ceil((until - now) / 1000);
  return <span className="tip-clock" aria-hidden="true">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} left</span>;
}

function Streak({ streak }) {
  const { now, usual, bad, worst } = streak;
  const cells = [['Losses now', now], ['Usual', usual], ['Be ready for', bad], ['Worst seen', worst]].filter(([, value]) => value !== null && value !== undefined);
  return <div className="tip-streak">
    <p>Losses in a row</p>
    <dl>{cells.map(([label, value], i) => <div key={label} className={i === 0 && usual && now >= usual ? 'is-high' : undefined}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  </div>;
}

function TipGame({ tip, compact }) {
  // Tips saved in the tab before this version have the pick as text only.
  const noPick = !tip.play || /^No pick/.test(tip.play);
  return <>
    {!tip.inPlan ? <p className="tip-note">The live pick for this game comes with a plan that includes it.</p>
      : tip.pick ? <Pick market={tip.market} pick={tip.pick} />
      : !noPick ? <p className="tip-text">{tip.play}</p>
      : tip.skip === '49' ? <p className="tip-note">Skipped because of 49: it came out in the last draw.</p>
      : tip.market ? <p className="tip-note">No pick for this game this draw.</p> : null}
    {tip.why.slice(0, compact ? 1 : 2).filter(reason => !/^no pick/i.test(reason)).map(reason => <p key={reason} className="tip-why">{cap(reason)}</p>)}
    {tip.streak && <Streak streak={tip.streak} />}
  </>;
}

// One card per draw: one section per picked game (or the best game for All games).
export function TipCard({ draw, tips, tip, extension, until, fresh }) {
  const list = tips || [tip], ext = extension ?? tip?.extension, several = list.length > 1;
  return <article className={`tip-card${fresh ? ' is-fresh' : ''}${several ? ' is-several' : ''}`} role="status">
    <p className="tip-draw"><span>Draw #{draw}</span><Countdown until={until} /></p>
    {list.map(item => <section key={item.market || item.name}>
      <header><h3>{item.name}</h3>{item.inPlan !== false && <Call call={item.call} />}</header>
      <TipGame tip={item} compact={several} />
    </section>)}
    {ext && <div className="tip-extension">
      <p>{ext.plays.length ? <>Your extension plays <strong>{ext.plays.join(' + ')}</strong> this draw</> : 'Your extension skips this draw'}</p>
      {ext.resting?.map(rest => rest.stopped ? <p key={rest.name}><strong>{rest.name} has stopped</strong> after its losses. It waits for a win, then for {rest.losses} new {rest.losses === 1 ? 'loss' : 'losses in a row'}.</p> : rest.wins ? <p key={rest.name}><strong>{rest.name} is waiting</strong> for {rest.wins} {rest.wins === 1 ? 'win' : 'wins in a row'} ({rest.won} so far).</p> : rest.losses ? <p key={rest.name}><strong>{rest.name} is waiting</strong> for {rest.losses} {rest.losses === 1 ? 'loss' : 'losses in a row'} ({rest.lost} so far).</p> : <p key={rest.name}><strong>{rest.name} is paused</strong> after {rest.lost} {rest.lost === 1 ? 'loss' : 'losses'} in a row ({rest.warning ? 'losing streak warning' : `usual ${rest.usual}`}). It bets again after a win.</p>)}
    </div>}
  </article>;
}

// A Virtual Football tip for a new round: the site's published picks for the member's markets, a
// PLAY / WAIT where a rule exists (every market but NG), and each market's record.
const percent = rate => rate === null || rate === undefined ? '–' : `${Math.round(rate * 100)}%`;
const teamOf = text => { const name = String(text || '').trim(); return teamInfo(Object.keys(TEAM_NAMES).find(code => TEAM_NAMES[code] === name) || name); };
const Team = ({ team }) => <span className="tip-team">{team.crest ? <img src={team.crest} alt="" /> : <i aria-hidden="true">{team.name.slice(0, 1)}</i>}<b>{team.name}</b></span>;
function Match({ pick: p }) {
  const [home, away] = p.match.split(' v ').map(teamOf);
  return <div className="tip-match">
    {away ? <div className="tip-teams"><Team team={home} /><span>v</span><Team team={away} /></div> : <p className="tip-text">{p.match}</p>}
    <p className="tip-football-pick"><strong>{p.pick}</strong>{p.call && <Call call={p.call} />}</p>
    {(p.odds || (!p.call && p.confidence !== null)) && <p className="tip-caption">{[p.odds && `Odds ${p.odds.toFixed(2)}`, !p.call && p.confidence !== null && `${p.confidence}% confidence`].filter(Boolean).join(', ')}</p>}
    {p.call && p.why && <p className="tip-why">{cap(p.why)}</p>}
  </div>;
}
export function FootballTipCard({ football, fresh }) {
  const { week, picks, record, markets } = football;
  return <article className={`tip-card is-football${fresh ? ' is-fresh' : ''}`} role="status">
    <p className="tip-draw"><span>Virtual Football, {week}</span></p>
    {!picks.length && <p className="tip-note">No {markets?.length ? markets.join(' / ') : ''} pick this round. I'll show the next one when it comes out.</p>}
    {[...new Set(picks.map(p => p.market))].map(market => {
      const list = picks.filter(p => p.market === market), r = record?.[market];
      return <section key={market}>
        <header><h3>{market}</h3></header>
        {list.map(p => <Match key={p.match} pick={p} />)}
        {[...new Set(list.filter(p => !p.call && p.why).map(p => p.why))].map(why => <p key={why} className="tip-why">{cap(why)}</p>)}
        {r?.rounds ? <div className="tip-streak"><p>{r.rounds} rounds so far</p><dl><div><dt>Won</dt><dd>{percent(r.winRate)}</dd></div><div><dt>Losses now</dt><dd>{r.now}</dd></div><div><dt>Worst seen</dt><dd>{r.worst}</dd></div></dl></div>
          : <p className="tip-note">No settled rounds yet.</p>}
      </section>;
    })}
    <p className="tip-foot">Site model picks, not guaranteed.</p>
  </article>;
}

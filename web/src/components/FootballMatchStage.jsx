import React, { useEffect, useState } from 'react';
import TeamCrest from './TeamCrest';
import { bestPick, publishedPicks } from '../football-picks';

const MARKETS = [['result', 'Win or draw'], ['goals', 'Goals'], ['btts', 'Both teams score']];
const kickoffText = value => new Date(value).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function clock(milliseconds) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor(seconds % 86400 / 3600), minutes = Math.floor(seconds % 3600 / 60), rest = seconds % 60;
  return `${days ? `${days}d ` : ''}${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

// Averages over the team's recent matches sent with the fixture (at most ten).
function summarise(games) {
  if (!games?.length) return null;
  const count = games.length;
  return {
    count,
    scored: games.reduce((sum, game) => sum + game.scored, 0) / count,
    conceded: games.reduce((sum, game) => sum + game.conceded, 0) / count,
    over: games.filter(game => game.scored + game.conceded >= 3).length / count * 100,
    both: games.filter(game => game.scored > 0 && game.conceded > 0).length / count * 100,
  };
}

function FormChips({ games }) {
  const recent = (games || []).slice(0, 5).reverse();
  if (!recent.length) return null;
  return <span className="rfx-form" role="img" aria-label={`Last ${recent.length} results, oldest first: ${recent.map(game => game.result).join(' ')}`}>
    {recent.map(game => <i key={game.kickoff} className={`rfx-form-${game.result.toLowerCase()}`}>{game.result}</i>)}
  </span>;
}

function Bars({ title, options, pick }) {
  return <div className="rfx-bars">
    <h4>{title}</h4>
    {options.map(([key, label, value]) => {
      const bounded = Math.max(0, Math.min(100, value));
      return <div className={`rfx-bar${key === pick ? ' is-pick' : ''}`} key={key}>
        <span>{label}</span>
        <div className="rfx-bar-track" role="meter" aria-label={`${label} estimate`} aria-valuemin="0" aria-valuemax="100" aria-valuenow={bounded}><i style={{ width: `${bounded}%` }} /></div>
        <strong>{value}%</strong>
      </div>;
    })}
  </div>;
}

function CompareRow({ label, home, away, format, lowerIsBetter }) {
  const known = home !== null && away !== null;
  const homeLeads = known && (lowerIsBetter ? home < away : home > away);
  const awayLeads = known && (lowerIsBetter ? away < home : away > home);
  return <div className="rfx-compare-row">
    <b className={homeLeads ? 'is-leading' : ''}>{home === null ? '—' : format(home)}</b>
    <span>{label}</span>
    <b className={awayLeads ? 'is-leading' : ''}>{away === null ? '—' : format(away)}</b>
  </div>;
}

function FormList({ id, name, games }) {
  const recent = (games || []).slice(0, 5);
  return <div className="rfx-formlist">
    <h4><TeamCrest id={id} name={name} size="sm" />{name}</h4>
    {recent.length
      ? <ul>{recent.map(game => <li key={game.kickoff}>
          <i className={`rfx-form-${game.result.toLowerCase()}`}>{game.result}</i>
          <span className="rfx-formlist-venue">{game.atHome ? 'vs' : 'at'}</span>
          <TeamCrest id={game.opponentId} name={game.opponent} size="sm" />
          <span className="rfx-formlist-name">{game.opponent}</span>
          <b>{game.atHome ? `${game.scored} – ${game.conceded}` : `${game.conceded} – ${game.scored}`}</b>
        </li>)}</ul>
      : <p>No finished matches loaded for this team yet.</p>}
  </div>;
}

// head: the page title and competition tabs, shown at the top of the green band.
// children come before the analysis, after after it.
export default function FootballMatchStage({ matches, stale, leagueName, head, children, after }) {
  const [selected, setSelected] = useState(null), [market, setMarket] = useState('result'), [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const index = Math.max(0, matches.findIndex(m => m.id === selected));
  const match = matches[index];
  if (!match) return <>
    <section className="fb-band"><div className="page-container">{head}</div></section>
    <div className="page-wrap fb-body"><section className="football-stage-empty"><h2>No upcoming fixtures</h2><p>There are no loaded matches for this league in the next seven days. Choose another league or check again later.</p></section>{children}{after}</div>
  </>;
  const prediction = match.prediction;
  const started = Date.parse(match.kickoff) <= now;
  const active = prediction && prediction.outcome === 'PENDING' && !started && ['SCHEDULED', 'TIMED'].includes(match.status);
  const pick = active ? publishedPicks(prediction, match.home, match.away).find(row => row.key === market) : null;
  const probability = pick?.probability, available = Number.isFinite(probability);
  // How picks at each level did in scripts/football-backtest.js (two past seasons the model was not tuned on).
  const tested = !available || prediction.model !== 'team-strength-v1' ? null
    : market === 'result' ? (probability >= 80 ? 'Strong pick: in our test on past seasons, picks this sure came in about 87 times in 100.'
      : 'In our test on past seasons, win-or-draw picks at this level came in about 3 times in 4.')
      : market === 'goals' ? (probability >= 80 ? 'Strong pick: in our test on past seasons, picks this sure came in about 82 times in 100.'
        : 'In our test on past seasons, goals picks at this level came in about 3 times in 4.')
        : 'The likelier side of this market. In our test on past seasons, these picks were right a little over half the time.';
  const noPick = started ? 'Kickoff reached. Check Results for settlement.' : prediction?.outcome === 'VOID'
    ? 'Saved pick voided after a fixture change.' : !['SCHEDULED', 'TIMED'].includes(match.status)
      ? 'This fixture is not currently scheduled for play.' : active
        ? 'This market was not included in the original saved prediction.' : 'Not enough recent results, or no prediction saved before the cutoff.';
  const homeForm = summarise(match.form?.home), awayForm = summarise(match.form?.away);
  const hasForm = !!(homeForm || awayForm);
  const oneDecimal = value => value.toFixed(1), whole = value => `${Math.round(value)}%`;

  const chances = prediction?.probabilities;
  const sides = [['HOME', match.home], ['DRAW', 'Draw'], ['AWAY', match.away]];
  const covered = { '1X': ['HOME', 'DRAW'], X2: ['DRAW', 'AWAY'] }[prediction?.safe?.result?.pick] || [prediction?.pick];
  const hasChances = active && sides.every(([side]) => Number.isFinite(chances?.[side]));

  return <>
    <section className="fb-band" aria-label="Football match prediction">
      <div className="page-container">
        {head}
        <article className="fb-spotlight">
          <header className="fb-spotlight-top">
            <span>{kickoffText(match.kickoff)} · {leagueName}</span>
            <span className={`rfx-state${started ? ' is-started' : ''}`}><i aria-hidden="true" />{started ? 'In progress' : 'Pre-match'}</span>
          </header>
          {stale && <p className="rfx-notice" role="status">Data may be out of date. The countdown uses the last known kickoff.</p>}
          <div className="fb-matchup">
            <div className="fb-team"><TeamCrest id={match.homeId} name={match.home} size="xl" /><h2>{match.home}</h2><FormChips games={match.form?.home} /></div>
            <div className="fb-center"><span>{started ? 'Match status' : 'Kick-off in'}</span><strong>{started ? 'Started' : clock(Date.parse(match.kickoff) - now)}</strong></div>
            <div className="fb-team"><TeamCrest id={match.awayId} name={match.away} size="xl" /><h2>{match.away}</h2><FormChips games={match.form?.away} /></div>
          </div>
          {hasChances && <div className="fb-chances">
            <div className="fb-chance-bar" aria-hidden="true">{sides.map(([side]) => <i key={side} className={`is-${side.toLowerCase()}${covered.includes(side) ? ' is-pick' : ''}`} style={{ flexGrow: chances[side] }} />)}</div>
            <ul>{sides.map(([side, name]) => <li key={side} className={covered.includes(side) ? 'is-pick' : ''}><b>{Math.round(chances[side])}%</b>{side === 'DRAW' ? name : `${name} win`}</li>)}</ul>
          </div>}
          <div className="fb-pick">
            <div className="fb-markets" role="group" aria-label="Prediction market">{MARKETS.map(([id, name]) => <button type="button" key={id} aria-pressed={market === id} onClick={() => setMarket(id)}>{name}</button>)}</div>
            {available
              ? <div className="fb-pick-row"><div><small>Our pick</small><strong>{pick.label}</strong>
                  {tested && <span>{tested}</span>}</div>
                  <em aria-label={`Model estimate ${probability} percent`}>{Math.round(probability)}%</em></div>
              : <div className="fb-pick-row"><div><small>{started ? 'Started' : 'No pick'}</small><span>{noPick}</span></div></div>}
          </div>
        </article>
        {matches.length > 1 && <div className="fb-strip" role="group" aria-label={`Upcoming fixtures, ${matches.length} matches`}>
          {matches.map(m => {
            const best = bestPick(m.prediction, m.home, m.away);
            return <button type="button" key={m.id} aria-pressed={m.id === match.id} onClick={() => setSelected(m.id)}>
              <span className="fb-strip-time">{kickoffText(m.kickoff)}</span>
              <span className="fb-strip-team"><TeamCrest id={m.homeId} name={m.home} size="sm" />{m.home}</span>
              <span className="fb-strip-team"><TeamCrest id={m.awayId} name={m.away} size="sm" />{m.away}</span>
              <span className="fb-strip-pick">{best ? <>{best.label} <b>{Math.round(best.probability)}%</b></> : 'No pick'}</span>
            </button>;
          })}
        </div>}
      </div>
    </section>

    <div className="page-wrap fb-body">
      {children}
      {(active || hasForm) && <div className="rfx-analysis">
        {active && <section className="rfx-block">
          <h3>Model estimates</h3>
          <Bars title="Match result" pick={prediction.pick} options={[['HOME', match.home, prediction.probabilities.HOME], ['DRAW', 'Draw', prediction.probabilities.DRAW], ['AWAY', match.away, prediction.probabilities.AWAY]]} />
          {prediction.markets?.goals25 && <Bars title="Goals 2.5" pick={prediction.markets.goals25.pick} options={[['OVER', 'Over', prediction.markets.goals25.probabilities.OVER], ['UNDER', 'Under', prediction.markets.goals25.probabilities.UNDER]]} />}
          {prediction.markets?.btts && <Bars title="Both teams score" pick={prediction.markets.btts.pick} options={[['YES', 'Yes', prediction.markets.btts.probabilities.YES], ['NO', 'No', prediction.markets.btts.probabilities.NO]]} />}
        </section>}
        {hasForm && <section className="rfx-block">
          <h3>Recent matches compared</h3>
          <div className="rfx-compare-head"><TeamCrest id={match.homeId} name={match.home} size="sm" /><small>Last {Math.max(homeForm?.count || 0, awayForm?.count || 0)} league matches</small><TeamCrest id={match.awayId} name={match.away} size="sm" /></div>
          <CompareRow label="Goals scored per match" home={homeForm?.scored ?? null} away={awayForm?.scored ?? null} format={oneDecimal} />
          <CompareRow label="Goals conceded per match" home={homeForm?.conceded ?? null} away={awayForm?.conceded ?? null} format={oneDecimal} lowerIsBetter />
          <CompareRow label="Matches with 3+ goals" home={homeForm?.over ?? null} away={awayForm?.over ?? null} format={whole} />
          <CompareRow label="Matches where both scored" home={homeForm?.both ?? null} away={awayForm?.both ?? null} format={whole} />
        </section>}
        {hasForm && <section className="rfx-block">
          <h3>Last five matches</h3>
          <FormList id={match.homeId} name={match.home} games={match.form?.home} />
          <FormList id={match.awayId} name={match.away} games={match.form?.away} />
        </section>}
      </div>}
      <p className="rfx-caption">{active && <>{prediction.explanation} Saved {new Date(prediction.generatedAt).toLocaleString()} and not changed afterwards. </>}90 minutes plus stoppage time. Estimates are experimental, not bookmaker odds or guarantees.</p>
      {after}
    </div>
  </>;
}

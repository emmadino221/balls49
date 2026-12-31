import React, { useEffect, useState } from 'react';
import TeamBall from './TeamBall';
import { bestPick, clock, tipOff, totalLabel, winnerLabel } from '../basketball-picks';

const average = (games, value) => (games?.length ? games.reduce((sum, game) => sum + value(game), 0) / games.length : null);

function FormChips({ games }) {
  const recent = (games || []).slice(0, 5).reverse();
  if (!recent.length) return null;
  return <span className="rfx-form" role="img" aria-label={`Last ${recent.length} results, oldest first: ${recent.map(game => game.result).join(' ')}`}>
    {recent.map(game => <i key={game.kickoff} className={`rfx-form-${game.result.toLowerCase()}`}>{game.result}</i>)}
  </span>;
}

function CompareRow({ label, home, away, lowerIsBetter, plain }) {
  const known = home !== null && away !== null && !plain;
  const show = value => (value === null ? '—' : Number.isInteger(value) ? value : value.toFixed(1));
  return <div className="rfx-compare-row">
    <b className={known && (lowerIsBetter ? home < away : home > away) ? 'is-leading' : ''}>{show(home)}</b>
    <span>{label}</span>
    <b className={known && (lowerIsBetter ? away < home : away > home) ? 'is-leading' : ''}>{show(away)}</b>
  </div>;
}

function FormList({ short, name, games }) {
  const recent = (games || []).slice(0, 5);
  return <div className="rfx-formlist">
    <h4><TeamBall short={short} name={name} size="sm" />{name}</h4>
    {recent.length
      ? <ul>{recent.map(game => <li key={game.kickoff}>
          <i className={`rfx-form-${game.result.toLowerCase()}`}>{game.result}</i>
          <span className="rfx-formlist-venue">{game.atHome ? 'vs' : 'at'}</span>
          <TeamBall short={game.opponentShort} name={game.opponent} size="sm" />
          <span className="rfx-formlist-name">{game.opponent}</span>
          <b>{game.scored} – {game.conceded}</b>
        </li>)}</ul>
      : <p>No finished games loaded for this team yet.</p>}
  </div>;
}

// How picks at each level did in scripts/basketball-backtest.js, on seasons the settings were not chosen on.
const winnerTest = probability => (probability >= 80 ? 'Strong pick: in our test on past seasons, picks this sure won about 84 times in 100.'
  : probability >= 70 ? 'In our test on past seasons, picks at this level won about 3 times in 4.'
    : probability >= 60 ? 'In our test on past seasons, picks at this level won about 2 times in 3.'
      : 'A close game: in our test on past seasons, picks at this level won a little over half the time.');

export default function BasketballStage({ games, stale, leagueName, league, head, children, after }) {
  const [selected, setSelected] = useState(null), [market, setMarket] = useState('winner'), [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  // Open on the next game to start, not on one already being played.
  const game = games.find(g => g.id === selected) || games.find(g => Date.parse(g.kickoff) > now) || games[0];
  if (!game) return <>
    <section className="fb-band bk-band"><div className="page-container">{head}</div></section>
    <div className="page-wrap fb-body">{children || <section className="football-stage-empty"><h2>No games in the next three days</h2><p>New games appear here as they come up. Check Results for the ones already played.</p></section>}{after}</div>
  </>;
  const p = game.prediction, started = Date.parse(game.kickoff) <= now || game.status !== 'SCHEDULED';
  const shown = p && p.outcome === 'PENDING', homeForm = game.form?.home, awayForm = game.form?.away;
  // The surer side is rounded and the other gets the rest, so the two always make 100.
  const homeWhole = shown ? (p.winner.pick === 'HOME' ? Math.round(p.winner.probability) : 100 - Math.round(p.winner.probability)) : null;
  const chances = shown ? [['HOME', game.home, homeWhole], ['AWAY', game.away, 100 - homeWhole]] : null;
  const pick = shown ? (market === 'winner' ? { label: winnerLabel(p), ...p.winner, tested: league === 'NBA' ? winnerTest(p.winner.probability) : null }
    : { label: totalLabel(p), ...p.total,
        tested: `We expect about ${p.expected.total} points. The line is set ${p.total.pick === 'OVER' ? 'below' : 'above'} that to leave room.${league === 'NBA' ? ' In our test on past seasons, these picks came in about 3 times in 4.' : ''}` }) : null;
  const noPick = p?.outcome === 'VOID' ? 'The game was moved or called off, so our pick does not count.'
    : started ? 'This game started before a pick was saved.' : 'Our pick is saved about a day and a half before the game, once the teams\' latest results are in.';
  return <>
    <section className="fb-band bk-band" aria-label="Basketball game prediction">
      <div className="page-container">
        {head}
        <article className="fb-spotlight">
          <header className="fb-spotlight-top">
            <span>{tipOff(game.kickoff)} · {leagueName}</span>
            <span className={`rfx-state${started ? ' is-started' : ''}`}><i aria-hidden="true" />{started ? 'Started' : 'Not started'}</span>
          </header>
          {stale && <p className="rfx-notice" role="status">These details may be out of date.</p>}
          <div className="fb-matchup">
            <div className="fb-team"><TeamBall short={game.homeShort} name={game.home} size="xl" /><h2>{game.home}</h2><small className="bk-side">Home</small><FormChips games={homeForm} /></div>
            <div className="fb-center"><span>{started ? 'Game' : 'Starts in'}</span><strong>{started ? 'Started' : clock(Date.parse(game.kickoff) - now)}</strong>
              {shown && <div className="bk-expected"><small>Score we expect</small><b>{p.expected.home} – {p.expected.away}</b></div>}</div>
            <div className="fb-team"><TeamBall short={game.awayShort} name={game.away} size="xl" /><h2>{game.away}</h2><small className="bk-side">Away</small><FormChips games={awayForm} /></div>
          </div>
          {chances && <div className="fb-chances bk-chances">
            <div className="fb-chance-bar" aria-hidden="true">{chances.map(([side, , value]) => <i key={side} className={p.winner.pick === side ? 'is-pick' : ''} style={{ flexGrow: value }} />)}</div>
            <ul>{chances.map(([side, name, value]) => <li key={side} className={p.winner.pick === side ? 'is-pick' : ''}><b>{value}%</b>{name} win</li>)}</ul>
          </div>}
          <div className="fb-pick">
            <div className="fb-markets" role="group" aria-label="Prediction type">{[['winner', 'Straight win'], ['total', 'Over / under']].map(([id, name]) => <button type="button" key={id} aria-pressed={market === id} onClick={() => setMarket(id)}>{name}</button>)}</div>
            {pick
              ? <div className="fb-pick-row"><div><small>Our pick</small><strong>{pick.label}</strong>{pick.tested && <span>{pick.tested}</span>}</div>
                  <em aria-label={`Our estimate ${pick.probability} percent`}>{Math.round(pick.probability)}%</em></div>
              : <div className="fb-pick-row"><div><small>No pick</small><span>{noPick}</span></div></div>}
          </div>
        </article>
        {games.length > 1 && <div className="fb-strip" role="group" aria-label={`Upcoming games, ${games.length}`}>
          {games.map(g => {
            const best = bestPick(g.prediction);
            return <button type="button" key={g.id} aria-pressed={g.id === game.id} onClick={() => setSelected(g.id)}>
              <span className="fb-strip-time">{Date.parse(g.kickoff) <= now ? 'Started' : tipOff(g.kickoff)}</span>
              <span className="fb-strip-team"><TeamBall short={g.homeShort} name={g.home} size="sm" /><i>{g.homeNick}</i></span>
              <span className="fb-strip-team"><TeamBall short={g.awayShort} name={g.away} size="sm" /><i>{g.awayNick}</i></span>
              <span className="fb-strip-pick">{best ? <>{best.label} <b>{Math.round(best.probability)}%</b></> : 'Pick comes later'}</span>
            </button>;
          })}
        </div>}
      </div>
    </section>
    <div className="page-wrap fb-body">
      {children}
      <div className="rfx-analysis bk-analysis">
        {shown && <section className="rfx-block">
          <h3>Over or under at other lines</h3>
          <p className="bk-lines-help">We expect about <b>{p.expected.total}</b> points in total. Find the line you see elsewhere and compare.</p>
          <table className="bk-lines"><thead><tr><th scope="col">Line</th><th scope="col">Over</th><th scope="col">Under</th></tr></thead>
            <tbody>{p.lines.map(row => <tr key={row.line}><th scope="row">{row.line}</th>
              {[Math.round(row.over), 100 - Math.round(row.over)].map((value, index) => <td key={index} className={value > 50 ? 'is-likelier' : ''}>{value}%</td>)}</tr>)}</tbody></table>
        </section>}
        {(homeForm?.length || awayForm?.length) ? <section className="rfx-block">
          <h3>Recent games compared</h3>
          <div className="rfx-compare-head"><TeamBall short={game.homeShort} name={game.home} size="sm" /><small>Last {Math.max(homeForm?.length || 0, awayForm?.length || 0)} games</small><TeamBall short={game.awayShort} name={game.away} size="sm" /></div>
          <CompareRow label="Games won" home={homeForm?.length ? homeForm.filter(g => g.result === 'W').length : null} away={awayForm?.length ? awayForm.filter(g => g.result === 'W').length : null} />
          <CompareRow label="Points scored per game" home={average(homeForm, g => g.scored)} away={average(awayForm, g => g.scored)} />
          <CompareRow label="Points let in per game" home={average(homeForm, g => g.conceded)} away={average(awayForm, g => g.conceded)} lowerIsBetter />
          <CompareRow label="Total points per game" home={average(homeForm, g => g.scored + g.conceded)} away={average(awayForm, g => g.scored + g.conceded)} plain />
        </section> : null}
        {(homeForm?.length || awayForm?.length) ? <section className="rfx-block">
          <h3>Last five games</h3>
          <FormList short={game.homeShort} name={game.home} games={homeForm} />
          <FormList short={game.awayShort} name={game.away} games={awayForm} />
        </section> : null}
      </div>
      <p className="rfx-caption">{shown && <>Worked out from {p.basedOn.toLocaleString()} finished games: how well each team scores and defends, home advantage and tired teams. Recent games count more. Saved {new Date(p.generatedAt).toLocaleString()} and not changed afterwards. </>}Injuries and team news are not included. Overtime counts. Our picks are estimates and can lose.</p>
      {after}
    </div>
  </>;
}

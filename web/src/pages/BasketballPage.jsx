import React, { useEffect, useState } from 'react';
import { apiRequest } from '../auth';
import BasketballStage from '../components/BasketballStage';
import FootballCombinations from '../components/FootballCombinations';
import FootballCombinationHistory from '../components/FootballCombinationHistory';
import TeamBall from '../components/TeamBall';
import { tipOff, totalLabel, winnerLabel } from '../basketball-picks';
import './football-page.css';
import './football-analysis.css';
import './pick-stage.css';
import './football-band.css';
import './basketball-page.css';

const OUTCOME = { WIN: 'Won', LOSS: 'Lost', VOID: 'Void', PENDING: 'Pending' };
const VIEWS = [['upcoming', 'Upcoming'], ['history', 'Results'], ['combinations', 'Combinations']];
const Badge = ({ short, name }) => <TeamBall short={short} name={name} size="sm" />;

function Results({ history, record }) {
  if (!history.length) return <p className="rf-empty-state">No results yet. Every pick is listed here after its game, wins and losses.</p>;
  return <section className="rfx-results" aria-label="Basketball results">
    <div className="rfx-record bk-record">{[['Straight win', record.winner], ['Over / under', record.total]].map(([name, { won, lost }]) => <article key={name}>
      <span>{name}</span><strong>{won + lost ? `${Math.round(won / (won + lost) * 100)}%` : '—'}</strong>
      <small>{won + lost ? `${won} won, ${lost} lost` : 'No finished picks yet'}</small></article>)}</div>
    <div className="rfx-table-scroll"><table className="rfx-table">
      <thead><tr><th scope="col">Game</th><th scope="col">Score</th><th scope="col">Straight win</th><th scope="col">Over / under</th></tr></thead>
      <tbody>{history.map(p => <tr key={p.id}>
        <th scope="row"><span className="rfx-table-team"><Badge short={p.homeShort} name={p.home} />{p.home}</span>
          <span className="rfx-table-team"><Badge short={p.awayShort} name={p.away} />{p.away}</span><small>{tipOff(p.kickoff)}</small></th>
        <td className="rfx-table-score">{p.score ? p.score.replace(' - ', ' – ') : '—'}</td>
        {[[winnerLabel(p), p.winner], [totalLabel(p), p.total]].map(([label, part]) => <td key={label}>
          <span className="rfx-table-pick">{label}<small>{part.probability}%</small></span>
          <span className={`rfx-outcome rfx-outcome-${part.outcome.toLowerCase()}`}>{OUTCOME[part.outcome]}</span></td>)}
      </tr>)}</tbody></table></div>
  </section>;
}

export default function BasketballPage() {
  const [league, setLeague] = useState(() => (new URLSearchParams(window.location.search).get('league') === 'EL' ? 'EL' : 'NBA'));
  const [data, setData] = useState(null), [error, setError] = useState(''), [view, setView] = useState('upcoming'), [isOwner, setIsOwner] = useState(false);
  useEffect(() => {
    let active = true;
    apiRequest('/admin/preview').then(() => { if (active) setIsOwner(true); }).catch(() => {});
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true, timer;
    setData(null); setError('');
    async function load() {
      try { const response = await apiRequest(`/public-basketball?league=${league}`); if (active) { setData(response); setError(''); } }
      catch (e) { if (active) setError(e.message); }
      finally { if (active) timer = setTimeout(load, 60000); }
    }
    load(); return () => { active = false; clearTimeout(timer); };
  }, [league]);
  const leagues = data?.leagues || [], leagueName = league === 'EL' ? 'EuroLeague' : 'NBA', behind = data && (data.stale || data.error);
  const ready = data?.configured && !data.preparing;
  const head = <>
    <div className={`pick-hero-head${leagues.length > 1 ? '' : ' bk-head-alone'}`}>
      <div><h1>Basketball predictions</h1>
        <p>{leagueName} · straight win, over and under
          {ready && <span className={`pick-live${behind ? '' : ' is-live'}`}><i aria-hidden="true" />{behind ? 'May be out of date' : 'Up to date'}</span>}</p></div>
      <div className="fb-views" role="group" aria-label="Basketball views">
        {VIEWS.map(([id, name]) => <button type="button" key={id} aria-pressed={view === id} onClick={() => setView(id)}>{name}</button>)}
      </div>
    </div>
    {leagues.length > 1 && <div className="pick-tabs fb-leagues bk-leagues" role="group" aria-label="Competition">
      {leagues.map(({ code, name }) => <button type="button" key={code} className={league === code ? 'is-active' : ''} aria-pressed={league === code} onClick={() => setLeague(code)}>{name}</button>)}
    </div>}
  </>;
  const messages = <>
    {error && <section className="content-card" role="alert"><h2>Basketball is unavailable right now</h2><p>{error}</p></section>}
    {!data && !error && <p className="rf-loading" role="status"><span aria-hidden="true" /> Loading basketball games…</p>}
    {data && !ready && <p className="content-card rf-message">Our basketball predictions are being prepared. Please check back later.</p>}
  </>;
  const note = <p className="resource-note">Games and scores from <a href="https://www.balldontlie.io/" target="_blank" rel="noreferrer">BALLDONTLIE</a>, checked about every 30 minutes. A game that is called off or moved to another day does not count.</p>;
  const combinations = data && <FootballCombinations data={data.combinations} Badge={Badge} unit="games" intro="Our surest pick from each game: a straight win, or over or under a total."
    advice={<>Every pick must win, so longer lists lose far more often. In our test on past NBA seasons, all 3 picks came in about 58 times in 100, all 5 about 40 and all 10 only about 12.</>} />;
  return <main className="football-page real-football-page basketball-page">
    {ready && view === 'upcoming'
      ? <BasketballStage key={league} league={league} games={data.upcoming} stale={behind} leagueName={leagueName} head={head} after={<>{combinations}{note}</>}>{error ? messages : null}</BasketballStage>
      : <><section className="fb-band fb-band-plain bk-band"><div className="page-container">{head}</div></section>
          <div className="page-wrap fb-body">{messages}{ready && (view === 'history' ? <Results history={data.history} record={data.record} />
            : view === 'combinations' && <FootballCombinationHistory isOwner={isOwner} sport="basketball" Badge={Badge} unit="game" />)}{ready && note}</div></>}
  </main>;
}

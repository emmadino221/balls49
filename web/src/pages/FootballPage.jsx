import FootballMatchStage from '../components/FootballMatchStage';
import FootballCombinationHistory from '../components/FootballCombinationHistory';
import FootballCombinations from '../components/FootballCombinations';
import TeamCrest from '../components/TeamCrest';
import React, { useEffect, useState } from 'react';
import { apiRequest } from '../auth';
import { publishedPicks } from '../football-picks';
import './football-page.css';
import './football-analysis.css';
import './pick-stage.css';
import './football-band.css';

const LEAGUES = [
  ['PL', 'Premier League'], ['PD', 'La Liga'], ['BL1', 'Bundesliga'],
  ['SA', 'Serie A'], ['FL1', 'Ligue 1'], ['CL', 'Champions League']
];
const OUTCOME_LABEL = { WIN: 'Won', LOSS: 'Lost', VOID: 'Void', PENDING: 'Pending' };

// football.html?league=PD opens that competition directly; add view=results for its results.
function leagueFromAddress() {
  const requested = new URLSearchParams(window.location.search).get('league');
  return LEAGUES.some(([code]) => code === requested) ? requested : 'PL';
}

// Predictions saved before the safer picks existed keep the pick that was published at the time.
function marketRows(p) {
  const rows = Object.fromEntries(publishedPicks(p, p.home, p.away).map(row => [row.key, { ...row, safer: row.key !== 'btts' }]));
  const goals = p.markets?.goals25;
  return [
    rows.result || { label: p.pick === 'HOME' ? `${p.home} win` : p.pick === 'AWAY' ? `${p.away} win` : 'Draw', probability: p.probabilities?.[p.pick], outcome: p.outcome },
    rows.goals || (goals ? { label: goals.pick === 'OVER' ? 'Over 2.5 goals' : 'Under 2.5 goals', probability: goals.probabilities?.[goals.pick], outcome: goals.outcome } : {}),
    rows.btts || {}
  ];
}
const COLUMNS = ['Win or draw', 'Goals', 'Both teams score'];

function FootballResults({ history }) {
  if (!history.length) return <p className="rf-empty-state">No recorded prediction results yet. Picks are never created for matches that already started.</p>;
  const rows = history.map(p => ({ p, markets: marketRows(p) }));
  const count = list => {
    const won = list.filter(market => market.outcome === 'WIN').length, lost = list.filter(market => market.outcome === 'LOSS').length;
    return { won, lost, rate: won + lost ? Math.round(won / (won + lost) * 100) : null };
  };
  const summary = COLUMNS.map((name, index) => {
    const markets = rows.map(row => row.markets[index]);
    return { name, ...count(index < 2 ? markets.filter(market => market.safer) : markets), older: index < 2 ? count(markets.filter(market => !market.safer)) : null, olderName: ['straight results', 'over/under 2.5'][index] };
  });
  return <section className="rfx-results" aria-label="Recorded prediction results">
    <div className="rfx-record">
      {summary.map(item => <article key={item.name}>
        <span>{item.name}</span>
        <strong>{item.rate === null ? '—' : `${item.rate}%`}</strong>
        <small>{item.rate === null ? 'No finished picks yet' : `${item.won} won, ${item.lost} lost`}</small>
        {item.older?.rate != null && <small>Earlier picks on {item.olderName}: {item.older.won} won, {item.older.lost} lost</small>}
      </article>)}
    </div>
    <div className="rfx-table-scroll">
      <table className="rfx-table">
        <thead><tr><th scope="col">Match</th><th scope="col">Score</th>{COLUMNS.map(name => <th scope="col" key={name}>{name}</th>)}</tr></thead>
        <tbody>{rows.map(({ p, markets }) => <tr key={p.id}>
          <th scope="row">
            <span className="rfx-table-team"><TeamCrest id={p.homeId} name={p.home} size="sm" />{p.home}</span>
            <span className="rfx-table-team"><TeamCrest id={p.awayId} name={p.away} size="sm" />{p.away}</span>
            <small>{new Date(p.kickoff).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</small>
          </th>
          <td className="rfx-table-score">{p.score ? p.score.replace(' - ', ' – ') : '—'}</td>
          {markets.map((market, index) => <td key={COLUMNS[index]}>{market.label
            ? <><span className="rfx-table-pick">{market.label}{Number.isFinite(market.probability) && <small>{market.probability}%</small>}</span>
                <span className={`rfx-outcome rfx-outcome-${String(market.outcome || 'PENDING').toLowerCase()}`}>{OUTCOME_LABEL[market.outcome] || 'Pending'}</span></>
            : <span className="rfx-table-none">Not predicted</span>}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}

export default function FootballPage() {
  const [isOwner, setIsOwner] = useState(false);
  useEffect(() => {
    let active = true;
    apiRequest('/admin/preview').then(() => { if (active) setIsOwner(true); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const [league, setLeague] = useState(leagueFromAddress);
  const [data, setData] = useState(null), [error, setError] = useState(''), [tab, setTab] = useState(() => (new URLSearchParams(window.location.search).get('view') === 'results' ? 'history' : 'upcoming'));
  useEffect(() => {
    let active = true, timer;
    setData(null); setError('');
    async function load() {
      try { const response = await apiRequest(`/public-football?league=${encodeURIComponent(league)}`); if (active) { setData(response); setError(''); } }
      catch (e) { if (active) { setData(null); setError(e.message); } }
      finally { if (active) timer = setTimeout(load, 60000); }
    }
    load(); return () => { active = false; clearTimeout(timer); };
  }, [league]);
  function chooseLeague(code) {
    setLeague(code);
    try { window.history.replaceState(null, '', code === 'PL' ? window.location.pathname : `${window.location.pathname}?league=${code}`); } catch { /* address bar update is optional */ }
  }
  const leagueName = LEAGUES.find(([code]) => code === league)?.[1];
  const head = <>
    <div className="pick-hero-head">
      <div><h1>Football predictions</h1>
        <p>{data?.updatedAt ? `${leagueName} · updated ${new Date(data.updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}` : `${leagueName} · six competitions, every pick kept on record`}
          {data && <span className={`pick-live${data.stale || data.error ? '' : ' is-live'}`}><i aria-hidden="true" />{data.stale || data.error ? 'May be out of date' : 'Up to date'}</span>}</p></div>
      <div className="fb-views" role="group" aria-label="Football views">
        {[['upcoming', 'Upcoming'], ['history', 'Results'], ['combinations', 'Combinations']].map(([id, name]) => <button type="button" key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{name}</button>)}
      </div>
    </div>
    <div className="pick-tabs fb-leagues" role="group" aria-label="Competition">
      {LEAGUES.map(([code, name]) => <button type="button" key={code} className={league === code ? 'is-active' : ''} aria-pressed={league === code} onClick={() => chooseLeague(code)}>{name}</button>)}
    </div>
  </>;
  const note = <p className="resource-note">Fixtures, results and club crests supplied by <a href="https://www.football-data.org/" target="_blank" rel="noreferrer">football-data.org</a>. Free-plan results may be delayed. Each league refreshes about every 30 minutes. Initial league loading may take a couple of minutes. Schedule changes, postponements, cancellations and suspensions void existing picks.</p>;
  const messages = <>
    {error && <section className="content-card" role="alert"><h2>Football is temporarily unavailable</h2><p>{error}</p></section>}
    {!data && !error && <p className="rf-loading" role="status"><span aria-hidden="true" /> Loading football fixtures…</p>}
    {data && !data.configured && <p className="content-card rf-message">Football predictions are being prepared. Please check back later.</p>}
    {data?.error && <p className="content-card rf-message" role="alert">{data.accessDenied ? 'This competition is unavailable with the current data subscription. Choose another league.' : data.error}</p>}
  </>;
  const plainBand = body => <>
    <section className="fb-band fb-band-plain"><div className="page-container">{head}</div></section>
    <div className="page-wrap fb-body" id="real-football-matches">{messages}{body}</div>
  </>;
  return <main className="football-page real-football-page">
    {data && tab === 'upcoming'
      ? <FootballMatchStage key={league} matches={data.upcoming} stale={data.stale || !!data.error} leagueName={leagueName} head={head}
          after={<>{league === 'CL' && <p className="resource-note">Champions League picks need a few completed matches per team in this competition. Some fixtures may have no pick.</p>}
            <FootballCombinations data={data.combinations} />{note}</>}>{messages}</FootballMatchStage>
      : plainBand(data && <>{tab === 'history' ? <FootballResults history={data.history} /> : <FootballCombinationHistory isOwner={isOwner} />}{note}</>)}
  </main>;
}

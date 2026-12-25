import React, { useEffect, useState } from 'react';
import { apiRequest } from '../auth.js';
import HomeHero, { DrawTicker } from '../components/HomeHero.jsx';
import { NextMatch, NumberChart, TrialBand, useSeen } from '../components/HomeSections.jsx';
import StreakOdds from '../components/StreakOdds.jsx';
import StreakAverages from '../components/StreakAverages.jsx';
import { bestPick } from '../football-picks';
import TeamCrest from '../components/TeamCrest.jsx';
import './home-page.css';

const HISTORY_API = import.meta.env.VITE_HISTORY_API_URL || '/api/public-history';
const DRAWS_SHOWN = 8;
const DRAWS_COUNTED = 100;
const MARKETS = [
  ['betzero', 'BetZero'], ['bet49', 'Bet49'], ['betzeroSingle', 'BetZero Single'], ['rainbow', 'Rainbow'],
  ['totalColor', 'Total Color 3-way'], ['totalColor1', 'Winning Color'], ['hilo', 'High / Low'],
];
const GUIDES = [
  ['pricing.html', 'Plans and pricing', 'What each plan includes and what it costs.'],
  ['calculator.html', 'Martingale calculator', 'Work out each stake and your total exposure before you play.'],
  ['time-analysis.html', 'Time analysis', 'How each market has done at every hour of the day.'],
  ['gap-analysis.html', 'Gap analysis', 'How far apart losing streaks have been.'],
  ['journal.html', 'Betting journal', 'Keep a private record of your own sessions.'],
  ['guide.html', 'Prediction guide', 'What each market and label means.'],
];

const ballColor = number => (number === 49 ? 'yellow' : ['green', 'red', 'blue'][number % 3]);

function useDraws() {
  const [draws, setDraws] = useState(null);
  useEffect(() => {
    let active = true, timer;
    async function load() {
      try {
        const response = await fetch(`${HISTORY_API}?limit=${DRAWS_COUNTED}&offset=0&range=${DRAWS_COUNTED}`, { cache: 'no-store' });
        if (!response.ok) throw new Error('History unavailable');
        const body = await response.json();
        if (active) setDraws((body.predictions || []).filter(draw => draw.result?.balls?.length));
      } catch { if (active) setDraws(current => current || []); }
      finally { if (active) timer = setTimeout(load, 15000); }
    }
    load();
    return () => { active = false; clearTimeout(timer); };
  }, []);
  return draws;
}

function useFixtures() {
  const [fixtures, setFixtures] = useState(null);
  useEffect(() => {
    let active = true;
    apiRequest('/public-football?league=PL')
      .then(body => { if (active) setFixtures((body.upcoming || []).slice(0, 7)); })
      .catch(() => { if (active) setFixtures([]); });
    return () => { active = false; };
  }, []);
  return fixtures;
}

function LatestDraws({ draws }) {
  return <section className="home-block" aria-labelledby="home-draws">
    <div className="home-block-head"><h2 id="home-draws">Latest 49ja draws</h2><a href="history.html">All results</a></div>
    {draws && !draws.length ? <p className="home-empty">The latest draws could not be loaded. <a href="history.html">Open the results page</a></p>
      : <table className="home-table home-draws">
        <thead><tr><th scope="col">Draw</th><th scope="col">Numbers</th><th scope="col" className="is-number">Total</th><th scope="col">Range</th></tr></thead>
        <tbody>{draws ? draws.slice(0, DRAWS_SHOWN).map(({ drawId, result }) => <tr key={drawId}>
          <th scope="row">{drawId}</th>
          <td><span className="home-balls">{result.balls.map((number, index) => <span key={index} className={`ball-number ball-${ballColor(Number(number))}`}>{number}</span>)}</span></td>
          <td className="is-number">{result.total}</td>
          <td>{result.range === 'HIGH' ? 'High' : result.range === 'LOW' ? 'Low' : result.range}</td>
        </tr>) : Array.from({ length: DRAWS_SHOWN }, (_, index) => <tr key={index} className="is-loading"><td colSpan="4">{index ? '' : 'Loading draws…'}</td></tr>)}</tbody>
      </table>}
  </section>;
}

function MarketRecord({ draws }) {
  const [ref, seen] = useSeen();
  const rows = MARKETS.map(([id, name]) => {
    const outcomes = (draws || []).map(draw => draw.result?.[id]);
    const won = outcomes.filter(outcome => outcome === 'WIN').length, lost = outcomes.filter(outcome => outcome === 'LOSS').length;
    return { id, name, won, lost, rate: won + lost ? Math.round(won / (won + lost) * 100) : null };
  });
  return <section className="home-block" aria-labelledby="home-record">
    <div className="home-block-head"><h2 id="home-record">Our picks, last {draws?.length || DRAWS_COUNTED} draws</h2><a href="record.html">Full record</a></div>
    <table ref={ref} className={`home-table${seen && draws ? ' is-seen' : ''}`}>
      <thead><tr><th scope="col">Market</th><th scope="col" className="is-number">Won</th><th scope="col" className="is-number">Lost</th><th scope="col" className="is-number">Win rate</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>
        <th scope="row">{row.name}</th>
        <td className="is-number">{draws ? row.won : '–'}</td><td className="is-number">{draws ? row.lost : '–'}</td>
        <td className="is-number"><span className="home-rate" style={{ '--rate': `${row.rate ?? 0}%` }}><i aria-hidden="true" /><strong>{row.rate === null ? '–' : `${row.rate}%`}</strong></span></td>
      </tr>)}</tbody>
    </table>
    <p className="home-note">Markets pay different odds, so a high win rate does not mean a profit.</p>
  </section>;
}

function Fixtures({ fixtures }) {
  if (fixtures && !fixtures.length) return null;
  return <section className="home-block" aria-labelledby="home-fixtures">
    <div className="home-block-head"><h2 id="home-fixtures">Premier League predictions</h2><a href="football.html">All leagues</a></div>
    <table className="home-table home-fixtures">
      <thead><tr><th scope="col">Kick-off</th><th scope="col">Match</th><th scope="col">Our pick</th><th scope="col" className="is-number">Chance</th></tr></thead>
      <tbody>{fixtures ? fixtures.map(match => {
        const pick = bestPick(match.prediction, match.home, match.away);
        return <tr key={match.id}>
          <td className="home-kickoff">{new Date(match.kickoff).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
          <th scope="row"><span><TeamCrest id={match.homeId} name={match.home} size="sm" />{match.home}</span><span><TeamCrest id={match.awayId} name={match.away} size="sm" />{match.away}</span></th>
          <td>{pick ? pick.label : 'No pick yet'}</td><td className={`is-number${pick ? ' is-pick' : ''}`}>{pick ? `${Math.round(pick.probability)}%` : '–'}</td>
        </tr>;
      }) : <tr className="is-loading"><td colSpan="4">Loading fixtures…</td></tr>}</tbody>
    </table>
  </section>;
}

export default function HomePage() {
  const draws = useDraws();
  const fixtures = useFixtures();
  return <main>
    <HomeHero draws={draws} />
    <DrawTicker draws={draws} />
    <div className="home-page page-container">
      <div className="home-columns"><LatestDraws draws={draws} /><MarketRecord draws={draws} /></div>
    </div>
    <StreakOdds />
    <StreakAverages />
    <NumberChart draws={draws} />
    <NextMatch match={fixtures?.[0]} />
    <div className="home-page page-container">
      <div className="home-columns">
        <Fixtures fixtures={fixtures?.length > 1 ? fixtures.slice(1) : fixtures} />
        <section className="home-block" aria-labelledby="home-tools">
          <div className="home-block-head"><h2 id="home-tools">Tools and help</h2></div>
          <ul className="home-links">{GUIDES.map(([href, name, text]) => <li key={href}><a href={href}>{name}</a><span>{text}</span></li>)}</ul>
        </section>
      </div>
    </div>
    <TrialBand />
  </main>;
}

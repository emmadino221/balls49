import HistorySimulator from '../components/HistorySimulator.jsx';
import DailyStreakHistory from '../components/DailyStreakHistory';
import Bet49Pick from '../components/Bet49Pick';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import TotalColorPick from '../components/TotalColorPick.jsx';
import { apiRequest } from '../auth.js';
import PageBand, { GameTabs } from '../components/PageBand.jsx';
import { BallCounts, ResultsWall } from '../components/HistoryGraphs.jsx';
import { TotalsPlot } from '../components/PredictionGraphs.jsx';
import { settledDraws } from '../prediction-graphs.js';
import './history-page.css';

const PAGE_SIZE = 200;
const DRAWS_AT_ONCE = 25;
const HISTORY_API = import.meta.env.VITE_HISTORY_API_URL || '/api/public-history';

const markets = [
  { id: 'betzero', label: 'BetZero', short: 'Zero', resultKey: 'betzero' },
  { id: 'bet49', label: 'Bet49', short: 'Bet49', resultKey: 'bet49' },
  { id: 'betzeroSingle', label: 'BetZero Single', short: 'Single', resultKey: 'betzeroSingle' },
  { id: 'rainbow', label: 'Rainbow', short: 'Rainbow', resultKey: 'rainbow' },
  { id: 'totalColor', label: 'Total Color 3-way', short: '3-way', resultKey: 'totalColor' },
  { id: 'totalColor1', label: 'Winning Color', short: 'Color', resultKey: 'totalColor1' },
  { id: 'hilo', label: 'High / Low', short: 'Hi / Lo', resultKey: 'hilo' },
];

function getBallColor(number) {
  const value = Number(number);
  if (value === 49) return 'yellow';
  return value % 3 === 1 ? 'red' : value % 3 === 2 ? 'blue' : 'green';
}

function NoPick({ children = 'No pick' }) {
  return <span className="no-pick">{children}</span>;
}

function BallChip({ number }) {
  return <span className={`ball-number ball-${getBallColor(number)}`}>{number}</span>;
}

function ColorTag({ color }) {
  const safeColor = ['red', 'blue', 'green', 'yellow', 'black'].includes(String(color).toLowerCase())
    ? String(color).toLowerCase()
    : 'neutral';
  return <span className={`color-name color-${safeColor}`}><i aria-hidden="true" />{safeColor === 'black' ? 'No winning color' : color}</span>;
}

function MarketPick({ record, market }) {
  const predicted = record.predicted || {};
  if (market.id === 'betzero') {
    return predicted.betzero?.length
      ? <span className="pick-balls">{predicted.betzero.map((number, index) => <BallChip key={`${number}-${index}`} number={number} />)}</span>
      : <NoPick />;
  }
  if (market.id === 'bet49') return <Bet49Pick value={predicted.bet49} />;
  if (market.id === 'betzeroSingle') {
    const number = Number(predicted.betzeroSingle);
    return Number.isInteger(number) && number >= 1 && number <= 49 ? <span className="pick-balls"><BallChip number={number} /></span> : <NoPick />;
  }
  if (market.id === 'rainbow') {
    return predicted.rainbow && predicted.rainbow !== 'SKIP' ? <ColorTag color={predicted.rainbow} /> : <NoPick />;
  }
  if (market.id === 'totalColor') {
    return <TotalColorPick pick={predicted.totalColor} />;
  }
  if (market.id === 'totalColor1') {
    const colors = predicted.totalColor1?.top1 || [];
    return predicted.totalColor1?.status === 'ACTIVE' && colors.length
      ? <span className="pick-colors">{colors.map((color) => <ColorTag key={color} color={color} />)}</span>
      : <NoPick />;
  }
  if (market.id === 'hilo') {
    const range = predicted.hilo;
    return range && range !== 'SKIP'
      ? <span className={`range-tag range-${String(range).toLowerCase()}`}>{range}</span>
      : <NoPick />;
  }
  return <NoPick />;
}

function formatDate(value) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function getOutcome(record, market) {
  return record.result?.[market.resultKey] || (record.status === 'PENDING' ? 'PENDING' : 'SKIP');
}

const OUTCOME_MARK = { WIN: 'W', LOSS: 'L', SKIP: '–', PENDING: '…' };
const OUTCOME_WORD = { WIN: 'won', LOSS: 'lost', SKIP: 'no pick', PENDING: 'waiting' };

function getSummaryLabel(record, marketId) {
  const label = record.summaryModel?.[marketId];
  return ['ENTER', 'HOLD', 'LEARNING'].includes(label) ? label : null;
}

function SummaryTag({ record, market }) {
  const label = getSummaryLabel(record, market.id);
  return label && <span className={`summary-model-badge summary-model-${label.toLowerCase()}`}>Summary · {label}</span>;
}

function DrawFacts({ record }) {
  const balls = record.result?.balls || [];
  return <>
    <span className="draw-id"><strong>#{record.drawId}</strong><time dateTime={record.drawDate || undefined}>{formatDate(record.drawDate)}</time></span>
    <span className="draw-balls" role="img" aria-label={balls.length ? `Drawn balls: ${balls.join(', ')}` : 'No numbers yet'}>
      {balls.map((ball, index) => <BallChip key={`${ball}-${index}`} number={ball} />)}
      {!balls.length && <em>{record.status === 'PENDING' ? 'Waiting for the draw' : 'Numbers unavailable'}</em>}
    </span>
    <span className="draw-total">{balls.length ? <><b>{record.result?.total ?? '–'}</b> {record.result?.range === 'HIGH' ? 'High' : record.result?.range === 'LOW' ? 'Low' : record.result?.range || ''}</> : ''}</span>
  </>;
}

// One draw on one line. With every game shown, the line opens to the picks; with one game, the pick is on the line.
function DrawRow({ record, visibleMarkets }) {
  if (visibleMarkets.length === 1) {
    const [market] = visibleMarkets, outcome = getOutcome(record, market);
    return <li className="draw-line is-single"><DrawFacts record={record} />
      <span className="draw-pick"><MarketPick record={record} market={market} /><SummaryTag record={record} market={market} /></span>
      <span className={`outcome-badge ${outcome.toLowerCase()}`}>{outcome}</span></li>;
  }
  return <li><details className="draw-details">
    <summary className="draw-line"><DrawFacts record={record} />
      <span className="draw-marks">{visibleMarkets.map(market => { const outcome = getOutcome(record, market);
        return <span key={market.id} className={`draw-mark is-${outcome.toLowerCase()}`}><small aria-hidden="true">{market.short}</small><b aria-hidden="true">{OUTCOME_MARK[outcome] || outcome}</b><span className="sr-only">{market.label} {OUTCOME_WORD[outcome] || outcome}. </span></span>; })}</span>
    </summary>
    <dl className="draw-picks">{visibleMarkets.map(market => { const outcome = getOutcome(record, market);
      return <div key={market.id}><dt>{market.label}</dt><dd><MarketPick record={record} market={market} /><SummaryTag record={record} market={market} /></dd><span className={`outcome-badge ${outcome.toLowerCase()}`}>{outcome}</span></div>; })}</dl>
  </details></li>;
}

export default function HistoryPage() {
  const [predictions, setPredictions] = useState([]);
  const [total, setTotal] = useState(0);
  const [rangeStreaks, setRangeStreaks] = useState({});
  const [streakDrawCount, setStreakDrawCount] = useState(0);
  const [streakResetAt, setStreakResetAt] = useState(null);
  const [isOwner, setIsOwner] = useState(false);
  const [resettingStreaks, setResettingStreaks] = useState(false);
  const [resetNotice, setResetNotice] = useState('');
  useEffect(() => {
    let active = true;
    apiRequest('/admin/preview').then(() => { if (active) setIsOwner(true); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const [generatedAt, setGeneratedAt] = useState(null);
  const [marketFilter, setMarketFilter] = useState('all');
  const [drawRange, setDrawRange] = useState('100');
  const [query, setQuery] = useState('');
  const [shownDraws, setShownDraws] = useState(DRAWS_AT_ONCE);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const silentRefreshInFlight = useRef(false);
  const historyRequestId = useRef(0);

  const loadHistory = useCallback(async ({ offset = 0, append = false, silent = false } = {}) => {
    if (silent && silentRefreshInFlight.current) return;
    const requestId = ++historyRequestId.current;
    if (silent) silentRefreshInFlight.current = true;
    if (!silent) {
      if (offset === 0) setLoading(true);
      else setLoadingMore(true);
    }
    if (!silent) setError('');
    try {
      const limit = drawRange === 'all' ? PAGE_SIZE : Number(drawRange);
      const response = await fetch(`${HISTORY_API}?limit=${limit}&offset=${offset}&range=${drawRange}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`History request failed (${response.status}).`);
      const payload = await response.json();
      if (requestId !== historyRequestId.current) return;
      setError('');
      const next = Array.isArray(payload.predictions) ? payload.predictions : [];
      setPredictions((current) => {
        if (append) return [...current, ...next];
        if (silent && drawRange === 'all') {
          const latestIds = new Set(next.map((record) => String(record.drawId)));
          const combined = [...next, ...current.filter((record) => !latestIds.has(String(record.drawId)))];
          return [...new Map(combined.map((record) => [String(record.drawId), record])).values()];
        }
        return next;
      });
      setTotal(Number(payload.total) || 0);
      setRangeStreaks(payload.worstLosingStreaks || {});
      setStreakDrawCount(Number(payload.streakDrawCount) || 0);
      setStreakResetAt(payload.historyStreakResetAt || null);
      setGeneratedAt(payload.generatedAt || null);
    } catch (err) {
      if (!silent && requestId === historyRequestId.current) setError('The history service could not be reached. Start the Balls49 bot and collector, then try again.');
    } finally {
      if (silent) silentRefreshInFlight.current = false;
      if (requestId === historyRequestId.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, [drawRange]);

  useEffect(() => {
    setRangeStreaks(Object.fromEntries(markets.map(market => [market.id, 0])));
    setStreakDrawCount(0);
    loadHistory();
    return () => { historyRequestId.current++; };
  }, [loadHistory]);
  useEffect(() => {
    const refreshInterval = window.setInterval(() => loadHistory({ silent: true }), 5000);
    return () => window.clearInterval(refreshInterval);
  }, [loadHistory]);

  const visiblePredictions = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return predictions.filter((record) => !normalizedQuery || String(record.drawId).toLowerCase().includes(normalizedQuery));
  }, [predictions, query]);

  const visibleMarkets = marketFilter === 'all' ? markets : markets.filter((market) => market.id === marketFilter);
  const summary = useMemo(() => {
    const outcomes = visiblePredictions.flatMap((record) => visibleMarkets.map((market) => getOutcome(record, market)));
    const wins = outcomes.filter((outcome) => outcome === 'WIN').length;
    const losses = outcomes.filter((outcome) => outcome === 'LOSS').length;
    const settled = wins + losses;
    const skipped = outcomes.filter((outcome) => outcome === 'SKIP').length;
    const pending = outcomes.filter((outcome) => outcome === 'PENDING').length;
    return { wins, losses, settled, skipped, pending, rate: settled ? Math.round((wins / settled) * 100) : null };
  }, [visiblePredictions, visibleMarkets]);
  const marketStats = useMemo(() => visibleMarkets.map((market) => {
    const outcomes = visiblePredictions.map((record) => getOutcome(record, market));
    const wins = outcomes.filter((outcome) => outcome === 'WIN').length;
    const losses = outcomes.filter((outcome) => outcome === 'LOSS').length;
    const settled = wins + losses;
    return {
      ...market,
      wins,
      losses,
      skipped: outcomes.filter((outcome) => outcome === 'SKIP').length,
      pending: outcomes.filter((outcome) => outcome === 'PENDING').length,
      settled,
      rate: settled ? Math.round((wins / settled) * 100) : null,
    };
  }), [visiblePredictions, visibleMarkets]);

  useEffect(() => { setShownDraws(DRAWS_AT_ONCE); }, [drawRange, marketFilter, query]);
  const draws = useMemo(() => settledDraws(visiblePredictions, 'hilo'), [visiblePredictions]);
  const listed = visiblePredictions.slice(0, shownDraws);
  const latest = predictions.find(record => record.result?.balls?.length);

  async function resetHistoryStreaks() {
    if (!window.confirm('Restart only the history worst losing streak from the next validated draw? Saved results, global steps and extension progression will be kept.')) return;
    setResettingStreaks(true);
    setResetNotice('');
    try {
      const result = await apiRequest('/admin/reset-history-streaks', { method: 'POST' });
      setStreakResetAt(result.resetAt);
      setRangeStreaks(Object.fromEntries(markets.map(market => [market.id, 0])));
      setStreakDrawCount(0);
      setResetNotice('History streak tracking restarted. Counting begins with the next validated draw result.');
      await loadHistory();
    } catch (err) { setResetNotice(err.message); }
    finally { setResettingStreaks(false); }
  }

  return (
    <main className="cp-page results-page">
      <PageBand title="Results" text="Every 49ja draw beside the picks we made for it, won or lost." balls={latest?.result.balls}>
        {latest && <><span>Latest draw #{latest.drawId}</span><div className="results-latest" key={latest.drawId}>{latest.result.balls.map((ball, index) => <BallChip key={index} number={ball} />)}</div></>}
      </PageBand>

      <div className="cp-wrap cp-body pg">
        {isOwner && <section className="cp-panel results-owner" aria-label="Owner history controls"><div><h2>History streak tracking</h2><p>Restart only the worst losing streak statistic. All draw records, win rates and automation progression are preserved.</p>{resetNotice && <p role="status">{resetNotice}</p>}</div><button className="btn btn-secondary" type="button" disabled={resettingStreaks} onClick={resetHistoryStreaks}>{resettingStreaks ? 'Restarting...' : 'Restart history streak tracking'}</button></section>}

        <section className="results-filters" aria-label="Filters">
          <GameTabs items={[['all', 'All games'], ...markets.map(market => [market.id, market.label])]} value={marketFilter} onChange={setMarketFilter} label="Show one game" />
          <div className="cp-controls">
            <label className="cp-field">How many draws
              <select value={drawRange} onChange={(event) => setDrawRange(event.target.value)}>
                <option value="10">Last 10 draws</option>
                <option value="50">Last 50 draws</option>
                <option value="100">Last 100 draws</option>
                <option value="200">Last 200 draws</option>
                <option value="500">Last 500 draws</option>
                <option value="1000">Last 1,000 draws</option>
                <option value="all">All time</option>
              </select>
            </label>
            <label className="cp-field">Find a draw
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Draw number" inputMode="numeric" />
            </label>
            <button className="btn btn-secondary" type="button" onClick={() => loadHistory()} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button>
          </div>
        </section>

        <section aria-labelledby="results-games">
          <div className="cp-head"><div><h2 id="results-games">How the picks did</h2>
            <p className="cp-lead">{drawRange === 'all' ? `${predictions.length.toLocaleString()} of ${total.toLocaleString()} draws loaded` : `Last ${drawRange} draws`}{query.trim() ? `, showing the ${visiblePredictions.length.toLocaleString()} that match your search` : ''}. Skipped picks are left out of the win rate.</p></div></div>
          <div className="cp-panel">
            <div className="results-overall">
              <p><strong>{summary.rate === null ? '–' : `${summary.rate}%`}</strong> of picks won</p>
              <div className={`results-split${summary.settled ? "" : " is-empty"}`} role="img" aria-label={`${summary.wins} wins, ${summary.losses} losses, ${summary.skipped} skipped`}><i style={{ width: `${summary.settled ? summary.wins / summary.settled * 100 : 0}%` }} /></div>
              <p className="results-counts"><span><b className="cp-win">{summary.wins.toLocaleString()}</b> won</span><span><b className="cp-loss">{summary.losses.toLocaleString()}</b> lost</span><span><b>{summary.skipped.toLocaleString()}</b> skipped</span>{summary.pending > 0 && <span><b>{summary.pending.toLocaleString()}</b> waiting</span>}</p>
            </div>
            <table className="results-table">
              <thead><tr><th scope="col">Game</th><th scope="col" colSpan="2">Win rate</th><th scope="col">Won</th><th scope="col">Lost</th><th scope="col">Skipped</th><th scope="col">Worst losing streak</th></tr></thead>
              <tbody>{marketStats.map(market => <tr key={market.id}>
                <th scope="row">{market.label}</th>
                <td className="results-rate">{market.rate === null ? '–' : `${market.rate}%`}</td>
                <td className="results-bar"><div className={`results-split${market.settled ? "" : " is-empty"}`} aria-hidden="true"><i style={{ width: `${market.settled ? market.wins / market.settled * 100 : 0}%` }} /></div></td>
                <td data-label="Won">{market.wins}</td><td data-label="Lost">{market.losses}</td><td data-label="Skipped">{market.skipped}</td>
                <td data-label="Worst streak"><b>{rangeStreaks[market.id] ?? '–'}</b></td>
              </tr>)}</tbody>
            </table>
          </div>
          <p className="cp-note">Worst losing streak covers {streakDrawCount.toLocaleString()} draws{streakResetAt ? `, counted since tracking restarted on ${new Date(streakResetAt).toLocaleString()}` : ''}. Skips do not end a streak, and searching for a draw does not change it. <a href="gap-analysis.html">See streaks as charts</a></p>
        </section>

        {draws.length > 0 && <>
          <section className="cp-panel" aria-labelledby="results-wall"><h2 id="results-wall">Won and lost at a glance</h2>
            <p className="cp-lead">{visibleMarkets.length > 1 ? 'One row for each game, one square for each draw.' : `One square for each ${visibleMarkets[0]?.label} pick, left to right.`}</p>
            <ResultsWall key={marketFilter} predictions={visiblePredictions} markets={visibleMarkets} /></section>
          <section className="cp-panel" aria-labelledby="results-balls"><h2 id="results-balls">How often each ball came out</h2>
            <p className="cp-lead">Counted over {draws.length.toLocaleString()} draws. The dashed line is what luck gives every ball.</p><BallCounts rows={draws} /></section>
          {['all', 'hilo'].includes(marketFilter) && <TotalsPlot rows={draws} />}
        </>}

        <section aria-labelledby="results-draws">
          <div className="cp-head"><div><h2 id="results-draws">Draw by draw</h2>
            <p className="cp-lead">{visibleMarkets.length > 1 ? 'Open a draw to see every pick we made for it.' : `Our ${visibleMarkets[0]?.label} pick for each draw.`}</p></div>
            {generatedAt && <span className="results-updated">Updated {formatDate(generatedAt)}</span>}</div>

          {error && <div className="cp-message" role="alert">{error} <button type="button" className="btn btn-secondary" onClick={() => loadHistory()}>Try again</button></div>}
          {loading && !predictions.length && !error && <p className="cp-message" role="status" aria-busy="true">Loading the draws…</p>}
          {!loading && !error && predictions.length === 0 && <p className="cp-message">No finished draws yet. They appear here as soon as each result is recorded.</p>}
          {query && !loading && !error && predictions.length > 0 && visiblePredictions.length === 0 && <p className="cp-message">No draws match “{query}”. Try a different draw number.</p>}

          {!error && listed.length > 0 && <div className="cp-panel draw-panel">
            {visibleMarkets.length > 1 && <div className="draw-line draw-columns" aria-hidden="true"><span>Draw</span><span>Numbers</span><span>Total</span><span className="draw-marks">{visibleMarkets.map(market => <span key={market.id}>{market.short}</span>)}</span></div>}
            <ul className="draw-list">{listed.map(record => <DrawRow key={record.drawId} record={record} visibleMarkets={visibleMarkets} />)}</ul>
          </div>}

          {!error && listed.length > 0 && <div className="results-more">
            {listed.length < visiblePredictions.length
              ? <button className="btn btn-secondary" type="button" onClick={() => setShownDraws(count => count + DRAWS_AT_ONCE)}>Show {Math.min(DRAWS_AT_ONCE, visiblePredictions.length - listed.length)} more draws</button>
              : drawRange === 'all' && predictions.length < total && <button className="btn btn-secondary" type="button" onClick={() => { setShownDraws(count => count + DRAWS_AT_ONCE); loadHistory({ offset: predictions.length, append: true }); }} disabled={loadingMore}>{loadingMore ? 'Loading…' : 'Load older results'}</button>}
            <span>Showing {listed.length.toLocaleString()} of {visiblePredictions.length.toLocaleString()} draws</span>
          </div>}
        </section>

        <section aria-labelledby="results-tools" className="results-tools">
          <h2 id="results-tools">More tools</h2>
          <HistorySimulator />
          <DailyStreakHistory markets={markets} />
          <p className="cp-note">Past results don’t predict future draws.</p>
        </section>
      </div>
    </main>
  );
}

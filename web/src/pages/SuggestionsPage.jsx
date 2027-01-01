import React, { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../auth';
import GameplayPlan from '../components/GameplayPlan';
import PageBand from '../components/PageBand.jsx';
import SafestPlans from '../components/SafestPlans.jsx';
import './public-pages.css';
const LONG = { today: 'All draws today', week: 'Last 7 days' };
const NAMES = { ...Object.fromEntries([50, 100, 200, 500, 1000].map(n => [n, `Last ${n.toLocaleString()} draws`])), ...LONG };
export default function SuggestionsPage() {
  const [game, setGame] = useState('betzero');
  const [base, setBase] = useState('50'), [autoRefresh, setAutoRefresh] = useState(false);
  const revision = useRef(null), loadedRequest = useRef(null);
  const [limit, setLimit] = useState(100), [data, setData] = useState(null), [error, setError] = useState(''), [loading, setLoading] = useState(true), [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true, timer;
    const requestKey = `${limit}:${refresh}`;
    async function load() {
      if (!active) return;
      setLoading(true);
      try {
        const result = await apiRequest(`/public-suggestions?limit=${limit}`);
        if (active) { setData(result); revision.current = result.revision; loadedRequest.current = requestKey; setError(''); }
      } catch (e) { if (active) setError(e.message); }
      finally { if (active) setLoading(false); }
    }
    async function poll() {
      if (!active || !autoRefresh) return;
      try {
        const status = await apiRequest('/public-suggestions-status');
        if (active) {
          if (status.revision !== revision.current || loadedRequest.current !== requestKey) await load();
          else setError('');
        }
      } catch (e) { if (active) setError(e.message); }
      finally { if (active && autoRefresh) timer = setTimeout(poll, 3000); }
    }
    async function start() {
      if (loadedRequest.current !== requestKey) await load();
      else setLoading(false);
      if (active && autoRefresh) poll();
    }
    start();
    return () => { active = false; clearTimeout(timer); };
  }, [limit, refresh, autoRefresh]);
  const market = data?.markets.find(m => m.key === game);
  return <main className="cp-page suggest-page">
    <PageBand title="Strategy suggestions" text="Choose your game and base stake. Review when to enter, pause and resume.">
      <span>Checked against</span><strong>{data ? `${data.draws.toLocaleString()} draws` : '--'}</strong>{data?.fromDraw && <span>#{data.fromDraw} to #{data.toDraw}</span>}</PageBand>
    <div className="cp-wrap cp-body">
      <section aria-label="Recent history">
        <div className="cp-controls">
          <label className="cp-field">Draw window<select value={limit} onChange={e => setLimit(Number(e.target.value) || e.target.value)}>{[50, 100, 200, 500, 1000].map(n => <option key={n} value={n}>Last {n.toLocaleString()} draws</option>)}{Object.entries(LONG).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
          <button className="btn btn-secondary" onClick={() => setRefresh(n => n + 1)} disabled={loading}>{loading ? 'Refreshing...' : 'Refresh'}</button>
          <button type="button" className="btn btn-secondary" role="switch" aria-checked={autoRefresh} aria-label="Refresh after each settled draw" onClick={() => setAutoRefresh(value => !value)}>Auto refresh: {autoRefresh ? 'ON' : 'OFF'}</button>
        </div>
        <p className="cp-note">{autoRefresh ? 'Updates after each new settled result. Your base stake stays unchanged.' : 'Auto refresh is off. Press Refresh when you want the latest plan.'}
          {data && <> {data.requested ? `${data.draws} of ${data.requested} requested draws available.` : `${data.draws.toLocaleString()} draws available.`} Updated {new Date(data.generatedAt).toLocaleTimeString()}.{data.lastSettledAt && ` Latest result: ${new Date(data.lastSettledAt).toLocaleString()}.`}</>}</p>
      </section>
      {error && <p className="cp-message" role="alert">Could not refresh results: {error}{data ? ' Showing the last loaded snapshot.' : ''}</p>}
      {loading && !data && <p className="cp-message" role="status">Reading completed draws...</p>}
      <SafestPlans names={NAMES} onChoose={(plan, stake) => {
        setGame(plan.key); setLimit(plan.window); setBase(String(stake));
        document.getElementById('gameplan-title')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      }} />
      {data && <>
        {data.draws > 0 && <GameplayPlan markets={data.markets} game={game} onGameChange={setGame} base={base} onBaseChange={setBase} automationWindow={limit} automationDisabled={loading || !!error} />}
        {!data.draws ? <section className="cp-panel"><h2>Waiting for fresh results</h2><p className="cp-lead">Suggestions will appear as draws settle. Daily history resets can temporarily leave this page empty.</p></section>
          : market && <section aria-labelledby="game-numbers"><div className="cp-head"><div><h2 id="game-numbers">{market.name} in these draws</h2><p className="cp-lead">{market.suggestion}</p></div></div>
            <div className="cp-panel"><dl className="cp-stats">
              <div><dt>Win rate</dt><dd>{market.winRate === null ? '--' : `${market.winRate}%`}</dd></div>
              <div><dt>Wins / losses</dt><dd>{market.wins} <small>/</small> {market.losses}</dd></div>
              <div><dt>Current losing run</dt><dd>{market.currentLosses}</dd></div>
              <div><dt>Worst losing run</dt><dd>{market.worstLosses}</dd></div>
              <div><dt>Skipped / unavailable</dt><dd>{market.skipped}</dd></div>
            </dl></div>
            <p className="cp-note">{market.samples} settled picks{market.samples < 50 ? ', a small sample so far' : ''}.{market.gaps > 0 && ` ${market.gaps} gaps in draw history. Losing runs restart after each gap.`}</p></section>}
        <details className="cp-more"><summary>How history is reviewed</summary><p>Win rate uses wins divided by settled wins and losses. Skips are excluded. Losing runs carry across skips, but stop at missing draw IDs. All streaks shown here belong to the selected window, not the lifetime Telegram tracking period.</p><p>Entry rules compare waits of 0 to 4 losses and pauses after 1 to 3 played losses. Selection uses the oldest 70% of this window, requiring 30 played examples; the newer 30% requires at least 15. Both segments start fresh. Repeatedly changing windows can overfit the results. Monetary tables are separate illustrations, not a simulation of historical profit. Older results may reflect earlier prediction rules. The worst recorded run is not a limit on future losses.</p><p><a href="history.html">Explore results</a></p></details>
      </>}
    </div>
  </main>;
}

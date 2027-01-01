import GapSuggestion from '../components/GapSuggestion';
import BetZeroSingleGapPreview from '../components/BetZeroSingleGapPreview';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { losingStreakGaps } from '../losing-streak-gaps';
import PageBand, { GameTabs } from '../components/PageBand.jsx';
import { Bars } from '../components/PredictionGraphs.jsx';
import { GapBars, RunSkyline } from '../components/HistoryGraphs.jsx';
import { drawsInRange, lengthBars, runsInOrder } from '../history-graphs.js';
import { parseTimeHistory } from '../market-dashboard.js';
import './gap-analysis.css';
import { useMemberTools } from '../member-tools.js';
const API = import.meta.env.VITE_HISTORY_API_URL || '/api/public-history';
// The prediction history gives at most 1,000 draws and starts again at midnight. Longer ranges use the saved results, kept for 90 days.
const SAVED_API = API.replace(/public-history(?:\?.*)?$/, 'public-time-history');
const LONG = { today: 'All draws today', week: 'Last 7 days', all: 'All saved draws' };
const games = [['betzero','BetZero'],['bet49','Bet49'],['betzeroSingle','BetZero Single'],['rainbow','Rainbow'],['hilo','High / Low'],['totalColor','Total Color 3-way'],['totalColor1','Winning Color'],];
const fmt = n => n == null ? 'N/A' : Number.isInteger(n) ? n.toLocaleString() : n.toFixed(1);
// One line per streak length: how often it happened, and how many draws usually pass between two of them.
function Levels({ rows, selected, onSelect, wins }) {
  const most = Math.max(1, ...rows.map(r => r.count || 0)), word = wins ? 'win' : 'loss', words = wins ? 'wins' : 'losses';
  return <><div className="gap-level gap-level-head" aria-hidden="true"><span>In a row</span><span>Times it happened</span><span>Average gap</span></div>
    <div className="gap-levels">{rows.map(row => <button type="button" className="gap-level" key={row.level} aria-pressed={selected === row.level} onClick={() => onSelect(row.level)}
      aria-label={`${row.level} ${row.level === 1 ? word : words} in a row: ${fmt(row.count)} times, average gap ${fmt(row.average)} draws`}>
      <span>{row.level} {row.level === 1 ? word : words}</span><span className="gap-level-bar"><i style={{ width: `${(row.count || 0) / most * 82}%` }} /><b>{fmt(row.count)}</b></span><span>{row.average == null ? '–' : <><b>{fmt(row.average)}</b> draws</>}</span>
    </button>)}</div></>;
}
export default function GapAnalysisPage() {
  const { betting } = useMemberTools();
  const [market,setMarket]=useState('bet49'),[range,setRange]=useState('1000'),[view,setView]=useState('levels'),[level,setLevel]=useState(3);
  const [snapshot,setSnapshot]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
  const [autoRefresh,setAutoRefresh]=useState(false),[windowBusy,setWindowBusy]=useState(false);
  const saved=useRef(new Map());
  useEffect(()=>{
    if(!autoRefresh || loading || windowBusy)return;
    const tick=()=>{if(!document.hidden)setRefresh(n=>n+1);};
    const timer=setTimeout(tick,10000);
    document.addEventListener('visibilitychange',tick);
    return()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',tick);};
  },[autoRefresh,loading,windowBusy,refresh]);
  useEffect(()=>{
    let active=true;const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),LONG[range]?45000:15000);
    setLoading(true);setError('');
    (async()=>{try {
      if(LONG[range]){
        // The first load brings everything; later ones only the newest, with a few older in case one was finished late.
        const newest=Math.max(0,...[...saved.current.keys()].slice(-1));
        const answer=await fetch(`${SAVED_API}?days=90&after=${Math.max(0,newest-200)}`,{cache:'no-store',credentials:'include',signal:controller.signal});
        if(!answer.ok)throw new Error('History could not be loaded.');
        const draws=parseTimeHistory(await answer.json());
        if(!active)return;
        for(const d of draws)saved.current.set(d.drawId,d);
        setSnapshot({records:drawsInRange([...saved.current.values()],range),range,at:new Date().toISOString()});
        return;
      }
      const response=await fetch(`${API}?limit=${range}&offset=0&range=${range}`,{cache:'no-store',credentials:'include',signal:controller.signal});
      if(!response.ok)throw new Error('History could not be loaded.');
      const data=await response.json();if(!Array.isArray(data.predictions))throw new Error('History returned an incomplete response.');
      if(active)setSnapshot({records:data.predictions,range,at:new Date().toISOString()});
    }catch(e){if(active)setError('Unable to refresh history. Retry when your connection is available.');}finally{clearTimeout(timer);if(active)setLoading(false);}})();
    return()=>{active=false;controller.abort();clearTimeout(timer);};
  },[range,refresh]);
  const wins = market === 'betzeroSingle';
  const streakWord = wins ? 'win' : 'loss';
  const records=snapshot?.records || [];
  const report=useMemo(()=>losingStreakGaps(records,market,view,wins ? 'WIN' : 'LOSS'),[records,market,view]);
  const completed=useMemo(()=>losingStreakGaps(records,market,'completed',wins ? 'WIN' : 'LOSS'),[records,market]);
  const runs=useMemo(()=>runsInOrder(records,market),[records,market]);
  const chosen=report.rows.find(r=>r.level===level) || null;
  const selected=chosen || {level,count:0,gaps:[],ids:[],average:null,minimum:null,maximum:null,since:null};
  const recent=selected.gaps.slice(-30);
  const label=games.find(g=>g[0]===market)[1];
  const provisional=report.breaks>0||report.unresolved>0||report.boundaryRuns>0||report.lowerBound;
  const words = wins ? 'wins' : 'losses', levelName = `${level} ${level === 1 ? streakWord : words}`;
  return <main className="cp-page gap-page">
    <PageBand title="Gap analysis" text={wins ? 'How long winning streaks get, and how many draws pass between them.' : 'How long losing streaks get, and how many draws pass between them.'}>
      {snapshot && <><span>{label}, {report.pending ? `last known ${streakWord} run` : `current ${streakWord} run`}</span><strong>{report.lowerBound ? 'At least ' : ''}{report.run}</strong><span>Longest seen: {report.worst}</span></>}
    </PageBand>
    <div className="cp-wrap cp-body pg">
      <section className="gap-filters" aria-label="Filters">
        <GameTabs items={games} value={market} onChange={setMarket} />
        <div className="cp-controls">
          <label className="cp-field">How many draws<select value={range} onChange={e=>setRange(e.target.value)}>{[100,200,500,1000].map(n=><option key={n} value={n}>Last {n.toLocaleString()} draws</option>)}{Object.entries(LONG).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
          <label className="cp-field">How to count<select value={view} onChange={e=>setView(e.target.value)}><option value="levels">Every {streakWord} level reached</option><option value="completed">Finished streaks only</option></select></label>
          <button type="button" className="btn btn-secondary" disabled={loading||windowBusy} onClick={()=>setRefresh(n=>n+1)}>{loading?'Loading…':'Refresh'}</button>
          <button type="button" className="btn btn-secondary" aria-pressed={autoRefresh} onClick={()=>setAutoRefresh(v=>!v)}>Auto refresh: {autoRefresh?'On':'Off'}</button>
        </div>
        <p className="cp-note" role="status">{snapshot&&loading&&snapshot.range!==range?`Loading ${LONG[range]?LONG[range].toLowerCase():`the last ${Number(range).toLocaleString()} draws`}…`:snapshot?`${report.count.toLocaleString()} draws loaded, #${report.first || '?'} to #${report.latest || '?'}. Updated ${new Date(snapshot.at).toLocaleTimeString()}.`:'Loading the draws…'}{provisional&&!(loading&&snapshot?.range!==range)?' Some draws are missing or unfinished, so counts may be a little low.':''}</p>
      </section>
      {error&&<p role="alert" className="cp-message">{error} {snapshot?'The last charts stay on screen.':''}</p>}

      <section aria-labelledby="gap-runs-title"><div className="cp-panel"><h2 id="gap-runs-title">The newest runs, in order</h2>
        <p className="cp-lead">The latest runs that fit on your screen. Losing runs rise and winning runs fall. The yellow ones reached the streak length you chose below.</p>
        {runs.length?<RunSkyline runs={runs} level={level} type={wins?'WIN':'LOSS'} />:<p className="gap-empty">{loading?'Loading…':'No finished picks in these draws.'}</p>}</div></section>

      <section aria-labelledby="gap-levels-title">
        <div className="cp-head"><div><h2 id="gap-levels-title">{wins ? 'Winning' : 'Losing'} streaks by length</h2><p className="cp-lead">Choose a line to see its details below. “Average gap” is how many draws usually pass before it happens again.</p></div></div>
        <div className="gap-main">
          <div className="cp-panel">{report.rows.length?<Levels wins={wins} rows={report.rows} selected={level} onSelect={setLevel} />:<p className="gap-empty">{loading?'Loading…':`No ${wins ? 'winning' : 'losing'} streaks seen in these draws.`}</p>}</div>
          <div className="cp-panel"><h3>How long finished streaks were</h3><Bars bars={lengthBars(completed.rows)} axis={`${wins ? 'Wins' : 'Losses'} in a row`} label="Finished streaks by length" tip={b=><><strong>{b.label} in a row</strong><span>Happened {b.count} {b.count===1?'time':'times'}</span></>} /></div>
        </div>
      </section>

      <section aria-labelledby="gap-one-title">
        <div className="cp-head"><div><h2 id="gap-one-title">{levelName} in a row</h2><p className="cp-lead">Happened {selected.count.toLocaleString()} {selected.count === 1 ? 'time' : 'times'} in these draws.{selected.ids.length?` The latest was draw #${selected.ids.at(-1)}.`:''}</p></div>
          <label className="cp-field gap-level-field">Streak length<input type="number" min="1" max={Math.max(100,report.worst)} value={level} onChange={e=>setLevel(Math.max(1,Math.min(Math.max(100,report.worst),Math.floor(Number(e.target.value))||1)))} /></label></div>
        <div className="cp-panel gap-trend">
          <dl className="cp-stats">{[['Average gap',selected.average],['Shortest gap',selected.minimum],['Longest gap',selected.maximum],['Draws since the last one',selected.since]].map(([name,n])=><div key={name}><dt>{name}</dt><dd>{fmt(n)} <small>draws</small></dd></div>)}</dl>
          <h3>{recent.length > 1 ? `The last ${recent.length} gaps` : 'Recent gaps'}</h3>
          {recent.length?<><GapBars gaps={recent} average={selected.average} />
            <p className="cp-note">Each bar is the number of draws between two streaks. The yellow line is the average of all {selected.gaps.length.toLocaleString()} gaps. A long gap does not make a win due.</p>
            <details className="gap-values"><summary>Show the exact numbers and draw IDs</summary><p>Recent gaps: {recent.join(', ')} draws.</p><p>{selected.ids.length>200?'The latest 200 draw IDs':'Draw IDs'}: {selected.ids.slice(-200).map(n=>`#${n}`).join(', ')}</p></details></>:<p className="gap-empty">This streak has to happen at least twice before there is a gap to show.</p>}
        </div>
      </section>

      <div className="gap-window">
        {market === 'betzeroSingle'
          ? <BetZeroSingleGapPreview onBusy={setWindowBusy} key={`${market}:${level}`} records={records} level={level} loading={loading || !!error} autoRefresh={autoRefresh} snapshotAt={snapshot?.at} />
          : <GapSuggestion key={`${market}:${level}`} snapshotAt={snapshot?.at} autoRefresh={autoRefresh} onBusy={setWindowBusy} level={level} records={records} market={market} label={label} loading={loading || !!error} />}
      </div>

      <details className="cp-more"><summary>How these numbers are worked out</summary>
        <p><b>Counting.</b> With “Every {streakWord} level reached”, four {words} in a row count once at 1, 2, 3 and 4. With “Finished streaks only”, they count only at 4, when the opposite result ends the streak. Unfinished streaks are separate. The ring always uses finished streaks, so nothing is counted twice.</p>
        <p><b>Gaps.</b> The difference between draw IDs, including skipped draws. Skips neither add to nor end a streak. Missing or unresolved records break it. Streaks whose beginning is unknown are left out.</p>
        <p><b>Coverage.</b> {report.breaks} breaks in the history, {report.unresolved} unresolved or conflicting rows, and {report.boundaryRuns} cut-off streaks left out. Results are kept for 90 days, so “All saved draws” goes back as far as that. These numbers describe the loaded draws only, not all time, and owner streak resets do not change them.</p>
        {betting && <p><b>Automation.</b> {wins ? 'Single rollover starts on eligible predictions and uses winning-streak gaps or a manually saved draw count. A loss ends its run; collection also ends it. Other gap automation follows its own window rules. ' : ''}Automation uses up to 100 continuous gaps to set each playing window, rounded up to whole draws. {!wins && 'It plays every eligible draw and recalculates at each window end without resetting recovery. '}This page may use a different history window, so its average may differ from the live one.</p>}
        <p><b>Refreshing.</b> Auto refresh runs every 10 seconds and pauses while this tab is hidden or settings are saving. Refreshing never changes settings or places bets.</p>
      </details>
    </div>
  </main>;
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { timePerformance } from '../time-performance';
import PageBand, { GameTabs } from '../components/PageBand.jsx';
import './time-analysis.css';
const API=import.meta.env.VITE_HISTORY_API_URL||'/api/public-history';
// The site keeps 30 days of per-draw outcomes for this page (the public history resets daily).
const TIME_API=API.replace(/public-history(?:\?.*)?$/,'public-time-history');
const OUTCOME={W:'WIN',L:'LOSS',S:'SKIP'};
const games=[['betzero','BetZero'],['betzeroSingle','BetZero Single'],['bet49','Bet49'],['rainbow','Rainbow'],['hilo','High / Low'],['totalColor','Total Color 3-way'],['totalColor1','Winning Color']];
// How a win rate compares with what random picks of the same kind win on the same draws.
const LUCK_LABEL={above:'Above luck',below:'Below luck',luck:'Within luck',small:'Too few results to compare'};
const pct=n=>n==null?'—':`${(n*100).toFixed(1)}%`;
const hour=n=>`${String(n).padStart(2,'0')}:00`;
const date=n=>n?new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Lagos',dateStyle:'medium',timeStyle:'short'}).format(n):'—';
const until=h=>`${hour(h)} to ${hour((h+1)%24)}`;
const VERDICT={above:'Better than luck so far',below:'Worse than luck so far',luck:'About the same as luck',small:'Too few results to compare with luck'};
// Win rate for each hour. Bars start at zero, so small differences look as small as they are.
function HourChart({bins,luck,selected,currentHour,onSelect}){
 const top=Math.max(.01,luck||0,...bins.map(r=>r.rate||0));
 return <div className="hour-chart" style={luck==null?undefined:{'--luck':luck/top}}>{bins.map(r=><button type="button" key={r.hour} className={r.hour===currentHour?'is-now':''} aria-pressed={r.hour===selected} onClick={()=>onSelect(r.hour)} aria-label={`${until(r.hour)} Nigeria time, win rate ${pct(r.rate)} from ${r.n} results${r.hour===currentHour?', the current hour':''}`}>
  <strong>{r.rate==null?'–':(r.rate*100).toFixed(0)+'%'}</strong><span className="hour-track"><i style={{'--rate':(r.rate||0)/top}}/></span><span className="hour-name">{String(r.hour).padStart(2,'0')}</span><small>{r.n.toLocaleString()}</small></button>)}</div>;
}
export default function TimeAnalysisPage(){
 const [rankBy,setRankBy]=useState('reliable'),[minResults,setMinResults]=useState(20);
 const [market,setMarket]=useState('betzero'),[days,setDays]=useState(0),[selected,setSelected]=useState(0);
 const [snapshot,setSnapshot]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[auto,setAuto]=useState(true),[refresh,setRefresh]=useState(0),[now,setNow]=useState(Date.now);
 const manual=useRef(null), kept=useRef(new Map()), lastDraw=useRef(0);
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
 useEffect(()=>{
  let disposed=false,inFlight=false,timer,controller,failures=0;
  async function load(){
   if(disposed||inFlight)return;
   clearTimeout(timer);inFlight=true;setBusy(true);controller=new AbortController();
   const timeout=setTimeout(()=>controller.abort(),15000);
   try{
    // The first load brings the last 30 days; later refreshes only ask for newer draws.
    const response=await fetch(`${TIME_API}?days=30&after=${lastDraw.current}`,{credentials:'include',cache:'no-store',signal:controller.signal});
    if(!response.ok)throw new Error(response.status===401||response.status===403?'Sign in to access the available history.':'History refresh failed.');
    const data=await response.json();if(!Array.isArray(data.rows)||!Array.isArray(data.markets))throw new Error('History response is incomplete.');
    for(const [drawId,drawDate,codes,chances] of data.rows){
     const parts=typeof chances==='string'?chances.split(','):null;
     kept.current.set(drawId,{drawId,drawDate,result:Object.fromEntries(data.markets.map((m,i)=>[m,OUTCOME[codes[i]]||'PENDING'])),
      luck:parts&&Object.fromEntries(data.markets.map((m,i)=>[m,parts[i]?Number(parts[i]):null]))});
     lastDraw.current=Math.max(lastDraw.current,drawId);
    }
    if(!disposed){setSnapshot({records:[...kept.current.values()],at:Date.now()});setError('');failures=0;}
   }catch(e){if(!disposed){setError(e.name==='AbortError'?'History request timed out.':e.message);failures++;}}
   finally{clearTimeout(timeout);inFlight=false;if(!disposed){setBusy(false);if(auto&&!document.hidden)timer=setTimeout(load,Math.min(120000,15000*2**failures));}}
  }
  const visible=()=>{clearTimeout(timer);if(auto&&!document.hidden)load();};
  manual.current=load;load();document.addEventListener('visibilitychange',visible);
  return()=>{disposed=true;clearTimeout(timer);controller?.abort();document.removeEventListener('visibilitychange',visible);manual.current=null;};
 },[auto,refresh]);
 const report=useMemo(()=>timePerformance(snapshot?.records||[],market,days,snapshot?.at||Date.now()),[snapshot,market,days]);
 // When the kept history is shorter than the chosen filter, the filter shows all of it: say so.
 const keptFrom=useMemo(()=>timePerformance(snapshot?.records||[],market,0,snapshot?.at||Date.now()).first,[snapshot,market]);
 const keptDays=keptFrom?((snapshot?.at||Date.now())-keptFrom)/86400000:0;
 // The three best hours for the selected game and time filter, recalculated on every refresh.
 // "Most reliable" ranks by the lower end of the 95% interval, so a tiny lucky sample cannot lead.
 const best=useMemo(()=>report.bins.filter(b=>b.n>=minResults&&b.n>0)
  .map(b=>({...b,score:rankBy==='rate'?b.rate:b.interval[0]}))
  .sort((a,b)=>b.score-a.score||b.n-a.n||a.hour-b.hour).slice(0,3),[report,rankBy,minResults]);
 const gameName=games.find(g=>g[0]===market)?.[1]||market;
 const shortHistory=!!keptFrom&&(days?keptDays<days:keptDays<30);
 const b=report.bins[selected], total=report.bins.reduce((a,r)=>a+r.n,0),wins=report.bins.reduce((a,r)=>a+r.wins,0);
 const currentHour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Lagos',hour:'2-digit',hourCycle:'h23'}).format(now));
 const stale=!!error||!snapshot||now-snapshot.at>60000;
 return <main className="cp-page time-page">
  <PageBand title="Time analysis" text="How each game has done at every hour of the day, in Nigeria time.">
   <span>Nigeria time now</span><strong>{new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Lagos',timeStyle:'medium',hourCycle:'h23'}).format(now)}</strong><span>{busy&&!snapshot?'Loading results':stale&&!busy?'Results out of date':auto?'Results refresh on their own':'Auto refresh is off'}</span>
  </PageBand>
  <div className="cp-wrap cp-body">
  <section className="time-filters" aria-label="Filters">
   <GameTabs items={games} value={market} onChange={setMarket}/>
   <div className="cp-controls"><label className="cp-field">Results from<select value={days} onChange={e=>setDays(Number(e.target.value))}><option value={0}>All kept history (30 days)</option><option value={1}>Last 24 hours</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option></select></label><button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>manual.current?.()}>Refresh now</button><button type="button" className="btn btn-secondary" aria-pressed={auto} onClick={()=>setAuto(v=>!v)}>Auto refresh: {auto?'On':'Off'}</button></div>
   <p className="cp-note" role="status">{snapshot?`Updated ${date(snapshot.at)}. ${snapshot.records.length.toLocaleString()} draws loaded.`:'Loading past results…'}{shortHistory&&` History is kept since ${date(keptFrom)} (${keptDays<1?`${Math.max(1,Math.round(keptDays*24))} hours`:`${keptDays.toFixed(1)} days`}), so this shows all of it.`}</p>
  </section>
  {error&&<p className="cp-message" role="alert">{error} The last results stay on screen. <button type="button" className="btn btn-secondary" onClick={()=>setRefresh(n=>n+1)} disabled={busy}>Try again</button></p>}

  <section aria-labelledby="time-luck-title"><div className="cp-panel">
   <h2 id="time-luck-title" className={report.overall.vsLuck==='above'?'cp-win':report.overall.vsLuck==='below'?'cp-loss':undefined}>{gameName}: {report.overall.vsLuck?VERDICT[report.overall.vsLuck].toLowerCase():'no luck comparison yet'}</h2>
   <p className="cp-lead">{!report.overall.luckN?'Draws saved from now on carry each pick’s chance of winning, so this comparison fills in as new results settle.':report.overall.vsLuck==='above'?'The gap is larger than chance usually gives (95% test). Keep watching: it has to last.':report.overall.vsLuck==='below'?'Our picks did worse than random picks would, by more than chance usually gives (95% test).':report.overall.vsLuck==='small'?'There are too few results in this filter to compare fairly.':'The gap is small enough to be chance, so these results do not show an edge over random picks.'}</p>
   <dl className="cp-stats"><div><dt>Our win rate</dt><dd>{pct(total?wins/total:null)}</dd></div><div><dt>Random picks would win</dt><dd>{report.overall.luckN?pct(report.overall.luck):'—'}</dd></div><div><dt>Picks won</dt><dd>{wins.toLocaleString()} <small>of {total.toLocaleString()}</small></dd></div><div><dt>Hours with results</dt><dd>{report.bins.filter(r=>r.n).length} <small>of 24</small></dd></div></dl>
  </div></section>

  <section aria-labelledby="time-best-title">
   <div className="cp-head"><div><h2 id="time-best-title">Top 3 hours right now</h2><p className="cp-lead">Past results only: a good hour so far does not mean its next draws will win.</p></div><div className="cp-controls"><label className="cp-field">Rank by<select value={rankBy} onChange={e=>setRankBy(e.target.value)}><option value="reliable">Most reliable win rate</option><option value="rate">Highest win rate</option></select></label><label className="cp-field">Results needed per hour<select value={minResults} onChange={e=>setMinResults(Number(e.target.value))}>{[5,10,20,30,50].map(n=><option key={n} value={n}>At least {n}</option>)}</select></label></div></div>
   {best.length?<ol className="time-best">{best.map((b,i)=><li key={b.hour}><button type="button" onClick={()=>setSelected(b.hour)} aria-pressed={b.hour===selected}>
    <span className="time-rank">{i+1}</span><span className="time-best-hour">{until(b.hour)}</span><strong>{pct(b.rate)}</strong>
    <span className="time-best-facts"><span>Luck alone</span><b>{pct(b.luck)}</b><span>Compared with luck</span><b className={b.vsLuck==='above'?'cp-win':b.vsLuck==='below'?'cp-loss':undefined}>{LUCK_LABEL[b.vsLuck]||'No data yet'}</b><span>Worst losing run</span><b>{b.worst} in a row</b><span>Results</span><b>{b.wins.toLocaleString()} won, {b.losses.toLocaleString()} lost</b></span></button></li>)}</ol>
   :<p className="cp-message">No hour has {minResults} settled results yet for {gameName} in this time filter. Choose a lower number, or a longer time filter once more history is kept.</p>}
  </section>

  <section aria-labelledby="time-hours-title">
   <div className="cp-head"><div><h2 id="time-hours-title">Win rate by hour</h2><p className="cp-lead">Choose an hour to see its details. The small number is how many results it has.</p></div>{report.overall.luck!=null&&<span className="time-luck-key"><i aria-hidden="true"/>Luck, {pct(report.overall.luck)}</span>}</div>
   <div className="cp-panel"><HourChart bins={report.bins} luck={report.overall.luck} selected={selected} currentHour={currentHour} onSelect={setSelected}/>
   <div className="time-detail" aria-live="polite"><div><h3>{until(selected)}{selected===currentHour&&<small> The current hour</small>}</h3><p><strong>{pct(b.rate)}</strong> won</p></div>
    <dl><div><dt>Won and lost</dt><dd>{b.wins.toLocaleString()} won, {b.losses.toLocaleString()} lost</dd></div><div><dt>Random picks would win</dt><dd>{b.luckN?`${pct(b.luck)} (${LUCK_LABEL[b.vsLuck].toLowerCase()})`:'Not available yet'}</dd></div><div><dt>Likely true win rate (95%)</dt><dd>{b.interval?`${pct(b.interval[0])} to ${pct(b.interval[1])}`:'Not available'}</dd></div><div><dt>Worst losing run</dt><dd>{b.worst} in a row</dd></div><div><dt>Skipped / unresolved</dt><dd>{b.skips} / {b.pending}</dd></div></dl></div>
   {b.n<30&&<p className="cp-note">This hour has very few results, so its win rate can swing a lot.</p>}</div>
  </section>

  <details className="cp-more"><summary>How these numbers are worked out</summary>
   <p><b>Top 3 hours.</b> Worked out again on every refresh from the game and time filter you chose. “Most reliable” ranks by the low end of each hour’s 95% range, so a small lucky sample does not lead. “Highest win rate” uses the plain win rate; hours with few results can look better than they are. An hour is only marked above luck when the gap is too large to be chance across all 24 hours.</p>
   <p><b>What is covered.</b> {date(report.first)} to {date(report.last)} Nigeria time. {report.hourOnly>0&&`${report.hourOnly.toLocaleString()} records have hour-only Nigeria-time dates, so coverage times mark hour boundaries, not exact draw times. Rolling filters include the overlapping boundary hour. `}The site keeps the last 30 days of results for this page. {report.invalid} invalid or ambiguous timestamps/IDs and {report.conflicts} conflicting duplicate draws are left out.</p>
   <p><b>Win rates.</b> Only clear wins and losses count. Ranges use the Wilson method and assume independent trials; comparing many hours can produce apparent differences by chance. Strategy changes and incomplete history can also affect comparisons.</p>
   <p><b>Losing runs.</b> Counted within each continuous dated hour, breaking at missing draws or unresolved results. Skips do not add to the run. These cover this window, not all time.</p>
   <p><b>Luck.</b> The exact chance each pick had of winning if every set of six balls is equally likely, averaged over the same settled draws. This page only reads history. It never changes predictions, settings or bets.</p>
  </details>
  {total===0&&snapshot&&<p className="cp-message">No settled results are available for this selection.</p>}
  </div>
 </main>;
}

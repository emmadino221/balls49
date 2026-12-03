import React, { useEffect, useMemo, useRef, useState } from 'react';
import { timePerformance } from '../time-performance';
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
 return <main className="page-wrap time-page">
  <header className="time-hero"><div className="time-orbit" aria-hidden="true"/><div className="time-hero-copy"><span className="overline">THE HISTORY / THROUGH TIME</span><h1>Every hour.<br/><em>A different perspective.</em></h1><p>Explore recorded outcomes across the day. Historical observations, never a schedule for future wins.</p></div><div className="time-clock"><span>NIGERIA · UTC+01:00</span><strong>{new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Lagos',timeStyle:'medium',hourCycle:'h23'}).format(now)}</strong><small>Your device clock — not a draw countdown</small><span className="time-status">{busy?'REFRESHING':stale?'STALE DATA':auto?'AUTO REFRESH ON':'MANUAL SNAPSHOT'}</span></div></header>
  <section className="content-card time-controls"><label>Game<select value={market} onChange={e=>setMarket(e.target.value)}>{games.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label><label>Time filter<select value={days} onChange={e=>setDays(Number(e.target.value))}><option value={0}>All kept history (30 days)</option><option value={1}>Last 24 hours</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option></select></label><button className="btn btn-primary" disabled={busy} onClick={()=>manual.current?.()}>Refresh now</button><button className="btn btn-secondary" aria-pressed={auto} onClick={()=>setAuto(v=>!v)}>Auto refresh: {auto?'ON':'OFF'}</button>{shortHistory&&<p className="time-coverage-note" role="status">The site has kept history since {date(keptFrom)} ({keptDays<1?`${Math.max(1,Math.round(keptDays*24))} hours`:`${keptDays.toFixed(1)} days`}), so this filter shows all of it. Longer filters fill in day by day, up to 30 days.</p>}</section>
  {error&&<p className="content-card" role="alert">{error} Existing charts retain their last snapshot. <button className="btn btn-secondary" onClick={()=>setRefresh(n=>n+1)} disabled={busy}>Retry</button></p>}
  <p className="time-caption" role="status">{snapshot?`Updated ${date(snapshot.at)} Nigeria time · ${snapshot.records.length} records loaded.`:'Loading historical results…'} {auto?'Refreshes every 15 seconds after completion; pauses in hidden tabs.':'Auto refresh is paused.'}</p>
  <section className="content-card time-best" aria-labelledby="time-best-title"><div className="time-heading"><div><span className="overline">BEST HOURS · {gameName.toUpperCase()}</span><h2 id="time-best-title">Top 3 hours right now</h2></div><div className="time-best-controls"><label>Rank by<select value={rankBy} onChange={e=>setRankBy(e.target.value)}><option value="reliable">Most reliable win rate</option><option value="rate">Highest win rate</option></select></label><label>Minimum results per hour<select value={minResults} onChange={e=>setMinResults(Number(e.target.value))}>{[5,10,20,30,50].map(n=><option key={n} value={n}>{n}</option>)}</select></label></div></div>
  <p className="time-best-help">Worked out again on every refresh from the game and time filter above, so the list changes when other hours start doing better. {rankBy==='reliable'?'Most reliable ranks by the win rate each hour can be trusted to reach (the low end of its 95% range), so a small lucky sample does not lead.':'Highest win rate ranks by the raw win rate; hours with few results can look better than they are.'} Each card also shows what random picks would win in that hour; an hour is only marked above luck when the gap is too large to be chance across all 24 hours.</p>
  {best.length?<ol className="time-best-list">{best.map((b,i)=><li key={b.hour}><button type="button" onClick={()=>setSelected(b.hour)} aria-pressed={b.hour===selected} aria-label={`Number ${i+1}: ${hour(b.hour)} to ${hour((b.hour+1)%24)}, win rate ${pct(b.rate)} from ${b.n} results, worst losing run ${b.worst}, random picks would win ${pct(b.luck)}, ${LUCK_LABEL[b.vsLuck]||'no luck data yet'}. Show details.`}><span className="time-best-rank">{i+1}</span><span className="time-best-hour">{hour(b.hour)} – {hour((b.hour+1)%24)}</span><strong className="time-best-rate">{pct(b.rate)}</strong><span className="time-best-worst">Worst losing run: <b>{b.worst}</b> in a row</span><span className={`time-best-luck is-${b.vsLuck||'none'}`}>Luck alone: <b>{pct(b.luck)}</b> · {LUCK_LABEL[b.vsLuck]||'No luck data yet'}</span><small>{b.wins} wins / {b.losses} losses · {b.n} results{b.interval?` · 95% range ${pct(b.interval[0])} – ${pct(b.interval[1])}`:''}</small></button></li>)}</ol>
  :<p className="time-best-empty">No hour has {minResults} settled results yet for {gameName} in this time filter. Choose a lower minimum, or a longer time filter once more history is kept.</p>}
  <p className="time-best-note">Past results only: a good hour so far does not mean the next draws in it will win.</p></section>
  <section className={`content-card time-luck is-${report.overall.vsLuck||'none'}`} aria-labelledby="time-luck-title"><div><span className="overline">COMPARED WITH LUCK · {gameName.toUpperCase()}</span><h2 id="time-luck-title">{report.overall.vsLuck?LUCK_LABEL[report.overall.vsLuck]:'Luck comparison not available yet'}</h2></div>
  {report.overall.luckN?<p>Over {report.overall.luckN.toLocaleString()} settled results, {gameName} won <b>{pct(report.overall.luckRate)}</b>. Random picks of the same kind would have won <b>{pct(report.overall.luck)}</b> on the same draws. {report.overall.vsLuck==='above'?'The gap is larger than chance usually gives (95% test). Keep watching: it has to last.':report.overall.vsLuck==='below'?'The picks are doing worse than random picks would, by more than chance usually gives (95% test).':report.overall.vsLuck==='small'?'There are too few results in this filter to compare fairly.':'The gap is within what chance gives, so these results do not show an edge over random picks.'}</p>
  :<p>Draws saved from now on carry each pick's chance of winning, so this comparison fills in as new results settle.</p>}</section>
  <section className="time-kpis">{[['Evaluated',total.toLocaleString()],['Recorded wins',wins.toLocaleString()],['Observed win rate',pct(total?wins/total:null)],['Hours with results',`${report.bins.filter(r=>r.n).length} / 24`]].map(([label,value])=><article className="content-card" key={label}><span>{label}</span><strong>{value}</strong></article>)}</section>
  <section className="content-card"><div className="time-heading"><div><span className="overline">24-HOUR OBSERVATORY</span><h2>Historical win-rate map</h2></div><span>Outline marks the current hour</span></div><p>Select an hour to inspect its results. Colour intensity shows observed win rate; it is not a recommendation.</p><div className="time-heatmap">{report.bins.map(r=><button key={r.hour} className={`${r.hour===currentHour?'is-current ':''}${r.hour===selected?'is-selected':''}`} style={{'--heat':r.rate==null?'0%':`${15+r.rate*65}%`}} aria-pressed={r.hour===selected} onClick={()=>setSelected(r.hour)} aria-label={`${hour(r.hour)} Nigeria time, ${r.n} evaluated, win rate ${pct(r.rate)}`}><span>{hour(r.hour)}</span><strong>{pct(r.rate)}</strong><small>{r.n} results</small><small>{!r.n?'No data':r.n<30?'Small sample':'Observed sample'}</small></button>)}</div></section>
  <div className="time-detail-grid"><section className="content-card"><span className="overline">SELECTED HOUR · NIGERIA TIME</span><h2>{hour(selected)} – {hour((selected+1)%24)}</h2><div className="time-rate">{pct(b.rate)}</div><p>Observed win rate · {b.n} settled predictions</p><div className="time-split" role="img" aria-label={`${b.wins} wins and ${b.losses} losses`}><i style={{width:`${b.n?b.wins/b.n*100:0}%`}}/></div><p>{b.wins} wins / {b.losses} losses</p><dl className="time-facts"><div><dt>95% uncertainty interval</dt><dd>{b.interval?`${pct(b.interval[0])} – ${pct(b.interval[1])}`:'Not available'}</dd></div><div><dt>Skipped / unresolved</dt><dd>{b.skips} / {b.pending}</dd></div><div><dt>Longest observed loss run*</dt><dd>{b.worst}</dd></div><div><dt>Random picks would win</dt><dd>{b.luckN?`${pct(b.luck)} · ${LUCK_LABEL[b.vsLuck]}`:'Not available yet'}</dd></div></dl><p>{b.n<30?'Small or empty sample: comparisons are especially uncertain.':'More observations improve precision, but do not establish a predictive advantage.'}</p></section>
  <section className="content-card"><span className="overline">SAMPLE SIZE MATTERS</span><h2>Results by hour</h2><div className="time-volume">{report.bins.map(r=><button key={r.hour} onClick={()=>setSelected(r.hour)} aria-label={`${hour(r.hour)}: ${r.n} results`} aria-pressed={r.hour===selected}><span>{String(r.hour).padStart(2,'0')}</span><i><b style={{width:`${r.n/Math.max(1,...report.bins.map(v=>v.n))*100}%`}}/></i><strong>{r.n}</strong></button>)}</div></section></div>
  <section className="content-card"><h2>What this view can tell you</h2><p>Coverage: {date(report.first)} to {date(report.last)} Nigeria time. {report.hourOnly>0&&`${report.hourOnly} records have hour-only Nigeria-time dates; coverage times mark hour boundaries, not exact draw times. Rolling filters include the overlapping boundary hour. `}The site keeps the last 30 days of results for this page. {report.invalid} invalid or ambiguous timestamps/IDs and {report.conflicts} conflicting duplicate draws excluded.</p><p>Only explicit WIN and LOSS outcomes enter win rates. Unknown outcomes stay unresolved. Intervals use the Wilson method and assume independent trials; comparing many hours can produce apparent differences by chance. Strategy changes and incomplete history can also affect comparisons.</p><p>*Loss runs are counted within each continuous dated hour, breaking at missing draws or unresolved results. SKIPs do not increase the run. These are window statistics, not all-time strategy streaks. Luck figures are the exact chance each pick had of winning if every set of six balls is equally likely, averaged over the same settled draws; hours use a stricter test than the overall result because 24 hours are compared at once. This page reads history only and never changes predictions, settings or bets.</p>{total===0&&<p>No settled, reliably timestamped results are available for this selection.</p>}</section>
 </main>;
}

// Descriptive only. Ambiguous timestamps and conflicting duplicates are excluded.
export function timePerformance(records, market, days, now = Date.now()) {
  const bins = Array.from({length:24}, (_,hour)=>({hour,wins:0,losses:0,skips:0,pending:0,worst:0,run:0}));
  const unique = new Map(); let invalid=0, conflicts=0;
  for (const r of records) {
    const id=Number(r.drawId), raw=r.drawDate;
    const time=typeof raw==='string' && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw) ? Date.parse(raw) : NaN;
    if (!Number.isSafeInteger(id)||id<1||!Number.isFinite(time)||time>now) {invalid++;continue;}
    const item={id,time,result:r.result?.[market]||'PENDING'};
    if(unique.has(id)) { const old=unique.get(id); if(old && (old.time!==time||old.result!==item.result)){unique.set(id,null);conflicts++;} }
    else unique.set(id,item);
  }
  const rows=[...unique.values()].filter(Boolean).filter(r=>!days||r.time>=now-days*86400000).sort((a,b)=>a.id-b.id);
  let previous=null;
  for(const r of rows) {
    const local=new Date(r.time+3600000), hour=local.getUTCHours(), day=local.toISOString().slice(0,10), b=bins[hour];
    if(!previous||r.id!==previous.id+1||hour!==previous.hour||day!==previous.day||r.time<previous.time) b.run=0;
    if(r.result==='WIN'){b.wins++;b.run=0;}
    else if(r.result==='LOSS'){b.losses++;b.run++;b.worst=Math.max(b.worst,b.run);}
    else if(r.result==='SKIP')b.skips++;
    else {b.pending++;b.run=0;}
    previous={...r,hour,day};
  }
  for(const b of bins){
    b.n=b.wins+b.losses; b.rate=b.n?b.wins/b.n:null;
    if(b.n){const z=1.96,p=b.rate,n=b.n,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;b.interval=[c-h,c+h];}
  }
  return {bins,invalid,conflicts,count:rows.length,first:rows.length?Math.min(...rows.map(r=>r.time)):null,last:rows.length?Math.max(...rows.map(r=>r.time)):null};
}

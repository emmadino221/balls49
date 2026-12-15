// Descriptive only. Legacy provider dates use Nigeria time; truncated minutes
// are never interpreted as complete timestamps. Their date/hour bucket survives.
export function historyTime(raw) {
  if(typeof raw!=='string')return null;
  if(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)) {
    const time=Date.parse(raw);return Number.isFinite(time)?{time,hourOnly:false}:null;
  }
  const match=/^(\d{2})-([A-Z]{3})-(\d{4}) (\d{2}):\d{1,2}(?::\d{2})?$/i.exec(raw);
  if(!match)return null;
  const month=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'].indexOf(match[2].toUpperCase());
  const day=Number(match[1]),year=Number(match[3]),hour=Number(match[4]);
  if(month<0||hour>23||year<2000)return null;
  const local=Date.UTC(year,month,day,hour),check=new Date(local);
  if(check.getUTCFullYear()!==year||check.getUTCMonth()!==month||check.getUTCDate()!==day)return null;
  return {time:local-3600000,hourOnly:true};
}
// How far a win count sits from what luck gives, in standard errors. One overall test uses 1.96
// (95%). Each hour uses 3.09 instead: with 24 hours compared at once, about one hour in two
// samples would pass 1.96 by chance alone; 3.09 keeps the chance of any false pass near 5%.
const OVERALL_Z=1.96, HOUR_Z=3.09, MIN_LUCK_RESULTS=20;
function luckVerdict({luckN,luckWins,luckSum,luckVar},limit){
  if(!luckN)return {luck:null,luckN:0,vsLuck:null,luckZ:null};
  const z=luckVar>0?(luckWins-luckSum)/Math.sqrt(luckVar):0;
  const vsLuck=luckN<MIN_LUCK_RESULTS?'small':z>=limit?'above':z<=-limit?'below':'luck';
  return {luck:luckSum/luckN,luckRate:luckWins/luckN,luckN,vsLuck,luckZ:z};
}
export function timePerformance(records, market, days, now = Date.now()) {
  const bins = Array.from({length:24}, (_,hour)=>({hour,wins:0,losses:0,skips:0,pending:0,worst:0,run:0,luckN:0,luckWins:0,luckSum:0,luckVar:0}));
  const unique = new Map(); let invalid=0, conflicts=0;
  for (const r of records) {
    const id=Number(r.drawId), parsed=historyTime(r.drawDate);
    const time=parsed?.time ?? NaN;
    if (!Number.isSafeInteger(id)||id<1||!Number.isFinite(time)||time>now) {invalid++;continue;}
    const chance=Number(r.luck?.[market]);
    const item={id,time,hourOnly:parsed.hourOnly,result:r.result?.[market]||'PENDING',chance:Number.isFinite(chance)&&chance>0&&chance<1?chance:null};
    if(unique.has(id)) { const old=unique.get(id); if(old && (old.time!==time||old.result!==item.result)){unique.set(id,null);conflicts++;} }
    else unique.set(id,item);
  }
  const cutoff=now-days*86400000;
  const rows=[...unique.values()].filter(Boolean).filter(r=>!days||r.time>=(r.hourOnly?Math.floor(cutoff/3600000)*3600000:cutoff)).sort((a,b)=>a.id-b.id);
  let previous=null;
  for(const r of rows) {
    const local=new Date(r.time+3600000), hour=local.getUTCHours(), day=local.toISOString().slice(0,10), b=bins[hour];
    if(!previous||r.id!==previous.id+1||hour!==previous.hour||day!==previous.day||r.time<previous.time) b.run=0;
    if(r.result==='WIN'){b.wins++;b.run=0;}
    else if(r.result==='LOSS'){b.losses++;b.run++;b.worst=Math.max(b.worst,b.run);}
    else if(r.result==='SKIP')b.skips++;
    else {b.pending++;b.run=0;}
    // Luck: what random picks of the same kind would win on these same draws.
    if(r.chance!==null&&(r.result==='WIN'||r.result==='LOSS')){b.luckN++;b.luckWins+=r.result==='WIN';b.luckSum+=r.chance;b.luckVar+=r.chance*(1-r.chance);}
    previous={...r,hour,day};
  }
  for(const b of bins){
    Object.assign(b,luckVerdict(b,HOUR_Z));
    b.n=b.wins+b.losses; b.rate=b.n?b.wins/b.n:null;
    if(b.n){const z=1.96,p=b.rate,n=b.n,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;b.interval=[c-h,c+h];}
  }
  const all=bins.reduce((t,b)=>({luckN:t.luckN+b.luckN,luckWins:t.luckWins+b.luckWins,luckSum:t.luckSum+b.luckSum,luckVar:t.luckVar+b.luckVar}),{luckN:0,luckWins:0,luckSum:0,luckVar:0});
  return {bins,overall:luckVerdict(all,OVERALL_Z),invalid,conflicts,hourOnly:rows.filter(r=>r.hourOnly).length,count:rows.length,first:rows.length?Math.min(...rows.map(r=>r.time)):null,last:rows.length?Math.max(...rows.map(r=>r.time)):null};
}

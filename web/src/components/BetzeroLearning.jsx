import React from 'react';
import { NUMBERS, awayRows, betzeroSummary, lastCards, leaders, numbersOf, standing } from '../betzero-next.js';
import { ballColor } from '../prediction-graphs.js';
import { useLiveRecord, usePracticePicks } from '../use-live-record.js';
import ColorPractice from './ColorPractice.jsx';
import './color-times.css';

export const pct = (n, of) => of ? `${(n / of * 100).toFixed(1).replace(/\.0$/, '')}%` : '--';
const VERDICT = { luck: 'Same as luck', above: 'Above luck', below: 'Below luck', learning: 'Too few to trust yet' };
export const Ball = ({ n }) => <span className={`ball-number ball-${ballColor(n)}`}>{n}</span>;
// 0 to 30%, so a share near 12% can be read.
const Bar = ({ cell, luck }) => <span className="pg-track" aria-hidden="true"><i style={{ width: `${Math.min(100, cell.came / (cell.times || 1) / .3 * 100)}%` }} /><b style={{ left: `${luck / .3 * 100}%` }} /></span>;

// What every number did after it came out, and today's counts. Bet49 and BetZero Single show it too, with counts first
// instead of percentages.
export function NumbersNext({ next, before, counts = false }) {
  const num = n => Math.round(n).toLocaleString();
  const share = (came, times) => counts ? <strong>{num(came)} <small>of {num(times)}</small></strong> : <><strong>{pct(came, times)}</strong><small>{num(came)} of {num(times)}</small></>;
  const luck = next.luck.one, lead = next.today ? leaders(next.today.counts) : [];
  return <>
    {next.now && <section className="cn" aria-labelledby="bn-title">
      <div className="pi-title"><h3 id="bn-title">What happened next</h3>
        <p>These six numbers came out in draw #{next.now.drawId}, so each got +1. {counts ? 'Below is how many times' : 'The percentage is how often'} the number came out again in the very next draw. It has learned from {next.learned.toLocaleString()} {next.learned === 1 ? 'draw' : 'draws'} so far and keeps the last {next.days} days.</p></div>
      <ul className="cn-now bz-last">{lastCards(next).map(c => <li key={c.number}><Ball n={c.number} />
        <div>{counts ? share(c.came, c.times) : <strong>{pct(c.came, c.times)}</strong>}
          <p>{c.times ? counts ? <>It came out {num(c.times)} times before, and {num(c.came)} times it came again in the next draw.</> : <>Came out again {c.came.toLocaleString()} of {c.times.toLocaleString()} times.</> : 'First time. It will be recorded after the next draw.'}</p>
          <Bar cell={c} luck={luck} /><small>{VERDICT[c.verdict]} ({counts ? `luck gives about ${num(luck * c.times)}` : pct(luck, 1)})</small></div></li>)}</ul>
      <table><caption>How often a number came out after staying away</caption><thead><tr><th scope="col">Draws away</th><th scope="col">Came out next</th><th scope="col">Compared with luck</th></tr></thead>
        <tbody>{awayRows(next).map(r => <tr key={r.label}><th scope="row">{r.label}</th><td>{share(r.came, r.times)}</td><td>{VERDICT[r.verdict]}{counts && <small>luck gives about {num(luck * r.times)}</small>}</td></tr>)}</tbody></table>
      <p className="cn-sum">{betzeroSummary(next)}</p>
      <details><summary>See all 49 numbers</summary><p>How often each number came out again in the draw right after it came out.</p>
        <ul className="bz-all">{NUMBERS.map(n => { const [came, times] = next.again[n - 1]; return <li key={n}><Ball n={n} />{share(came, times)}</li>; })}</ul></details>
    </section>}
    {next.today && <section className="cn" aria-labelledby="bt-title">
      <div className="pi-title"><h3 id="bt-title">How many times each number came out today</h3>
        <p>Every number in the last draw adds 1. {next.today.draws.toLocaleString()} {next.today.draws === 1 ? 'draw' : 'draws'} counted so far, and it starts again at midnight.</p></div>
      <ul className="bz-board">{NUMBERS.map(n => { const hit = next.now.balls.includes(n), up = hit && before; return <li key={up ? `${n}-${next.now.drawId}` : n} className={`${hit ? 'is-hit' : ''}${lead.includes(n) ? ' is-lead' : ''}${up ? ' is-up' : ''}`}>
        <Ball n={n} /><strong>{next.today.counts[n - 1]}</strong>{hit && <b>+1</b>}{lead.includes(n) && <span className="sr-only">, the most today</span>}</li>; })}</ul>
      <p className="ct-foot"><span className="ct-ring" aria-hidden="true" />{lead.length ? 'The gold ring marks the numbers that came out the most today, and' : 'A gold ring will mark the leading numbers, and'} +1 marks the last draw. Leading now does not make a number more or less likely in the next draw.</p>
    </section>}
  </>;
}

// BetZero: the practice pick of four numbers, what every number did after it came out, and today's counts.
export default function BetzeroLearning({ member = false }) {
  const { data, failed, before } = useLiveRecord('/api/public-betzero-learning'), next = data?.next;
  const [pick, repeat] = usePracticePicks('betzero', member, data?.latest?.drawId);
  if (!data) return <div className="ct bz pg"><p role="status">{failed ? 'The practice prediction is not available right now.' : 'Loading the practice prediction…'}</p></div>;
  const luck = next.luck.one;
  return <div className="ct bz pg">
    <ColorPractice practice={data.practice} member={member} market="BetZero"
      intro="The record picks four numbers it expects to stay away in the next draw, and we note whether it won, for the last 30 days." live={data?.live}
      pick={pick && <><ul className="bz-four">{(pick.why || numbersOf(pick.color).map(number => ({ number }))).map(w => <li key={w.number}><Ball n={w.number} />{w.followed && <><strong>{pct(...w.followed)}</strong><small>{standing(w.out)}</small></>}</li>)}</ul>
        <div><h4>Practice pick for draw #{pick.drawId}</h4><p>Wins when none of the four come out.{pick.why && ` Under each number: how often it came out in the next draw after the numbers we just saw. Luck gives ${pct(luck, 1)}, and lower is better here.`}</p></div></>}
      describe={p => numbersOf(p.color).join(', ')} />
    <ColorPractice practice={data.repeat} member={member} market="BetZero" id="pr2-title" title="Practice prediction: the four highest" live={data.repeatLive}
      intro="Of the six numbers in the last draw, it picks the four with the highest percentage under What happened next, and we note whether it won, for the last 30 days."
      pick={repeat && <><ul className="bz-four">{repeat.why.map(w => <li key={w.number}><Ball n={w.number} /><strong>{pct(...w.again)}</strong><small>{w.again[0].toLocaleString()} of {w.again[1].toLocaleString()}</small></li>)}</ul>
        <div><h4>Practice pick for draw #{repeat.drawId}</h4><p>Wins when none of the four come out. Under each number: how often it came out again in the very next draw. Luck gives {pct(luck, 1)}.</p></div></>}
      describe={p => numbersOf(p.color).join(', ')} />
    <NumbersNext next={next} before={before} />
  </div>;
}

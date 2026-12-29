import React from 'react';
import { AWAY, NAMES, OUTCOMES, afterRow, awayCards, played, playedText, totalSummary } from '../total-next.js';
import { useLiveRecord, usePracticePick } from '../use-live-record.js';
import ColorPractice from './ColorPractice.jsx';
import './color-times.css';

const pct = (n, of) => of ? `${Math.round(n / of * 100)}%` : '--';
const VERDICT = { luck: 'Same as luck', above: 'Above luck', below: 'Below luck', learning: 'Still learning' };
const lower = o => NAMES[o].toLowerCase();

function After({ row, title }) {
  return <li className="cn-pair"><h4><i className={`is-${row.result}`} />{title}</h4>
    {row.times ? <><p>This happened {row.times.toLocaleString()} {row.times === 1 ? 'time' : 'times'}{row.parts[0].verdict === 'learning' && <b>, too few to trust yet</b>}. The next draw was:</p>
      <dl>{row.parts.map(p => <div key={p.id}><dt><i className={`is-${p.id}`} />{NAMES[p.id]}</dt><dd>{pct(p.count, row.times)}<small>luck {Math.round(p.luck * 100)}%</small></dd></div>)}</dl></> : <p>Not seen before. It will be recorded after the next draw.</p>}</li>;
}

// Total Color 3-way: the practice pick of three, and what came after every result.
export default function TotalColorLearning({ member = false }) {
  const { data, failed } = useLiveRecord('/api/public-total-color'), next = data?.next;
  const pick = usePracticePick('totalColor', member, data?.latest?.drawId);
  if (!data) return <div className="ct pg"><p role="status">{failed ? 'The practice prediction is not available right now.' : 'Loading the practice prediction…'}</p></div>;
  return <div className="ct pg">
    <ColorPractice practice={data.practice} member={member} market="Total Color 3-way"
      intro="The record picks three of the four results for the next draw, and we note whether it won, for the last 30 days. It is a test: our live Total Color prediction does not use it."
      pick={pick && <><div className="pr-three" aria-hidden="true">{played(pick.color).map(o => <span key={o} className={`ct-ball is-${o}`} />)}</div>
        <div><h4>{playedText(pick.color)}</h4><p>Practice pick for draw #{pick.drawId}. Loses only if {pick.color === 'black' ? 'no color wins, which means a tie' : `${lower(pick.color)} wins the draw`}.</p></div></>}
      describe={p => playedText(p.color)} />
    {next?.now && <section className="cn" aria-labelledby="tn-title">
      <div className="pi-title"><h3 id="tn-title">What happened next</h3>
        <p>The color with the most balls wins the draw. When the most is shared, no color wins. After every draw we record what came next. It has learned from {next.learned.toLocaleString()} {next.learned === 1 ? 'draw' : 'draws'} so far and keeps the last {next.days} days.</p></div>
      <ul className="cn-pairs cn-after"><After row={afterRow(next, next.now.result)} title={next.now.result === 'black' ? 'No color won the last draw' : `${NAMES[next.now.result]} won the last draw`} /></ul>
      <ul className="cn-now">{awayCards(next).map(c => <li key={c.id}><span className={`ct-ball is-${c.id}`}>{c.draws}</span>
        <div><h4>{NAMES[c.id]} has stayed away for {c.draws} {c.draws === 1 ? 'draw' : 'draws'}</h4><strong>{pct(c.came, c.times)}</strong>
          <p>{c.times ? <>After {c.group} draws away, it came in the next draw {c.came.toLocaleString()} of {c.times.toLocaleString()} times.</> : 'Not seen before. It will be recorded after the next draw.'}</p>
          <span className="pg-track" aria-hidden="true"><i className={`is-${c.id}`} style={{ width: pct(c.came, c.times || 1) }} /><b style={{ left: pct(c.luck, 1) }} /></span>
          <small>{VERDICT[c.verdict]} ({Math.round(c.luck * 100)}%)</small></div></li>)}</ul>
      <p className="cn-sum">{totalSummary(next)}</p>
      <details><summary>See the full record</summary>
        <ul className="cn-pairs">{OUTCOMES.map(o => <After key={o} row={afterRow(next, o)} title={o === 'black' ? 'After no color won' : `After ${lower(o)} won`} />)}</ul>
        <table><caption>How often each result came after staying away</caption><thead><tr><th scope="col">Draws away</th>{OUTCOMES.map(o => <th scope="col" key={o}><i className={`is-${o}`} />{o === 'black' ? 'No color' : NAMES[o]}</th>)}</tr></thead>
          <tbody>{AWAY.map((g, i) => <tr key={g}><th scope="row">{g}</th>{OUTCOMES.map(o => { const [came, times] = next.away[o][i]; return <td key={o}><strong>{pct(came, times)}</strong><small>{came.toLocaleString()} of {times.toLocaleString()}{times < 200 && <span className="cn-few">few so far</span>}</small></td>; })}</tr>)}</tbody></table></details>
    </section>}
  </div>;
}

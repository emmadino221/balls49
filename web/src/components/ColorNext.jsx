import React from 'react';
import { COLORS, NAMES } from '../color-lead.js';
import { GROUPS, nowCards, pairCards, summary } from '../color-next.js';

const pct = (n, of) => of ? `${Math.round(n / of * 100)}%` : '--';
const VERDICT = { luck: 'Same as luck', above: 'Above luck', below: 'Below luck', learning: 'Still learning' };

function Pair({ pair }) {
  return <li className="cn-pair"><h4><i className={`is-${pair.a}`} /><i className={`is-${pair.b}`} />{pair.title}</h4>
    {pair.times ? <><p>This happened {pair.times.toLocaleString()} {pair.times === 1 ? 'time' : 'times'}{pair.parts[0].verdict === 'learning' && <b>, too few to trust yet</b>}. In the draw after, 2+ came out for:</p>
      <dl>{pair.parts.map(p => <div key={p.id}><dt>{p.id === 'both' ? <><i className={`is-${pair.a}`} /><i className={`is-${pair.b}`} /></> : p.id === 'none' ? <i className="is-none" /> : <i className={`is-${pair[p.id]}`} />}{p.label}</dt>
        <dd>{pct(p.count, pair.times)}<small>luck {Math.round(p.luck * 100)}%</small></dd></div>)}</dl></> : <p>Not seen before. It will be recorded after the next draw.</p>}</li>;
}

// What each colour did in the draw after, learned from every finished draw.
export default function ColorNext({ next }) {
  if (!next?.now) return null;
  const luck = next.luck.one, pairs = pairCards(next);
  return <section className="cn" aria-labelledby="cn-title">
    <div className="pi-title"><h3 id="cn-title">What happened next</h3>
      <p>After every draw we record what each color did in the next one. It has learned from {next.learned.toLocaleString()} {next.learned === 1 ? 'draw' : 'draws'} so far and keeps the last {next.days} days.</p></div>
    <ul className="cn-now">{nowCards(next).map(c => <li key={c.color}>
      <span className={`ct-ball is-${c.color}`}>{c.balls}</span>
      <div><h4>{NAMES[c.color]} had {c.balls} in the last draw</h4>
        <strong>{pct(c.came, c.times)}</strong>
        <p>{c.times ? <>After that, 2+ {NAMES[c.color].toLowerCase()} came out in the next draw {c.came.toLocaleString()} of {c.times.toLocaleString()} times.</> : 'Not seen before. It will be recorded after the next draw.'}</p>
        <span className="pg-track" aria-hidden="true"><i className={`is-${c.color}`} style={{ width: pct(c.came, c.times || 1) }} /><b style={{ left: pct(luck, 1) }} /></span>
        <small>{VERDICT[c.verdict]} ({Math.round(luck * 100)}%)</small></div></li>)}</ul>
    {pairs.length > 0 && <ul className="cn-pairs">{pairs.map(p => <Pair key={p.kind + p.a + p.b} pair={p} />)}</ul>}
    <p className="cn-sum">{summary(next)}</p>
    <details><summary>See the full record</summary>
      <table><caption>How often each color came out 2+ in the next draw</caption><thead><tr><th scope="col">It had</th>{COLORS.map(c => <th scope="col" key={c}><i className={`is-${c}`} />{NAMES[c]}</th>)}</tr></thead>
        <tbody>{GROUPS.map((g, i) => <tr key={g}><th scope="row">{g}</th>{COLORS.map(c => { const [came, times] = next.after[c][i]; return <td key={c}><strong>{pct(came, times)}</strong><small>{came.toLocaleString()} of {times.toLocaleString()}{times < 200 && <span className="cn-few">few so far</span>}</small></td>; })}</tr>)}</tbody></table>
      <ul className="cn-pairs">{pairCards(next, false).map(p => <Pair key={p.kind + p.a + p.b} pair={{ ...p, title: p.title.replace(' are level today', ' were level') }} />)}</ul></details>
  </section>;
}

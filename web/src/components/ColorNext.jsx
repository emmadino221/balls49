import React from 'react';
import { COLORS, NAMES } from '../color-lead.js';
import { GROUPS, groupOf, nowCards, pairCards, summary } from '../color-next.js';

// Real counts, not percentages: how often it came, and how often luck would give in as many draws.
const num = n => Math.round(n).toLocaleString(), width = (n, of) => `${of ? n / of * 100 : 0}%`;
const VERDICT = { luck: 'Same as luck', above: 'Above luck', below: 'Below luck', learning: 'Still learning' };

function Pair({ pair }) {
  return <li className="cn-pair"><h4><i className={`is-${pair.a}`} /><i className={`is-${pair.b}`} />{pair.title}</h4>
    {pair.times ? <><p>This happened {pair.times.toLocaleString()} {pair.times === 1 ? 'time' : 'times'}{pair.parts[0].verdict === 'learning' && <b>, too few to trust yet</b>}. In the draw after, 2+ came out for:</p>
      <dl>{pair.parts.map(p => <div key={p.id}><dt>{p.id === 'both' ? <><i className={`is-${pair.a}`} /><i className={`is-${pair.b}`} /></> : p.id === 'none' ? <i className="is-none" /> : <i className={`is-${pair[p.id]}`} />}{p.label}</dt>
        <dd>{num(p.count)}<small>luck {num(p.luck * pair.times)}</small></dd></div>)}</dl></> : <p>Not seen before. It will be recorded after the next draw.</p>}</li>;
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
        <strong>{c.times ? <>{num(c.came)} <small>of {num(c.times)}</small></> : '--'}</strong>
        <p>{c.times ? <>It had {GROUPS[groupOf(c.balls)]} in {num(c.times)} draws before. In {num(c.came)} of them, 2+ {NAMES[c.color].toLowerCase()} came out in the next draw.</> : 'Not seen before. It will be recorded after the next draw.'}</p>
        <span className="pg-track" aria-hidden="true"><i className={`is-${c.color}`} style={{ width: width(c.came, c.times) }} /><b style={{ left: width(luck, 1) }} /></span>
        <small>{VERDICT[c.verdict]}{c.times > 0 && ` (luck gives about ${num(luck * c.times)})`}</small></div></li>)}</ul>
    {pairs.length > 0 && <ul className="cn-pairs">{pairs.map(p => <Pair key={p.kind + p.a + p.b} pair={p} />)}</ul>}
    <p className="cn-sum">{summary(next)}</p>
    <details><summary>See the full record</summary>
      <table><caption>How often each color came out 2+ in the next draw</caption><thead><tr><th scope="col">It had</th>{COLORS.map(c => <th scope="col" key={c}><i className={`is-${c}`} />{NAMES[c]}</th>)}</tr></thead>
        <tbody>{GROUPS.map((g, i) => <tr key={g}><th scope="row">{g}</th>{COLORS.map(c => { const [came, times] = next.after[c][i]; return <td key={c}><strong>{num(came)}</strong><small>of {num(times)}{times < 200 && <span className="cn-few">few so far</span>}</small></td>; })}</tr>)}</tbody></table>
      <ul className="cn-pairs">{pairCards(next, false).map(p => <Pair key={p.kind + p.a + p.b} pair={{ ...p, title: p.title.replace(' are level today', ' were level') }} />)}</ul></details>
  </section>;
}

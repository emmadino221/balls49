import React from 'react';
import { AWAY, COLOR_RESULTS, SIDE_RESULTS, afterRow, awayCards, totalSummary } from '../total-next.js';
import { useLiveRecord, usePracticePick } from '../use-live-record.js';
import ColorPractice from './ColorPractice.jsx';
import { Ball, NumbersNext } from './BetzeroLearning.jsx';
import './color-times.css';

// Real counts, not percentages: how often it came, and how often luck would give in as many draws.
const num = n => Math.round(n).toLocaleString(), width = (n, of) => `${of ? n / of * 100 : 0}%`;
const VERDICT = { luck: 'Same as luck', above: 'Above luck', below: 'Below luck', learning: 'Still learning' };
const SIDES = { HIGH: 'High wins when the six numbers add up to 152 or more', LOW: 'Low wins when the six numbers add up to 148 or less' };

const GAMES = {
  betzeroSingle: { name: 'BetZero Single', plan: 'Bet49', number: true, intro: 'The record picks the one number it expects to stay away in the next draw', wins: () => 'Wins when this number does not come out.' },
  bet49: { name: 'Bet49', number: true, intro: 'The record picks the one number it expects to come out in the next draw', wins: () => 'Wins when this number comes out.' },
  totalColor1: { name: 'Winning Color', set: COLOR_RESULTS, intro: 'The record picks the color it expects to win the next draw', wins: c => `Wins when ${c} has the most balls. A tie loses.`,
    after: o => o === 'black' ? 'No color won the last draw' : `${COLOR_RESULTS.names[o]} won the last draw`, before: o => o === 'black' ? 'After no color won' : `After ${o} won`,
    next: 'The color with the most balls wins the draw. When the most is shared, no color wins.' },
  hilo: { name: 'High / Low', set: SIDE_RESULTS, intro: 'The record picks the side it expects in the next draw', wins: s => `${SIDES[s]}.`,
    after: o => `The last draw was ${SIDE_RESULTS.names[o].toLowerCase()}`, before: o => `After a ${SIDE_RESULTS.names[o].toLowerCase()} draw`,
    next: 'The six numbers of a draw are added up: 152 or more is high, 148 or less is low, and 149 to 151 is the middle, where both sides lose.' },
};
export const LEARNS = Object.keys(GAMES);

function After({ row, title, set }) {
  return <li className="cn-pair"><h4><i className={`is-${set.tone[row.result]}`} />{title}</h4>
    {row.times ? <><p>This happened {num(row.times)} {row.times === 1 ? 'time' : 'times'}{row.parts[0].verdict === 'learning' && <b>, too few to trust yet</b>}. The next draw was:</p>
      <dl>{row.parts.map(p => <div key={p.id}><dt><i className={`is-${set.tone[p.id]}`} />{set.names[p.id]}</dt><dd>{num(p.count)}<small>luck {num(p.luck * row.times)}</small></dd></div>)}</dl></> : <p>Not seen before. It will be recorded after the next draw.</p>}</li>;
}

// What came after every result: Winning Color and High / Low.
function ResultsNext({ next, game }) {
  const { set } = game;
  if (!next.now) return null;
  return <section className="cn" aria-labelledby="gn-title">
    <div className="pi-title"><h3 id="gn-title">What happened next</h3>
      <p>{game.next} After every draw we record what came next. It has learned from {num(next.learned)} {next.learned === 1 ? 'draw' : 'draws'} so far and keeps the last {next.days} days.</p></div>
    <ul className="cn-pairs cn-after"><After row={afterRow(next, next.now.result, set)} title={game.after(next.now.result)} set={set} /></ul>
    <ul className="cn-now">{awayCards(next, set).map(c => <li key={c.id}><span className={`ct-ball is-${set.tone[c.id]}`}>{c.draws}</span>
      <div><h4>{set.names[c.id]} has stayed away for {c.draws} {c.draws === 1 ? 'draw' : 'draws'}</h4>
        <strong>{c.times ? <>{num(c.came)} <small>of {num(c.times)}</small></> : '--'}</strong>
        <p>{c.times ? <>After {c.group} draws away, it came in the next draw {num(c.came)} of {num(c.times)} times.</> : 'Not seen before. It will be recorded after the next draw.'}</p>
        <span className="pg-track" aria-hidden="true"><i className={`is-${set.tone[c.id]}`} style={{ width: width(c.came, c.times) }} /><b style={{ left: width(c.luck, 1) }} /></span>
        <small>{VERDICT[c.verdict]}{c.times > 0 && ` (luck gives about ${num(c.luck * c.times)})`}</small></div></li>)}</ul>
    <p className="cn-sum">{totalSummary(next, set)}</p>
    <details><summary>See the full record</summary>
      <ul className="cn-pairs">{set.list.map(o => <After key={o} row={afterRow(next, o, set)} title={game.before(o)} set={set} />)}</ul>
      <table><caption>How often each result came after staying away</caption><thead><tr><th scope="col">Draws away</th>{set.list.map(o => <th scope="col" key={o}><i className={`is-${set.tone[o]}`} />{o === 'black' ? 'No color' : set.names[o]}</th>)}</tr></thead>
        <tbody>{AWAY.map((g, i) => <tr key={g}><th scope="row">{g}</th>{set.list.map(o => { const [came, times] = next.away[o][i]; return <td key={o}><strong>{num(came)}</strong><small>of {num(times)}{times < 200 && <span className="cn-few">few so far</span>}</small></td>; })}</tr>)}</tbody></table></details>
  </section>;
}

// BetZero Single, Bet49, Winning Color and High / Low: the practice pick, then what happened next. Give it key={market}.
export default function GameLearning({ market, member = false }) {
  const game = GAMES[market], { set } = game;
  const { data, failed, before } = useLiveRecord(`/api/public-learning?market=${market}`), next = data?.next;
  const pick = usePracticePick(market, member, data?.latest?.drawId);
  const box = `ct pg${game.number ? ' bz' : ''}`;
  if (!data) return <div className={box}><p role="status">{failed ? 'The practice prediction is not available right now.' : 'Loading the practice prediction…'}</p></div>;
  const seen = pick?.why?.[0]?.followed;
  return <div className={box}>
    <ColorPractice practice={data.practice} member={member} market={game.name} plan={game.plan} live={data.live} intro={`${game.intro}, and we note whether it won, for the last 30 days.`}
      pick={pick && <>{game.number ? <span className="pr-one"><Ball n={Number(pick.color)} /></span> : <span className={`ct-ball pr-one is-${set.tone[pick.color]}`} aria-hidden="true">{SIDES[pick.color] && pick.color[0]}</span>}
        <div><h4>{game.number ? `Number ${pick.color}` : set.names[pick.color]}</h4><p>Practice pick for draw #{pick.drawId}. {game.wins(pick.color)}</p>
          {seen?.[1] > 0 && <p>It came out {num(seen[0])} times in the next draw after the numbers we just saw. Luck gives about {num(seen[1] * next.luck.one)}.</p>}</div></>}
      describe={p => game.number ? `number ${p.color}` : set.names[p.color]} />
    {game.number ? <NumbersNext next={next} before={before} counts /> : <ResultsNext next={next} game={game} />}
  </div>;
}

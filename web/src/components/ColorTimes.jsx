import React, { useState } from 'react';
import { ballColor } from '../prediction-graphs.js';
import { COLORS, NAMES, countRows, hitsOf, leadText, popText } from '../color-lead.js';
import { useLiveRecord, usePracticePick } from '../use-live-record.js';
import ColorNext from './ColorNext.jsx';
import ColorPractice from './ColorPractice.jsx';
import './color-times.css';

const PERIODS = [['today', 'Today'], ['last100', 'Last 100 draws']];
const pct = (n, of) => `${Math.round(n / of * 100)}%`;

// Rainbow: how many times each colour comes out in one draw, for the last 100 draws and for today.
// member: signed in with Rainbow in the plan, so the practice pick for the next draw is shown.
export default function ColorTimes({ member = false }) {
  const { data, failed, before } = useLiveRecord('/api/public-color-counts'), [period, setPeriod] = useState('today');   // before: the counts before a new draw, while its pop-ups show
  const pick = usePracticePick('rainbow', member, data?.latest?.drawId);
  const now = data?.[period], draws = now?.draws || 0, rows = draws ? countRows(now) : [], hits = data?.latest ? hitsOf(data.latest.balls) : null, top = rows[0];   // 2+ is what wins Rainbow, so it names the leader
  return <div className="ct pg">
    <ColorPractice practice={data?.practice} member={member} market="Rainbow"
      intro="The record picks one color for the next draw, and we note whether it won, for the last 30 days. It is a test: our live Rainbow prediction does not use it."
      pick={pick && <><span className={`ct-ball is-${pick.color}`} aria-hidden="true" /><div><h4>{NAMES[pick.color]}</h4><p>Practice pick for draw #{pick.drawId}. Wins when 2 or more balls are {NAMES[pick.color].toLowerCase()}.</p></div></>}
      describe={p => NAMES[p.color]} />
    <ColorNext next={data?.next} />
    <section className="ct-counts" aria-labelledby="ct-title">
    <div className="ct-head"><div className="pi-title"><h3 id="ct-title">How many times each color comes out</h3>
      <p>Six balls come out in every draw. Each ball shows how many draws had that many of the color. A draw with 3 greens adds 1 to green at 2+ and at 3+.</p></div>
      <div className="cp-switch" role="group" aria-label="Which draws to count">{PERIODS.map(([id, name]) => <button type="button" key={id} aria-pressed={period === id} onClick={() => setPeriod(id)}>{name}</button>)}</div></div>
    {!data ? <p role="status">{failed ? 'The color counts are not available right now.' : 'Counting the colors…'}</p>
      : !draws ? <p>No finished draws yet today. The count starts after the first one.</p>
        : <>
          <p className="ct-lead" role="status">{COLORS.filter(c => top.lead.includes(c)).map(c => <i key={c} className={`is-${c}`} />)}{leadText(top, draws)}</p>
          <p className="ct-last">Last draw counted: <strong>#{data.latest.drawId}</strong><span>{[...data.latest.balls].sort((a, b) => a - b).map(n => <b key={n} className={`is-${ballColor(n)}`}>{n}</b>)}</span></p>
          <table><caption className="sr-only">Draws by how many balls of each color came out</caption>
            <thead><tr><th scope="col">Balls in one draw</th>{COLORS.map(c => <th scope="col" key={c}>{NAMES[c]}</th>)}</tr></thead>
            <tbody>{rows.map(row => <tr key={row.times}>
              <th scope="row"><strong>{row.times === 6 ? 'All 6' : `${row.times}+`}{row.times < 6 && <span className="sr-only"> balls or more</span>}</strong><span className="ct-dots" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <i key={i} className={i < row.times ? 'is-on' : ''} />)}</span></th>
              {COLORS.map(c => { const lead = row.lead.includes(c) && row.lead.length < 3, hit = hits.has(`${c}-${row.times}`), up = hit && before; return <td key={up ? `${c}-${data.latest.drawId}` : c}>
                <span className={`ct-ball is-${c}${lead ? ' is-lead' : ''}${row.values[c] ? '' : ' is-zero'}${up ? ' is-up' : ''}`}>{row.values[c]}{up && <span className="ct-pop" aria-hidden="true">{popText(before[period], now, c, row.times)}</span>}</span>
                <small>{pct(row.values[c], draws)}{hit && <b>+1</b>}{lead && <span className="sr-only">, the most</span>}</small></td>; })}</tr>)}</tbody></table>
          <p className="ct-foot"><span className="ct-ring" aria-hidden="true" />The gold ring marks the color with the most in that row, and +1 marks what the last draw added. {period === 'today' ? `Today has ${draws} finished ${draws === 1 ? 'draw' : 'draws'} so far and starts again at midnight.` : draws < 100 ? `${draws} draws counted so far.` : 'Each new draw goes in and the oldest one goes out.'} Leading now does not make a color more likely in the next draw.</p>
        </>}
    </section>
  </div>;
}

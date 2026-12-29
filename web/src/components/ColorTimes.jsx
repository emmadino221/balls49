import React, { useEffect, useRef, useState } from 'react';
import { ballColor } from '../prediction-graphs.js';
import { COLORS, NAMES, countRows, leadText, risen, twoOrMore } from '../color-lead.js';
import './color-times.css';

const PERIODS = [['last100', 'Last 100 draws'], ['today', 'Today']];
const pct = (n, of) => `${Math.round(n / of * 100)}%`;

// Rainbow: how many times each colour comes out in one draw, for the last 100 draws and for today.
export default function ColorTimes() {
  const [data, setData] = useState(null), [failed, setFailed] = useState(false), [period, setPeriod] = useState('last100');
  const [rise, setRise] = useState(null), last = useRef(null);   // the counts that just went up, for a few seconds
  useEffect(() => {
    // Asks every few seconds while the page is open, so each draw is counted soon after it finishes.
    const controller = new AbortController();
    let timer, calm;
    async function load() {
      window.clearTimeout(timer);
      if (document.hidden) return;
      try {
        const response = await fetch('/api/public-color-counts', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('unavailable');
        const body = await response.json();
        if (controller.signal.aborted) return;
        if (last.current && body.latest?.drawId !== last.current.latest?.drawId) {
          setRise({ drawId: body.latest?.drawId, last100: risen(last.current.last100, body.last100), today: risen(last.current.today, body.today) });
          window.clearTimeout(calm);
          calm = window.setTimeout(() => setRise(null), 5000);
        }
        last.current = body;
        setData(body); setFailed(false);
      } catch { if (controller.signal.aborted) return; setFailed(true); }
      window.clearTimeout(timer);
      timer = window.setTimeout(load, 5000);
    }
    load();
    document.addEventListener('visibilitychange', load);
    return () => { controller.abort(); window.clearTimeout(timer); window.clearTimeout(calm); document.removeEventListener('visibilitychange', load); };
  }, []);

  const now = data?.[period], draws = now?.draws || 0, top = draws ? twoOrMore(now) : null;
  return <section className="ct pg" aria-labelledby="ct-title">
    <div className="ct-head"><div className="pi-title"><h3 id="ct-title">How many times each color comes out</h3>
      <p>Six balls come out in every draw. The number in each ball is how many draws had that color 2, 3, 4 or 5 times.</p></div>
      <div className="cp-switch" role="group" aria-label="Which draws to count">{PERIODS.map(([id, name]) => <button type="button" key={id} aria-pressed={period === id} onClick={() => setPeriod(id)}>{name}</button>)}</div></div>
    {!data ? <p role="status">{failed ? 'The color counts are not available right now.' : 'Counting the colors…'}</p>
      : !draws ? <p>No finished draws yet today. The count starts after the first one.</p>
        : <>
          <p className="ct-lead" role="status">{COLORS.filter(c => top.lead.includes(c)).map(c => <i key={c} className={`is-${c}`} />)}{leadText(top, draws)}</p>
          <p className="ct-last">Last draw counted: <strong>#{data.latest.drawId}</strong><span>{[...data.latest.balls].sort((a, b) => a - b).map(n => <b key={n} className={`is-${ballColor(n)}`}>{n}</b>)}</span></p>
          <table><caption className="sr-only">Draws by how many times each color came out</caption>
            <thead><tr><th scope="col">In one draw</th>{COLORS.map(c => <th scope="col" key={c}>{NAMES[c]}</th>)}</tr></thead>
            <tbody>{countRows(now).map(row => <tr key={row.times}>
              <th scope="row"><strong>{row.times} times</strong><span className="ct-dots" aria-hidden="true">{Array.from({ length: 6 }, (_, i) => <i key={i} className={i < row.times ? 'is-on' : ''} />)}</span></th>
              {COLORS.map(c => { const lead = row.lead.includes(c) && row.lead.length < 3, was = rise?.[period][`${c}-${row.times}`], up = was !== undefined; return <td key={up ? `${c}-${rise.drawId}` : c}>
                <span className={`ct-ball is-${c}${lead ? ' is-lead' : ''}${row.values[c] ? '' : ' is-zero'}${up ? ' is-up' : ''}`}>{row.values[c]}{up && <span className="ct-pop" aria-hidden="true">{was} → {row.values[c]}</span>}</span>
                <small>{pct(row.values[c], draws)}{lead && <span className="sr-only">, the most</span>}</small></td>; })}</tr>)}</tbody></table>
          <p className="ct-foot"><span className="ct-ring" aria-hidden="true" />The gold ring marks the color with the most in that row. {period === 'today' ? `Today has ${draws} finished ${draws === 1 ? 'draw' : 'draws'} so far and starts again at midnight.` : draws < 100 ? `${draws} draws counted so far.` : 'Each new draw goes in and the oldest one goes out.'} Leading now does not make a color more likely in the next draw.</p>
        </>}
  </section>;
}

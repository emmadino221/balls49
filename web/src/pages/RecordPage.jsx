import React, { useEffect, useState } from 'react';
import './record-page.css';

const HISTORY_API = import.meta.env.VITE_HISTORY_API_URL || '/api/public-history';
const RECORD_API = HISTORY_API.replace(/\/public-history(?:\?.*)?$/, '/public-record');
const pct = value => value === null || value === undefined ? '–' : `${(value * 100).toFixed(1).replace(/\.0$/, '')}%`;
const won = (wins, total) => total ? `won ${wins} of ${total}` : 'no results yet';
const day = iso => iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Lagos' }) : '';

// One bar per side; the luck mark, when there is one, sits on both tracks.
function Bars({ rows, luck }) {
  return <div className="record-bars">
    {rows.map(row => <div className={`record-bar is-${row.kind}`} key={row.kind}>
      <span className="record-bar-label">{row.label}</span>
      <span className="record-bar-track" aria-hidden="true">
        {row.rate !== null && <span className="record-bar-fill" style={{ width: `${Math.min(100, row.rate * 100)}%` }} />}
        {luck !== null && luck !== undefined && <span className="record-bar-luck" style={{ left: `${Math.min(100, luck * 100)}%` }} />}
      </span>
      <span className="record-bar-value"><strong>{pct(row.rate)}</strong> {row.count}</span>
    </div>)}
  </div>;
}

// The longest losing streak on each side, and the PLAY streak still running.
function Streaks({ play, wait }) {
  if (!play.worstLosingRun && !wait.worstLosingRun) return null;
  const times = side => (side.draws ?? side.rounds) ? `${side.worstLosingRun} in a row` : 'no results yet';
  return <p className="record-streak">Worst losing run: <strong>PLAY {times(play)}</strong>, WAIT {times(wait)}.{play.losingRunNow > 0 && <> PLAY has lost the last {play.losingRunNow === 1 ? 'one' : play.losingRunNow}.</>}</p>;
}

function Verdict({ verdict }) {
  return <p className={`record-verdict is-${verdict.key}`}>{verdict.text}</p>;
}

function Balls49Record({ data }) {
  const [days, setDays] = useState('month');
  const view = data[days];
  const markets = view.markets.filter(m => m.play.draws || m.wait.draws);
  return <section className="content-card record-section" aria-labelledby="record-49ja">
    <div className="record-section-head">
      <div>
        <h2 id="record-49ja">49ja auto tip</h2>
        <p>Before each draw, the auto tip says PLAY or WAIT for each game, using earlier draws only. Here is how those draws ended, compared with luck: what a random pick of the same kind wins.</p>
      </div>
      <div className="record-switch" role="group" aria-label="Time window">
        <button type="button" aria-pressed={days === 'week'} onClick={() => setDays('week')}>7 days</button>
        <button type="button" aria-pressed={days === 'month'} onClick={() => setDays('month')}>30 days</button>
      </div>
    </div>
    {!markets.length ? <p className="record-empty">No settled draws with a saved auto tip in the last {view.days} days yet.</p> : <>
      <p className="record-meta">{view.draws.toLocaleString()} settled draws, {day(view.from)} to {day(view.to)}</p>
      <ul className="record-list">
        {markets.map(m => <li key={m.market} className="record-row">
          <div className="record-row-head"><h3>{m.name}</h3><Verdict verdict={m.verdict} /></div>
          <Bars luck={m.play.luckRate ?? m.wait.luckRate} rows={[
            { kind: 'play', label: 'PLAY', rate: m.play.winRate, count: won(m.play.wins, m.play.draws) },
            { kind: 'wait', label: 'WAIT', rate: m.wait.winRate, count: won(m.wait.wins, m.wait.draws) },
          ]} />
          <Streaks play={m.play} wait={m.wait} />
          <p className="record-luck-note">The line on each bar is luck: {pct(m.play.luckRate ?? m.wait.luckRate)}.</p>
        </li>)}
      </ul>
    </>}
  </section>;
}

function FootballRecord({ data }) {
  return <section className="content-card record-section" aria-labelledby="record-football">
    <div className="record-section-head">
      <div>
        <h2 id="record-football">Virtual football PLAY / WAIT</h2>
        <p>Each market has a rule that says PLAY or WAIT. We chose every rule from past rounds. Only rounds after a rule was chosen can test it, so this page counts only those.</p>
      </div>
    </div>
    <ul className="record-list">
      {data.markets.map(m => { const notYet = Date.parse(m.rulesFrom) > Date.now(); return <li key={m.market} className="record-row">
        <div className="record-row-head"><h3>{m.name} <small>{m.rule === 'after a win' ? 'PLAY after an Under 1.5 round wins' : m.market === 'over' ? `PLAY when both picks are ${m.playFrom}%+` : `PLAY at ${m.playFrom}%+`}, counted from {day(m.rulesFrom)}</small></h3>{!notYet && <Verdict verdict={m.verdict} />}</div>
        {notYet ? <p className="record-empty">This rule is new. Counting starts at midnight on {day(m.rulesFrom)}, Nigeria time. Rounds before that were used to choose the rule, so they don’t count.</p> : <>
        <Bars rows={[
          { kind: 'play', label: 'PLAY', rate: m.play.winRate, count: won(m.play.wins, m.play.rounds) },
          { kind: 'wait', label: 'WAIT', rate: m.wait.winRate, count: won(m.wait.wins, m.wait.rounds) },
        ]} />
        <Streaks play={m.play} wait={m.wait} />
        </>}
        {!notYet && m.market === 'win' && m.play.returnPer100 !== null && <p className="record-money">₦100 on every PLAY pick came back as <strong>₦{m.play.returnPer100}</strong>{m.play.returnPer100 < 100 ? ', a loss' : m.play.returnPer100 > 100 ? ', a profit' : ''}.</p>}
        {m.backtest && <p className="record-luck-note">When we chose the rule on {day(m.backtest.date)}: PLAY won {pct(m.backtest.play)}, WAIT {pct(m.backtest.wait)}.{m.backtest.couldBeChance && ' That test could not tell this gap from chance, so treat this rule as weak.'}</p>}
      </li>; })}
    </ul>
    <p className="record-luck-note">NG has no PLAY / WAIT: confidence made no difference to its results. Every pick, in every market, is on <a href="virtual-results.html">Virtual Results</a>.</p>
  </section>;
}

export default function RecordPage() {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch(RECORD_API, { cache: 'no-store' });
        if (!response.ok) throw new Error('unavailable');
        const data = await response.json();
        if (active) setState({ data });
      } catch { if (active) setState(current => current.data ? current : { failed: true }); }
    }
    load();
    const poll = window.setInterval(load, 60000);
    return () => { active = false; window.clearInterval(poll); };
  }, []);
  const { data } = state;
  return <main className="page-wrap record-page">
    <section className="page-intro">
      <h1>Our record</h1>
      <p>How our PLAY and WAIT calls really did. Wins and losses count the same, nothing is left out, and the numbers update by themselves every minute.</p>
    </section>
    {state.loading ? <section className="content-card" role="status">Loading the record…</section>
      : state.failed ? <section className="content-card" role="status">The record isn’t available right now. Try again in a minute.</section>
      : <>
        <Balls49Record data={data.balls49} />
        {data.football ? <FootballRecord data={data.football} /> : <section className="content-card" role="status">The virtual football record isn’t available right now.</section>}
        <section className="content-card record-howto" aria-labelledby="record-howto">
          <h2 id="record-howto">How to read this</h2>
          <ul>
            <li>A good call wins more often on PLAY than on WAIT. For 49ja it should also beat luck.</li>
            <li>A verdict needs at least 30 results on each side. Small numbers swing a lot, so “too few to judge” means exactly that.</li>
            <li>“Beat luck” means the gap is too big to be chance, about 1 time in 20. Even then, past results don’t promise the next draw.</li>
            <li>Every 49ja pick is on <a href="history.html">Prediction History</a>.</li>
          </ul>
        </section>
      </>}
  </main>;
}

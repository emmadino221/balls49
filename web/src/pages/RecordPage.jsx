import React, { useEffect, useMemo, useState } from 'react';
import PageBand, { GameTabs } from '../components/PageBand.jsx';
import { AgainstLine } from '../components/HistoryGraphs.jsx';
import { RateLine } from '../components/PredictionGraphs.jsx';
import { luckGaps, playWaitGaps } from '../history-graphs.js';
import { MARKETS, marketSummary, parseTimeHistory } from '../market-dashboard.js';
import './record-page.css';

const HISTORY_API = import.meta.env.VITE_HISTORY_API_URL || '/api/public-history';
const RECORD_API = HISTORY_API.replace(/\/public-history(?:\?.*)?$/, '/public-record');
const TIME_API = HISTORY_API.replace(/public-history(?:\?.*)?$/, 'public-time-history');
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
  const run = side => (side.draws ?? side.rounds) ? side.worstLosingRun : '–';
  return <dl className="record-runs">
    <div><dt>PLAY</dt><dd>{run(play)}</dd></div><div><dt>WAIT</dt><dd>{run(wait)}</dd></div>
    {play.losingRunNow > 0 && <p>PLAY lost the last {play.losingRunNow === 1 ? 'one' : play.losingRunNow}</p>}
  </dl>;
}

function Verdict({ verdict }) {
  return <p className={`record-verdict is-${verdict.key}`}>{verdict.text}</p>;
}

const ChanceNote = ({ children }) => <p className="cp-lead">{children} The soft band is how far chance alone usually moves it, so only a bar that leaves its band means something.</p>;

// Every pick, PLAY and WAIT together, one point for each day.
function DailyRecord() {
  const [records, setRecords] = useState(null), [market, setMarket] = useState('betzero');
  useEffect(() => {
    const stop = new AbortController();
    fetch(`${TIME_API}?days=30&after=0`, { cache: 'no-store', signal: stop.signal }).then(r => { if (!r.ok) throw new Error('unavailable'); return r.json(); })
      .then(data => setRecords(parseTimeHistory(data))).catch(() => { if (!stop.signal.aborted) setRecords([]); });
    return () => stop.abort();
  }, []);
  const s = useMemo(() => records && marketSummary(records, market), [records, market]);
  const name = MARKETS.find(m => m[0] === market)[1];
  const label = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const days = s ? s.daily.filter(d => d.n >= 30) : [];
  return <section className="cp-panel" aria-labelledby="record-daily"><h2 id="record-daily">Day by day against luck</h2>
    <p className="cp-lead">Every 49ja pick we made each day, PLAY and WAIT together, for up to 30 days.</p>
    <div className="record-tabs"><GameTabs items={MARKETS} value={market} onChange={setMarket} /></div>
    {!s ? <p className="pg-empty" role="status">Loading the days…</p> : !s.settled ? <p className="pg-empty">The daily results aren’t available right now.</p> : <>
      <p className="record-total"><strong>{pct(s.winRate)}</strong> won, {s.wins.toLocaleString()} of {s.settled.toLocaleString()} picks. {s.luckRate !== null && `Luck: ${pct(s.luckRate)}.`}</p>
      <RateLine points={days.map(d => ({ label: `${label(d.day)}, ${d.wins} of ${d.n}`, value: d.winRate, luck: d.luckRate ?? undefined }))} luck={s.luckRate ?? undefined}
        label={`${name} win rate for each day`} ends={days.length ? [label(days[0].day), label(days.at(-1).day)] : ['', '']} /></>}
  </section>;
}

const Columns = () => <div className="record-columns" aria-hidden="true"><span>Game</span><span>Picks won</span><span>Worst losing run</span></div>;

function Balls49Record({ data }) {
  const [days, setDays] = useState('month');
  const view = data[days];
  const markets = view.markets.filter(m => m.play.draws || m.wait.draws);
  return <section aria-labelledby="record-49ja">
    <div className="cp-head">
      <div>
        <h2 id="record-49ja">49ja auto tip</h2>
        <p className="cp-lead">Before each draw, the auto tip says PLAY or WAIT for each game, using earlier draws only.</p>
      </div>
      <div className="cp-switch" role="group" aria-label="Time window">
        <button type="button" aria-pressed={days === 'week'} onClick={() => setDays('week')}>7 days</button>
        <button type="button" aria-pressed={days === 'month'} onClick={() => setDays('month')}>30 days</button>
      </div>
    </div>
    {!markets.length ? <p className="cp-message">No settled draws with a saved auto tip in the last {view.days} days yet.</p> : <><div className="cp-panel record-graph">
      <h3>Better or worse than luck</h3><ChanceNote>Each bar is a win rate minus luck, in percentage points.</ChanceNote>
      <AgainstLine rows={luckGaps(markets)} middle="Luck" /></div>
    <div className="cp-panel">
      <div className="record-key"><span>{view.draws.toLocaleString()} settled draws, {day(view.from)} to {day(view.to)}</span><span><i aria-hidden="true" />Luck: what a random pick of the same kind wins</span></div>
      <Columns />
      <ul className="record-list">
        {markets.map(m => { const luck = m.play.luckRate ?? m.wait.luckRate; return <li key={m.market} className="record-row">
          <div><h3>{m.name}</h3><Verdict verdict={m.verdict} /><p className="record-small">Luck {pct(luck)}</p></div>
          <Bars luck={luck} rows={[
            { kind: 'play', label: 'PLAY', rate: m.play.winRate, count: won(m.play.wins, m.play.draws) },
            { kind: 'wait', label: 'WAIT', rate: m.wait.winRate, count: won(m.wait.wins, m.wait.draws) },
          ]} />
          <Streaks play={m.play} wait={m.wait} />
        </li>; })}
      </ul>
    </div></>}
  </section>;
}

function FootballRecord({ data }) {
  const gaps = playWaitGaps(data.markets.filter(m => Date.parse(m.rulesFrom) <= Date.now()));
  return <section aria-labelledby="record-football">
    <div className="cp-head"><div>
      <h2 id="record-football">Virtual football PLAY / WAIT</h2>
      <p className="cp-lead">Each market has a rule that says PLAY or WAIT. We chose the rules from past rounds, so only rounds after that are counted here.</p>
    </div></div>
    {gaps.length > 0 && <div className="cp-panel record-graph"><h3>Did PLAY beat WAIT?</h3><ChanceNote>Each bar is the PLAY win rate minus the WAIT win rate, in percentage points.</ChanceNote>
      <AgainstLine rows={gaps} middle="Same" /></div>}
    <div className="cp-panel">
      <Columns />
      <ul className="record-list">
        {data.markets.map(m => { const notYet = Date.parse(m.rulesFrom) > Date.now(); return <li key={m.market} className="record-row">
          <div><h3>{m.name}</h3>{!notYet && <Verdict verdict={m.verdict} />}
            <p className="record-small">{m.rule === 'after a win' ? 'PLAY after an Under 1.5 round wins' : m.market === 'over' ? `PLAY when both picks are ${m.playFrom}%+` : `PLAY at ${m.playFrom}%+`}, counted from {day(m.rulesFrom)}</p></div>
          {notYet ? <p className="record-new">This rule is new. Counting starts at midnight on {day(m.rulesFrom)}, Nigeria time. Rounds before that were used to choose the rule, so they don’t count.</p> : <>
            <div>
              <Bars rows={[
                { kind: 'play', label: 'PLAY', rate: m.play.winRate, count: won(m.play.wins, m.play.rounds) },
                { kind: 'wait', label: 'WAIT', rate: m.wait.winRate, count: won(m.wait.wins, m.wait.rounds) },
              ]} />
              {m.market === 'win' && m.play.returnPer100 !== null && <p className="record-money">₦100 on every PLAY pick came back as <strong>₦{m.play.returnPer100}</strong>{m.play.returnPer100 < 100 ? ', a loss' : m.play.returnPer100 > 100 ? ', a profit' : ''}.</p>}
            </div>
            <Streaks play={m.play} wait={m.wait} />
          </>}
          {m.backtest && <details className="record-test"><summary>How this rule did when we chose it</summary><p>On {day(m.backtest.date)}: PLAY won {pct(m.backtest.play)}, WAIT {pct(m.backtest.wait)}.{m.backtest.couldBeChance && ' That test could not tell this gap from chance, so treat this rule as weak.'}</p></details>}
        </li>; })}
      </ul>
    </div>
    <p className="cp-note">NG has no PLAY / WAIT: confidence made no difference to its results. Every pick, in every market, is on <a href="virtual-results.html">Virtual Results</a>.</p>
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
  return <main className="cp-page record-page">
    <PageBand title="Our record" text="How our PLAY and WAIT calls really did. Every win and every loss is counted, and nothing is left out.">
      {data && <><strong>{data.balls49.month.draws.toLocaleString()}</strong><span>settled 49ja draws checked</span></>}
    </PageBand>
    <div className="cp-wrap cp-body pg">
      {state.loading ? <p className="cp-message" role="status">Loading the record…</p>
        : state.failed ? <p className="cp-message" role="status">The record isn’t available right now. Try again in a minute.</p>
        : <>
          <Balls49Record data={data.balls49} />
          <DailyRecord />
          {data.football ? <FootballRecord data={data.football} /> : <p className="cp-message" role="status">The virtual football record isn’t available right now.</p>}
          <section className="record-howto" aria-labelledby="record-howto">
            <h2 id="record-howto">How to read this</h2>
            <dl>
              <div><dt>A good call</dt><dd>PLAY wins more often than WAIT. For 49ja it should also beat luck.</dd></div>
              <div><dt>Too few to judge</dt><dd>A verdict needs at least 30 results on each side. Small numbers swing a lot.</dd></div>
              <div><dt>Beat luck</dt><dd>The gap is too big to be chance, about 1 time in 20. Even then, past results don’t promise the next draw.</dd></div>
            </dl>
            <p className="cp-note">Every 49ja pick is on <a href="history.html">Results</a>. The numbers here update every minute.</p>
          </section>
        </>}
    </div>
  </main>;
}

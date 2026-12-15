import React, { useEffect, useState } from 'react';
import { MARKETS } from '../market-dashboard.js';
import './market-dashboard.css';

// Why our picks lost (loss-review.js on the server): what each losing draw did, and whether a
// situation known before the draw goes with losing more often.
const HISTORY_API = import.meta.env.VITE_HISTORY_API_URL || '/api/public-history';
const LOSS_API = HISTORY_API.replace(/public-history(?:\?.*)?$/, 'public-loss-review');
const pct = (part, whole) => whole ? `${(part / whole * 100).toFixed(1).replace(/\.0$/, '')}%` : '—';
const time = t => t ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(t) : '—';
const VERDICT = {
  few: ['small', 'Too few draws yet'], same: ['luck', 'No real difference'],
  worse: ['below', 'We lose more often'], better: ['above', 'We lose less often'],
};

// The rule in use, its losing run against the run that would make it switch, and past switches.
function RuleSwitches({ m }) {
  const now = m.now, switches = m.switches || [], rules = m.rules || [];
  return <div className="md-card"><div className="md-card-title"><strong>Rule changes</strong>
    <span>A market keeps its rule until it loses more times in a row than its longest losing run in the last 100 draws. Then it takes the other rule that lost least on the 100 draws before.</span></div>
    {now ? <p className="lr-now">Now: <b>{now.label}</b> · losing run <b>{now.run}</b> · switches after <b>{now.longest + 1}</b> losses in a row</p>
      : <p className="lr-now md-muted">No rule recorded yet.</p>}
    {switches.length ? <div className="md-table-wrap"><table className="md-table lr-table">
      <thead><tr><th scope="col">From draw</th><th scope="col">Change</th><th scope="col">Why</th><th scope="col">Replay of the 100 draws before</th></tr></thead>
      <tbody>{switches.map(x => <tr key={`${x.drawId}-${x.to}`}>
        <th scope="row">{x.drawId}<small className="md-muted"> {time(x.time)}</small></th>
        <td>{x.fromLabel} → <b>{x.toLabel}</b></td>
        <td>Lost {x.run} in a row; longest in the last 100 draws was {x.longest}</td>
        <td className="lr-replay">{x.replay.length ? x.replay.map(r => <span key={r.rule} className={r.rule === x.to ? 'is-chosen' : ''}>
          {r.label}: {r.judged ? `lost ${r.losses} of ${r.judged}` : 'no picks'}</span>) : <span>Not enough draws; took the next rule</span>}</td>
      </tr>)}</tbody>
    </table></div> : <p className="md-empty">No rule changes yet.</p>}
    <div className="lr-rule-totals">{rules.map(r => <span key={r.rule}><b>{r.label}</b> {r.picks ? `lost ${pct(r.losses, r.picks)} of ${r.picks} picks` : 'not used yet'}</span>)}</div>
  </div>;
}

// onRulesSince: told when rule switching started, { time (ms, the hour start), drawId }, or null before it has.
// refresh: changes when a new draw is settled, to reload at once.
export default function LossReview({ since, fromDraw = null, refresh = 0, onRulesSince }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [market, setMarket] = useState('betzero');

  useEffect(() => {
    let disposed = false, timer, controller;
    async function load() {
      controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(`${LOSS_API}?days=31${since ? `&since=${since}` : ''}${fromDraw ? `&fromDraw=${fromDraw}` : ''}`, { credentials: 'include', cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Could not load the loss review.');
        const body = await response.json();
        if (!disposed) { setData(body); setError(''); onRulesSince?.(Number.isFinite(body?.rulesSince) && Number.isSafeInteger(body?.rulesFromDraw) ? { time: body.rulesSince, drawId: body.rulesFromDraw } : null); }
      } catch (e) {
        if (!disposed) setError(e.name === 'AbortError' ? 'The loss review request timed out.' : e.message);
      } finally {
        clearTimeout(timeout);
        if (!disposed) timer = setTimeout(load, 60000);
      }
    }
    load();
    return () => { disposed = true; clearTimeout(timer); controller?.abort(); };
  }, [since, fromDraw, refresh]);

  const m = data?.markets?.[market];
  const name = MARKETS.find(([key]) => key === market)?.[1] || market;

  return <section className="md" aria-labelledby="lr-title">
    <div className="md-head">
      <div><span className="overline">LOSS REVIEW · SINCE THE NEW RULES</span><h2 id="lr-title">Why we lost</h2>
        <p>For every losing pick: what the draw did, and what the situation was just before it. Every situation is also kept for wins, so we can see whether we really lose more often in it, or whether it happens just as often when we win.</p></div>
      <label className="lr-select">Market <select value={market} onChange={e => setMarket(e.target.value)}>
        {MARKETS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
    </div>
    {error && <p className="md-error" role="alert">{error}</p>}
    {!m ? <p className="md-empty">{error ? 'No loss review yet.' : 'Loading the loss review…'}</p> : <>
      <div className="md-kpis">
        <div className="md-kpi"><span>{name} picks settled</span><strong>{m.settled.toLocaleString()}</strong><small>wins and losses only</small></div>
        <div className="md-kpi"><span>Losses</span><strong>{m.losses.toLocaleString()}</strong><small>{pct(m.losses, m.settled)} of picks</small></div>
      </div>

      <RuleSwitches m={m} />

      <div className="md-charts">
        <div className="md-card"><div className="md-card-title"><strong>What happened when we lost</strong><span>One loss can have more than one reason.</span></div>
          {m.happened.length ? <ul className="lr-bars">
            {m.happened.map(h => <li key={h.key}>
              <span className="lr-label">{h.label}</span>
              <span className="lr-track" aria-hidden="true"><span style={{ width: `${Math.max(2, h.count / m.losses * 100)}%` }} /></span>
              <span className="lr-value"><b>{h.count.toLocaleString()}</b> {pct(h.count, m.losses)}</span>
            </li>)}
          </ul> : <p className="md-empty">No losses yet.</p>}
        </div>

        <div className="md-card"><div className="md-card-title"><strong>Latest losses</strong><span>Newest first, Nigeria time.</span></div>
          {m.recent.length ? <ol className="lr-recent">
            {m.recent.map(r => <li key={r.drawId}><span className="md-muted">Draw {r.drawId} · {time(r.time)}</span>{r.story}</li>)}
          </ol> : <p className="md-empty">No losses yet.</p>}
        </div>
      </div>

      <div className="md-card"><div className="md-card-title"><strong>Does the situation before the draw matter?</strong>
        <span>How often we lose when the situation is true, against when it is not. Judged only with 100 picks on each side.</span></div>
        {m.situations.length ? <div className="md-table-wrap"><table className="md-table lr-table">
          <thead><tr><th scope="col">Situation before the draw</th><th scope="col">Lost when true</th><th scope="col">Lost when not</th><th scope="col">Verdict</th></tr></thead>
          <tbody>{m.situations.map(s => {
            const [key, text] = VERDICT[s.verdict] || VERDICT.few;
            return <tr key={s.key}><th scope="row">{s.label}</th>
              <td><strong>{pct(s.yes.losses, s.yes.picks)}</strong><small>{s.yes.losses} of {s.yes.picks}</small></td>
              <td><strong>{pct(s.no.losses, s.no.picks)}</strong><small>{s.no.losses} of {s.no.picks}</small></td>
              <td><span className={`md-verdict is-${key}`}>{text}</span></td></tr>;
          })}</tbody>
        </table></div> : <p className="md-empty">No situations recorded yet.</p>}
      </div>
    </>}
    <p className="md-foot">The draws are random, so most situations should show no real difference. A "We lose more often" verdict needs a gap too large to be luck (3 standard errors); if one appears and stays for days, it is worth a rule that skips that situation.</p>
  </section>;
}

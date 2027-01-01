import React, { useState } from 'react';
import { apiRequest } from '../auth';
import './safest-plans.css';

const STAKES = [50, 100, 200, 500, 1000], SHOWN = 5;
const naira = value => `₦${Math.round(value).toLocaleString('en-NG')}`;
const losses = n => `${n} ${n === 1 ? 'loss' : 'losses'}`;

// Every plan, the one that fell least and bet least first. names: draw choice id to its label.
export default function SafestPlans({ names, onChoose }) {
  const [stake, setStake] = useState(100), [answer, setAnswer] = useState(null), [all, setAll] = useState(false);
  const [loading, setLoading] = useState(false), [error, setError] = useState('');
  async function load(base) {
    setLoading(true); setError('');
    try { setAnswer(await apiRequest(`/public-safest-plans?base=${base}`)); }
    catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }
  const plans = answer?.plans || [];
  return <section aria-labelledby="safest-title">
    <div className="cp-head"><div><h2 id="safest-title">Safest plans first</h2><p className="cp-lead">Compare every game and draw window. The plan that fell least and needed the smallest big bet comes first.</p></div>
      <div className="cp-controls">
        <label className="cp-field">Stake per selection<select value={stake} disabled={loading} onChange={e => { const next = Number(e.target.value); setStake(next); if (answer) load(next); }}>{STAKES.map(n => <option key={n} value={n}>{naira(n)}</option>)}</select></label>
        <button type="button" className="btn btn-primary" disabled={loading} onClick={() => load(stake)}>{loading ? 'Testing every plan...' : answer ? 'Test again' : 'Show safest plans first'}</button>
      </div></div>
    {error && <p className="cp-message" role="alert">Could not rank the plans: {error}</p>}
    {answer && <div className={`cp-panel sp-panel${loading ? ' is-old' : ''}`} aria-busy={loading}>
      <ol className="sp-list">{plans.slice(0, all ? undefined : SHOWN).map((plan, i) => <li key={`${plan.key}-${plan.window}`}>
        <button type="button" onClick={() => onChoose(plan, answer.base)} aria-label={`${i + 1}. ${plan.name}, ${names[plan.window]}. Open this plan`}>
          <i>{i + 1}</i>
          <span className="sp-name"><strong>{plan.name}{plan.good && <em>Good</em>}</strong><small>{[plan.window, ...plan.also].map(id => names[id]).join(', ')}</small>
            <small>Enter after {plan.waitLosses ? losses(plan.waitLosses) : 'a win'}. Pause after {losses(plan.pauseLosses)}. {plan.bets.toLocaleString()} plays tested.</small></span>
          <span className="sp-fact"><small>Most it fell</small><b>{naira(plan.fell)}</b></span>
          <span className="sp-fact"><small>Biggest bet</small><b>{naira(plan.biggest)}</b></span>
          <span className="sp-fact"><small>Ended</small><b className={plan.net < 0 ? 'cp-loss' : 'cp-win'}>{naira(Math.abs(plan.net))} {plan.net < 0 ? 'down' : 'up'}</b></span>
        </button></li>)}</ol>
      {plans.length > SHOWN && <button type="button" className="btn btn-secondary sp-more" onClick={() => setAll(v => !v)}>{all ? `Show the safest ${SHOWN}` : `Show all ${plans.length} plans`}</button>}
      <p className="cp-note">Every plan was tested on the same 7 days of older draws with {naira(answer.base)} per selection. Press a plan to open it below. A safer plan risks less, but any of them can still lose.{answer.left > 0 && ` ${answer.left} more could not be ranked: too few results, or a stake that grows too big.`}</p>
    </div>}
  </section>;
}

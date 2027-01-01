import React, { useState } from 'react';
import { apiRequest } from '../auth';

const markets = [['betzero','BetZero'],['bet49','Bet49'],['rainbow','Rainbow'],['hilo','High / Low'],['totalColor','Total Color 3-way'],['totalColor1','Winning Color'],];
const money = value => `NGN ${Number(value).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
const riskLevels = { off: { label: 'Off', percent: 100 }, low: { label: 'Low', percent: 10 }, medium: { label: 'Medium', percent: 25 }, high: { label: 'High', percent: 50 } };
function RiskBudgetSummary({ plan }) {
  const level = riskLevels[plan.request.riskLevel || 'off'];
  if (!plan.request.capitalMode || !level || plan.request.riskLevel === 'off' || !plan.request.riskLevel) return null;
  return <p><strong>Suggested risk budget: {level.label} ({level.percent}%) — {money(plan.sizingBudget)}</strong><br />This sizes the complete sequence across your selected games. The base stake is shown separately. {plan.request.riskWarningOnly ? 'Reaching this amount triggers a warning; automation continues.' : 'Your existing stop settings still apply.'}</p>;
}
// Good or not good, and what the plan did in its test (plan-test.js).
function PlanTest({ test }) {
  const o = test.older, why = [
    test.status === 'weaker' && 'won less often than playing every pick on the newest draws',
    test.status === 'insufficient' && 'has too few plays on the newest draws to judge',
    o && o.net <= 0 && (o.bets ? 'lost money on the older draws' : 'never played on the older draws'),
    !o && 'could not be tested on older draws just now',
  ].filter(Boolean);
  return <><p><strong className={test.good ? 'cp-win' : 'cp-loss'}>{test.good ? 'Test: good' : 'Test: not good'}</strong>. {test.good ? 'It passed on the newest draws and ended up on the older ones. That is not a promise for the next draws.' : `It ${why.join(' and ')}.`}</p>
    <dl className="resource-facts"><div><dt>Newest draws: this plan won</dt><dd>{test.newest.winRate ?? '--'}%</dd></div><div><dt>Newest draws: every pick won</dt><dd>{test.newest.everyRate ?? '--'}%</dd></div>
      {o && <><div><dt>Older draws tested</dt><dd>{o.draws.toLocaleString()}</dd></div><div><dt>Would have ended</dt><dd>{money(Math.abs(o.net))} {o.net < 0 ? 'down' : 'up'}</dd></div><div><dt>Ran out of steps</dt><dd>{o.ranOut} {o.ranOut === 1 ? 'time' : 'times'}</dd></div><div><dt>Biggest bet on one draw</dt><dd>{money(o.biggest)}</dd></div></>}</dl></>;
}
export default function AutomationSuggestion({ control, disabled, onSaved, onUseWebsite }) {
  const query = new URLSearchParams(window.location.search);
  const saved = control.suggestionStrategy;
  const [input,setInput] = useState(() => saved?.request || { games: [markets.some(([id]) => id === query.get('suggestion')) ? query.get('suggestion') : 'betzero'], window: ['today','week'].includes(query.get('window')) ? query.get('window') : Number(query.get('window')) || 100, base: Math.max(50, Number(query.get('base')) || 50), capitalMode: true, capital: '', autoUpdate: false, bet49ProfitMode: query.get('bet49ProfitMode') === 'accumulating' ? 'accumulating' : 'fixed' });
  const [preview,setPreview] = useState(null), [error,setError] = useState(''), [loading,setLoading] = useState(false), [accept,setAccept] = useState(false);
  const locked = disabled || loading || control.controller !== 'website' || control.running || control.busy;
  // Say exactly what blocks editing; resetting the session does not change who is in control.
  const lockReason = control.controller !== 'website' ? 'The extension controls this session, so plans can only be edited from the extension. Switch to website control to edit them here.'
    : control.running ? 'Automation is running. Stop it to edit plans; your progression is kept.'
    : control.busy ? 'A placed bet or a recovery sequence is still in progress. Plans can be edited once it settles.'
    : disabled ? 'Waiting for a fresh connection to your extension.' : '';
  function change(key,value) { setInput(s => ({...s,[key]:value,...(key === 'capitalMode' && !value ? {riskLevel:'off'} : {})})); setPreview(null); setError(''); }
  function select(id,checked) {
    change('games', checked ? [...input.games, id] : input.games.filter(g => g !== id));
  }
  async function submit(apply) {
    setLoading(true); setError('');
    try {
      if (apply && !window.confirm('Save this reviewed strategy? Warning-only mode, if selected, bypasses stop loss, take profit, planned recovery-attempt limits and allocated-capital stops. Losses can exceed the suggested amount. Execution safety pauses still apply. Automation stays stopped; press Start separately.')) return;
      const result = await apiRequest('/account/automation/command', { method:'POST', body:JSON.stringify({ action:apply?'strategy-apply':'strategy-preview', revision:control.revision, settings:apply?{...preview.request,token:preview.token,...(preview.tests?{toDraw:preview.toDraw,fromDraw:preview.fromDraw,accept}:{})}:{...input,tested:true} }) });
      if (apply) { setPreview(null); await onSaved(); }
      else { setAccept(false); setPreview(result.preview); }
    } catch(e) { setError(e.message); setPreview(null); } finally { setLoading(false); }
  }
  return <section className="content-card automation-suggestion">
    <h2>Suggested strategies</h2>
    <p>Choose one or more games. Preview the complete entry, pause and recovery plan before saving.</p>
    {locked && lockReason && <div className="automation-warning" role="status"><p>{lockReason}</p>{control.controller !== 'website' && onUseWebsite && <button type="button" className="btn btn-primary" disabled={disabled} onClick={onUseWebsite}>Use website control</button>}</div>}
    {saved && <div className="automation-notice" role="status"><strong>{saved.request.autoUpdate?'Auto strategy: ON':'Auto strategy: OFF'}</strong><p>{saved.message}</p>{saved.capital !== null && <p>Allocated capital: {money(saved.capital)} · Available after settled bets: {money(saved.available)}</p>}<p>{saved.plans.map(p => `${p.name}: ${money(p.base)} per selection${p.key === 'bet49' ? ` (${saved.request.bet49ProfitMode === 'accumulating' ? 'accumulating' : 'same'} profit)` : ''}`).join(' · ')}</p>{saved.needsReview && <p>Review and reapply a plan before starting.</p>}</div>}
    {saved && <RiskBudgetSummary plan={saved} />}
    {saved?.request.riskWarningOnly && saved.risk && <p className="automation-warning" role="status">{saved.risk.warnedAt ? 'Risk threshold reached. Automation continues. ' : 'Warning-only risk tracking. '}Net settled loss since this suggestion: {money(saved.risk.loss)} / {money(saved.risk.threshold)}. The counter resets only when a different setup is applied.</p>}
    <fieldset disabled={locked}>
      <legend>Select games</legend>
      <div className="strategy-game-options">{markets.map(([id,label]) => <label className="automation-check" key={id}><input type="checkbox" checked={input.games.includes(id)} onChange={e=>select(id,e.target.checked)} />{label}</label>)}</div>
      <p className="automation-help">Multiple games share one capital allocation. </p>
      <div className="automation-fields">
        {input.games.includes('bet49') && <label>Bet49 profit (7.80 odds)<select value={input.bet49ProfitMode || 'fixed'} onChange={e=>change('bet49ProfitMode',e.target.value)}><option value="fixed">Same profit</option><option value="accumulating">Accumulating profit</option></select></label>}
        <label>Review history<select value={input.window} onChange={e=>change('window',Number(e.target.value)||e.target.value)}>{[50,100,200,500,1000].map(n=><option key={n} value={n}>Last {n} draws</option>)}<option value="today">All draws today</option><option value="week">Last 7 days</option></select></label>
        <label>Stake setup<select value={input.capitalMode?'capital':'base'} onChange={e=>change('capitalMode',e.target.value==='capital')}><option value="capital">Calculate from my capital</option><option value="base">Enter my base stake</option></select></label>
        {input.capitalMode ? <label>Allocated capital (NGN)<input type="number" min="50" max="10000000" step="1" value={input.capital} onChange={e=>change('capital',e.target.value)} placeholder="Enter your automation budget" /></label> : <label>Base per selection (NGN)<input type="number" min="50" max="50000" step="1" value={input.base} onChange={e=>change('base',e.target.value)} /></label>}
        {input.capitalMode && <label>Suggested risk budget (optional)<select value={input.riskLevel || 'off'} onChange={e=>change('riskLevel',e.target.value)} aria-describedby="suggestion-risk-help">
          <option value="off">Off — use my existing capital calculation</option>
          <option value="low">Low — 10% of capital</option>
          <option value="medium">Medium — 25% of capital</option>
          <option value="high">High — 50% of capital</option>
        </select></label>}
      </div>
      {input.capitalMode && <p className="automation-help" id="suggestion-risk-help">{input.riskLevel && input.riskLevel !== 'off'
        ? <>{Number(input.capital) > 0 && Number.isFinite(Number(input.capital)) && <>With {money(input.capital)}, {riskLevels[input.riskLevel]?.label} uses <strong>{money(Math.floor(Number(input.capital) * riskLevels[input.riskLevel].percent / 100))}</strong> to size the full sequence. </>}Preview calculates a smaller base stake that fits the suggested recovery plan. All selected games share this budget. These levels describe stake sizing, not winning chances.</>
        : 'Optional: choose a percentage of capital for sizing the suggested sequence. Off keeps the existing capital calculation.'}</p>}
      <label className="automation-check"><input type="checkbox" role="switch" checked={input.autoUpdate} onChange={e=>change('autoUpdate',e.target.checked)} />Update suggested rules after a settled recovery win</label>
      {input.autoUpdate && <label className="automation-check"><input type="checkbox" checked={input.riskWarningOnly === true} onChange={e=>change('riskWarningOnly',e.target.checked)} />Warn only at the suggested risk amount; keep automation running</label>}
      {input.autoUpdate && input.riskWarningOnly && <p className="automation-warning">Stop loss, take profit, allocated-capital stops and planned recovery-attempt limits are bypassed in this mode. Losses can exceed the suggested reserve. Manual Stop and execution safety pauses remain available. Entry pauses and circuit breakers still apply.</p>}
      <p className="automation-help">Capital sizing recalculates after recovery completes, using net results including earlier losses. New rules apply only within your selected games, after every active recovery finishes. Existing limits stay in force unless warning-only mode is selected. A different setup applies after a settled recovery win, with no execution awaiting acknowledgement.</p>
      <button type="button" className="btn btn-secondary" onClick={()=>submit(false)}>Test latest plans</button>
    </fieldset>
    {error && <p role="alert" className="automation-warning">{error}</p>}
    {preview && <div className="strategy-preview"><h3>Your proposed setup</h3><RiskBudgetSummary plan={preview} /><p>{preview.draws} draws reviewed · Combined planned reserve: <strong>{money(preview.reserve)}</strong></p><div className="automation-game-grid">{preview.plans.map(p=><article className="content-card" key={p.key}><h3>{p.name}</h3>{preview.tests && <PlanTest test={preview.tests.find(t=>t.key===p.key)} />}{p.key === 'bet49' && <p>One number at 7.80 odds; {preview.request.bet49ProfitMode === 'accumulating' ? 'accumulating' : 'same'} profit.</p>}<dl className="resource-facts"><div><dt>Base per selection</dt><dd>{money(p.base)}</dd></div><div><dt>Entry</dt><dd>{p.waitLosses ? `After ${p.waitLosses} observed losses` : 'After a win'}</dd></div><div><dt>Pause</dt><dd>After {p.pauseLosses} played losses</dd></div><div><dt>Recovery attempts</dt><dd>{p.steps}</dd></div><div><dt>Planned reserve</dt><dd>{money(p.reserve)}</dd></div></dl><p>After a pause, wait for a win and repeat entry. Unplayed wins do not erase recovery losses.</p></article>)}</div><p>This entire reserve can be lost. Warning-only mode allows losses beyond this reserve. Otherwise existing stop loss and take profit limits remain in force. Circuit breaker pauses still apply. Saving turns off rollover, weighted stakes, flat betting and separate sniper filters so this complete plan controls entry and stakes.</p>{preview.good === false && <label className="automation-check"><input type="checkbox" checked={accept} onChange={e=>setAccept(e.target.checked)} />I have seen the test. Use this plan anyway.</label>}<button type="button" className="btn btn-primary" disabled={locked || (preview.good === false && !accept)} onClick={()=>submit(true)}>Save these plans · keep paused</button></div>}
    <p className="automation-help">Keep your betting site and the extension connected. Plans continue with the dashboard closed. In warning-only mode, an unavailable new suggestion keeps the current plan running; updates are retried after a settled recovery win. Other modes pause for review.</p>
  </section>;
}

import React, { useState } from 'react';
import { ECONOMICS, planRows } from '../plan-pictures.js';
import { GameTabs } from './PageBand.jsx';
import PlanPictures from './PlanPictures.jsx';
import { useMemberTools } from '../member-tools.js';

const money = n => `NGN ${n.toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
const rate = n => n == null ? '--' : `${n}%`;

export default function GameplayPlan({ markets, game, onGameChange, base, onBaseChange, automationWindow, automationDisabled }) {
  const { betting } = useMemberTools();
  const [bet49ProfitMode, setBet49ProfitMode] = useState('fixed'), [pictures, setPictures] = useState(false);
  const market = markets.find(m => m.key === game);
  if (!market) return null;
  const plan = market.gameplay, economics = ECONOMICS[game];
  const validBase = Number.isFinite(Number(base)) && Number(base) >= 1 && Number(base) <= 1000000;
  const supported = plan?.status === 'candidate';
  const hasRule = Number.isInteger(plan?.waitLosses);
  const worst = hasRule ? Math.max(plan.training.worstPlayedRun, plan.validation.worstPlayedRun) : 0;
  // One extra attempt after the observed recovery run. This is a display bound, not a risk guarantee.
  const steps = Math.min(12, worst + 1), ready = validBase && economics && hasRule;
  const rows = ready ? planRows(game, base, steps, bet49ProfitMode) : [];
  const biggest = rows.at(-1)?.total || 1;
  return <section className="gameplan" aria-labelledby="gameplan-title">
    <div className="cp-head"><div><h2 id="gameplan-title">Game plan</h2><p className="cp-lead"><strong className={supported ? 'cp-win' : undefined}>{supported ? 'History-based plan to review.' : plan?.status === 'weaker' ? 'This plan did not improve newer results.' : 'More results needed.'}</strong>{!supported && ` Observe longer. Any plan below is an illustration only${betting ? ', and your extension will ask you to confirm it' : ''}.`}</p></div>
      {ready && <button type="button" className="btn cp-btn-main" onClick={() => setPictures(true)}>Show me in pictures</button>}</div>
    {ready && pictures && <PlanPictures name={market.name} plan={plan} rows={rows} path={planRows(game, base, plan.pauseLosses + 1, bet49ProfitMode).map(row => row.total)} supported={supported} onClose={() => setPictures(false)} />}
    <GameTabs items={markets.map(m => [m.key, m.name])} value={game} onChange={onGameChange} />
    {hasRule && <ol className="cp-steps gameplan-rules">
      <li><h3>Enter</h3><strong>{plan.waitLosses ? `After ${plan.waitLosses} losses in a row` : 'After a result wins'}</strong><p>Count from a fresh win. Play the next available pick. Entry step: {plan.waitLosses + 1}.</p></li>
      <li><h3>Pause</h3><strong>After {plan.pauseLosses} played {plan.pauseLosses === 1 ? 'loss' : 'losses'} in a row</strong><p>Count only bets you placed in this batch.</p></li>
      <li><h3>Resume</h3><strong>Wait for a win, then repeat entry</strong><p>Continue with your next recovery stake, not the base stake.</p></li>
      <li><h3>Stop</h3><strong>When your planned reserve runs out</strong><p>Stop and review. A fully recovering bet win starts a new base-stake sequence.</p></li>
    </ol>}
    <div className="gameplan-money">
      <div className="gameplan-stake">
        <label className="cp-field">Base stake per selection (NGN)<input type="number" min="1" max="1000000" step="any" value={base} onChange={e => onBaseChange(e.target.value)} /></label>
        {game === 'bet49' && <label className="cp-field">Bet49 profit<select value={bet49ProfitMode} onChange={e => setBet49ProfitMode(e.target.value)}><option value="fixed">Same profit</option><option value="accumulating">Accumulating profit</option></select></label>}
        {!validBase && <p role="alert">Enter a stake from NGN 1 to NGN 1,000,000.</p>}
        {rows.length > 0 && <div className="gameplan-reserve"><span>Illustrated reserve for {steps} {steps === 1 ? 'attempt' : 'attempts'}</span><strong>{money(rows.at(-1).reserve)}</strong><p>This entire amount can be lost. It is not a safe budget.</p></div>}
      </div>
      {rows.length > 0 ? <div className="cp-panel"><h3>Your stake amounts</h3><p>{economics[1]} selection{economics[1] > 1 ? 's' : ''} per draw. {game === 'bet49' && 'Uses one number at 7.80 odds. '}Move down one row after each played loss.</p>
        <div className="cp-table-scroll" tabIndex="0" role="region" aria-label="Recovery stake table"><table className="cp-table"><thead><tr><th scope="col">Attempt</th><th scope="col">Each selection</th><th scope="col">Total stake</th><th scope="col">Reserve so far</th></tr></thead><tbody>{rows.map(r => <tr key={r.step}><th scope="row">{r.step}</th><td><b>{money(r.stake)}</b></td><td>{money(r.total)}<i className="gameplan-bar" style={{ width: `${Math.max(2, r.total / biggest * 100)}%` }} /></td><td>{money(r.reserve)}</td></tr>)}</tbody></table></div>
        {worst + 1 > 12 && <p>Only 12 attempts shown. The historical losing run was longer.</p>}</div>
        : validBase && <p className="cp-message">{hasRule && !economics ? 'Choose a supported game to see stake amounts.' : 'Stake amounts appear once there are enough results for this game.'}</p>}
    </div>
    {hasRule && <div>
      <details className="cp-more"><summary>Why this plan?</summary><p>{plan.reason}</p><p>Older results: {plan.training.wins} wins / {plan.training.losses} losses ({rate(plan.training.winRate)}). Newer results: {plan.validation.wins} wins / {plan.validation.losses} losses ({rate(plan.validation.winRate)}). Playing every eligible pick on newer results: {rate(plan.baseline.winRate)}.</p><p>Worst played losing run: {worst}, including losses across pauses. Current observed run in this window: {market.currentLosses}. This is not your personal betting state or a live entry signal.</p><p>Rules are ranked by older-sample win rate, then shorter losing runs, then sample size. This compares results, not profit.</p></details>
      <details className="cp-more"><summary>How the amounts work</summary><p>The table uses {game === 'bet49' && bet49ProfitMode === 'accumulating' ? 'an accumulating base-profit target (base profit times attempt)' : 'a fixed base-profit target'} and one winning selection at {economics ? economics[0].toFixed(2) : "variable"} odds. It shows the historical played-loss run plus one attempt, capped at 12. It does not use your capital or personal loss budget.</p><p>Every row assumes earlier played attempts lost. Pauses and unplayed wins do not reset recovery. Skipped draws do not count as losses. Later stakes round up to whole naira. Fees, payout limits, partial bets and rollover modes are not included.{betting && ' These amounts do not change your extension settings.'}</p></details>
    </div>}
    {betting && automationWindow && <div className="cp-panel plan-transfer"><h2>Use this plan with your extension</h2><p><a href="automation.html">Choose multiple plans or calculate stakes from capital</a></p>{hasRule && !automationDisabled && Number.isSafeInteger(Number(base)) && Number(base)>=50 && Number(base)<=50000 ? <a className="btn btn-primary" href={`automation.html?suggestion=${encodeURIComponent(game)}&base=${Number(base)}&window=${automationWindow}&bet49ProfitMode=${bet49ProfitMode}`}>Preview automation setup</a> : <p>A plan, fresh history and a whole-naira base stake from 50 to 50,000 are needed to transfer settings.</p>}<p>Requires your linked extension access. On Automation, select multiple eligible plans or enter capital to calculate stakes. Preview and save while stopped.</p></div>}
    {betting && !automationWindow && <div className="cp-panel plan-transfer"><h2>Use this plan with your extension</h2><p>The extension can only follow plans made from 1,000 draws or fewer. Choose one of those draw windows above to send a plan to it.</p></div>}
    <p className="cp-note">Past results do not guarantee future wins. No bets or settings are changed here.</p>
  </section>;
}

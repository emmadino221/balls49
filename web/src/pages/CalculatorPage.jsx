import '../../../balls49-extension/tc1-staking.js';
import '../../../balls49-extension/bet49-staking.js';
import React, { useMemo, useState } from 'react';
import { AVERAGE_RETURN, HIT_CHANCES, LOSS_CHANCE, netResult, nextStake as nextFourStake } from '../bet49-four.js';

export const strategies = [
  { id: 'betzero', label: 'BetZero', odds: 1.65, type: 'odds' },
  // One number that must NOT come out, at 1.10 odds.
  { id: 'betzeroSingle', label: 'BetZero Single', odds: 1.1, type: 'odds' },
  { id: 'bet49', label: 'Bet49 - same profit', odds: 7.8, type: 'bet49', mode: 'fixed' },
  { id: 'bet49Accumulating', label: 'Bet49 - accumulating profit', odds: 7.8, type: 'bet49', mode: 'accumulating' },
  // Four single bets at 7.80 each draw; the stake is per number.
  { id: 'bet49Four', label: 'Bet49 four numbers - recover losses + base stake', odds: 7.8, type: 'bet49Four', mode: 'fixed' },
  { id: 'bet49FourAccumulating', label: 'Bet49 four numbers - accumulating profit', odds: 7.8, type: 'bet49Four', mode: 'accumulating' },
  { id: 'rainbow', label: 'Rainbow Color', odds: 1.5, type: 'odds' },
  { id: 'hilo', label: 'High / Low · 2×', odds: 2, multiplier: 2, type: 'multiplier' },
  { id: 'hilo140', label: 'High / Low · 1.4× progression', odds: 2, multiplier: 1.4, type: 'multiplier' },
  { id: 'totalColor', label: 'Total Color · 3-way', odds: 3.8, costFactor: 3, type: 'totalColor' },
  { id: 'totalColor1', label: 'Winning Color - same profit', odds: 3.8, type: 'totalColor1', mode: 'fixed' },
  { id: 'totalColor1Accumulating', label: 'Winning Color - accumulating profit', odds: 3.8, type: 'totalColor1', mode: 'accumulating' },
  { id: 'custom', label: 'Custom odds', odds: 2, type: 'custom' },
];

const roundMoney = value => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const naira = value => `₦${Number(value).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const FIRST_DETAIL_ROWS = 100;
const LAST_DETAIL_ROWS = 20;

export function buildSequence(strategy, baseStake, steps, customOdds, accumulating = false) {
  const firstBets = [];
  const lastBets = [];
  let totalCost = 0;
  let nextBet = baseStake;
  let largestStake = 0;
  let calculatedSteps = 0;
  let overflow = false;
  let overflowAtStep = null;
  const odds = strategy.type === 'custom' ? customOdds : strategy.odds;
  const targetProfit = baseStake * (odds - 1);

  if (!Number.isFinite(baseStake) || baseStake < 0.01 || !Number.isFinite(odds) || odds <= 1) {
    return { bets: [], total: 0, odds, calculatedSteps: 0, largestStake: 0, overflow: false, invalidStake: true };
  }

  for (let step = 1; step <= steps; step += 1) {
    if (!Number.isFinite(totalCost) || !Number.isFinite(nextBet)) {
      overflow = true;
      overflowAtStep = step;
      break;
    }
    let bet;
    let profit;
    let exposure;
    let hits;

    if (accumulating) {
      // Match accumulating-profit.js: actual rounded losses + normal first profit + base per loss.
      const target = targetProfit + (step - 1) * baseStake;
      bet = Math.ceil((totalCost + target) / (odds - 1) - 1e-9);
      if (!Number.isSafeInteger(bet) || bet < 1) { overflow = true; overflowAtStep = step; break; }
      exposure = bet;
      profit = roundMoney(bet * (odds - 1) - totalCost);
    } else if (strategy.type === 'bet49') {
      // One number at 7.80 odds, the same recovery the extension and automation use.
      bet = globalThis.Bet49Staking.nextStake(baseStake, totalCost, step - 1, strategy.mode);
      if (!bet) { overflow = true; overflowAtStep = step; break; }
      exposure = bet;
      profit = roundMoney(bet * odds - totalCost - exposure);
    } else if (strategy.type === 'bet49Four') {
      bet = nextFourStake(baseStake, totalCost, step - 1, strategy.mode);
      if (!bet) { overflow = true; overflowAtStep = step; break; }
      exposure = bet * 4;
      hits = [1, 2, 3].map(count => netResult(bet, count, totalCost));
      profit = hits[0];
    } else if (strategy.type === 'totalColor1') {
      bet = globalThis.TC1Staking.nextStake(baseStake, totalCost, step - 1, strategy.mode);
      if (!bet) { overflow = true; overflowAtStep = step; break; }
      exposure = bet;
      profit = roundMoney(bet * 2.8 - totalCost);
    } else if (strategy.type === 'multiplier') {
      bet = roundMoney(nextBet);
      profit = roundMoney((bet * 2) - (totalCost + bet));
      exposure = bet;
      nextBet = bet * strategy.multiplier;
    } else if (strategy.type === 'totalColor') {
      bet = step === 1 ? baseStake : totalCost / 0.8;
      bet = roundMoney(bet);
      exposure = bet * strategy.costFactor;
      profit = roundMoney(step === 1 ? (bet * 3.8) - (bet * 3) : 0);
    } else {
      bet = step === 1 ? baseStake : (totalCost + targetProfit) / (odds - 1);
      bet = roundMoney(bet);
      exposure = bet;
      profit = roundMoney(targetProfit);
    }

    if (!Number.isFinite(bet) || !Number.isFinite(exposure) || bet < 0 || exposure < 0) {
      overflow = true;
      overflowAtStep = step;
      break;
    }
    totalCost += exposure;
    calculatedSteps = step;
    largestStake = Math.max(largestStake, bet);
    const row = { step, bet, target: roundMoney(targetProfit + (step - 1) * baseStake), exposure: roundMoney(exposure), cumulativeRisk: roundMoney(totalCost), profit, hits };
    if (step <= FIRST_DETAIL_ROWS) {
      firstBets.push(row);
    } else {
      lastBets.push(row);
      if (lastBets.length > LAST_DETAIL_ROWS) lastBets.shift();
    }
    if (!Number.isFinite(totalCost)) {
      overflow = true;
      overflowAtStep = step;
      break;
    }
  }

  const omittedRows = Math.max(0, calculatedSteps - firstBets.length - lastBets.length);
  const bets = omittedRows > 0
    ? [...firstBets, { gap: omittedRows }, ...lastBets]
    : [...firstBets, ...lastBets];
  return { bets, total: roundMoney(totalCost), odds, calculatedSteps, largestStake, overflow, overflowAtStep, invalidStake: false };
}

export default function CalculatorPage() {
  const [strategyId, setStrategyId] = useState('betzero');
  const [baseStake, setBaseStake] = useState('500');
  const [steps, setSteps] = useState('5');
  const [capital, setCapital] = useState('10000');
  const [customOdds, setCustomOdds] = useState('2');
  const [accumulatingModes, setAccumulatingModes] = useState({ betzero: false, betzeroSingle: false, rainbow: false, hilo: false });
  const profitMarket = strategyId === 'hilo140' ? 'hilo' : strategyId;
  const accumulating = accumulatingModes[profitMarket] === true;
  const strategy = strategies.find(item => item.id === strategyId) || strategies[0];
  const parsedStake = Number(baseStake);
  const safeStake = Number.isFinite(parsedStake) ? Math.max(0, parsedStake) : 0;
  const parsedSteps = Number(steps);
  const safeSteps = Number.isSafeInteger(parsedSteps) ? Math.max(1, parsedSteps) : 1;
  const safeCapital = Math.max(0, Number(capital) || 0);
  const safeOdds = Math.min(1000, Math.max(1.01, Number(customOdds) || 1.01));
  const result = useMemo(
    () => buildSequence(strategy, safeStake, safeSteps, safeOdds, accumulating),
    [strategy, safeStake, safeSteps, safeOdds, accumulating],
  );
  const four = strategy.type === 'bet49Four';
  const percent = value => `${(value * 100).toFixed(value < 0.01 ? 2 : 1)}%`;
  const riskPercent = safeCapital > 0 ? (result.total / safeCapital) * 100 : null;

  return (
    <main className="page-wrap calculator-page">
      <section className="page-intro">
        <h1>Martingale calculator</h1>
        <p>Estimate a market-specific stake sequence and total exposure. This planner does not place bets or control extension automation.</p>
      </section>

      <section className="calculator-layout" aria-label="Martingale calculator">
        <form className="calculator-inputs" onSubmit={event => event.preventDefault()}>
          <div className="calculator-card-heading">
            <h2>Choose a strategy</h2>
          </div>

          <label className="calculator-field">
            <span>Strategy</span>
            <select value={strategyId} onChange={event => setStrategyId(event.target.value)}>
              {strategies.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          <fieldset className="calculator-field">
            <legend>Optional accumulating profit (off by default)</legend>
            {[['betzero','BetZero'],['betzeroSingle','BetZero Single'],['rainbow','Rainbow'],['hilo','High / Low']].map(([id,label]) => (
              <label key={id} className="automation-check"><input type="checkbox" checked={accumulatingModes[id]} onChange={event => setAccumulatingModes(current => ({ ...current, [id]: event.target.checked }))} />{label}: add one base stake to profit per loss</label>
            ))}
          </fieldset>
          {accumulating && <p className="calculator-input-note">Recovers all previous stakes, plus the first stake’s normal profit, plus one base stake for each previous loss. Stakes round up to whole naira; the result after rounding may exceed the target. This replaces the selected High/Low multiplier when enabled. These checkboxes affect this calculator only.</p>}
          <div className="calculator-field-row">
            <label className="calculator-field">
              <span>{four ? 'Starting stake per number (₦)' : 'Starting stake (₦)'}</span>
              <input type="number" min="0.01" step="0.01" value={baseStake} onChange={event => setBaseStake(event.target.value)} inputMode="decimal" />
            </label>
            <label className="calculator-field">
              <span>Number of steps</span>
              <input type="number" min="1" step="1" value={steps} onChange={event => setSteps(event.target.value)} inputMode="numeric" />
            </label>
          </div>
          {strategy.type === 'custom' && (
            <label className="calculator-field">
              <span>Decimal odds</span>
              <input type="number" min="1.01" max="1000" step="0.01" value={customOdds} onChange={event => setCustomOdds(event.target.value)} inputMode="decimal" />
            </label>
          )}
          <label className="calculator-field">
            <span>Available capital (₦)</span>
            <input type="number" min="0" step="0.01" value={capital} onChange={event => setCapital(event.target.value)} inputMode="decimal" />
          </label>
          <p className="calculator-input-note">{strategy.type === 'bet49' && 'Bet49 plays one number at 7.80 odds. '}{four && 'Four separate single bets at 7.80, the same stake on each, so every draw costs 4 × the stake. The draw wins if any of the four comes out. The first draw pays its normal profit when one number comes out. '}{four && (strategy.mode === 'fixed' ? 'After a loss, stakes are sized so one number recovers every earlier loss plus one base stake; two or more pay extra. ' : 'After a loss, stakes are sized so one number recovers every earlier loss plus that first profit once for each draw played; two or more pay extra. ')}{strategy.id === 'betzeroSingle' && 'BetZero Single bets that one number does not come out, at 1.10 odds. A win pays only 10% of the stake, so each recovery stake is about 11 times the one before. '}The capital amount is only used to compare against the sequence total.</p>
        </form>

        <aside className="calculator-summary" aria-live="polite">
          <div className="calculator-card-heading">
            <h2>{accumulating ? `${profitMarket === 'hilo' ? 'High / Low' : strategy.label} · accumulating profit` : strategy.label}</h2>
          </div>
          <div className="calculator-total-label">Total risk across {result.calculatedSteps} of {safeSteps} requested {safeSteps === 1 ? 'step' : 'steps'}</div>
          <strong className="calculator-total">{naira(result.total)}</strong>
          {result.invalidStake && <p className="calculator-risk-alert" role="status">Enter a base stake of at least ₦0.01 to calculate this sequence.</p>}
          <div className="calculator-summary-stats">
            <div><span>{four ? 'Starting stake per number' : 'Starting stake'}</span><strong>{naira(safeStake)}</strong></div>
            {four && <div><span>First draw costs (4 bets)</span><strong>{naira(safeStake * 4)}</strong></div>}
            <div><span>{four ? 'Largest stake per number' : 'Largest calculated step stake'}</span><strong>{naira(result.largestStake)}</strong></div>
            <div><span>Capital used</span><strong>{riskPercent === null ? 'Add capital' : `${riskPercent.toFixed(1)}%`}</strong></div>
            {four && <>
              <div><span>Chance a draw wins (1 or more out)</span><strong>{percent(1 - LOSS_CHANCE)}</strong></div>
              <div><span>Exactly 1 out · 2 or more out</span><strong>{percent(HIT_CHANCES[1])} · {percent(1 - HIT_CHANCES[0] - HIT_CHANCES[1])}</strong></div>
              <div><span>Chance of losing all {result.calculatedSteps} steps</span><strong>{percent(LOSS_CHANCE ** result.calculatedSteps)}</strong></div>
              <div><span>Average result per ₦100 staked</span><strong>−{naira(Math.abs(AVERAGE_RETURN) * 100)}</strong></div>
            </>}
          </div>
          {result.overflow && <p className="calculator-risk-alert" role="status">The sequence exceeded the calculator’s numeric range at Step {result.overflowAtStep}. Showing the calculable portion.</p>}
          {riskPercent !== null && riskPercent > 80 && (
            <p className="calculator-risk-alert" role="status">This sequence is more than 80% of the capital entered.</p>
          )}
          <p className="calculator-summary-note">A sequence total is the amount required to place every listed step after losses. It is not a promise of recovery or profit.</p>
        </aside>
      </section>

      <section className="calculator-results" aria-labelledby="sequence-heading">
        <div className="calculator-results-heading">
          <div><h2 id="sequence-heading">Your sequence</h2></div>
          <span className="calculator-odds-chip">{result.odds}× payout odds</span>
        </div>
        <div className="calculator-table-scroll">
          <table className="calculator-table">
            <thead><tr><th scope="col">Step</th><th scope="col">{four ? 'Stake per number' : 'Stake'}</th><th scope="col">{four ? 'Total stake (4 bets)' : 'Exposure this step'}</th><th scope="col">Cumulative risk</th>{accumulating && <th scope="col">Target net profit</th>}{four ? <><th scope="col">If 1 comes out</th><th scope="col">If 2 come out</th><th scope="col">If 3 come out</th></> : <th scope="col">Calculated result if won</th>}</tr></thead>
            <tbody>{result.bets.map(item => item.gap
              ? <tr key="omitted-steps"><td colSpan={four ? 7 : accumulating ? 6 : 5} className="calculator-omitted-steps">… {item.gap.toLocaleString()} intermediate steps omitted from the table …</td></tr>
              : <tr key={item.step}>
                <th scope="row">{String(item.step).padStart(2, '0')}</th>
                <td>{naira(item.bet)}</td>
                <td>{naira(item.exposure)}</td>
                <td>{naira(item.cumulativeRisk)}</td>
                {accumulating && <td>{naira(item.target)}</td>}
                {(item.hits || [item.profit]).map((value, i) => <td key={i} className={value >= 0 ? 'calculator-profit' : 'calculator-loss'}>{value < 0 ? '−' : '+'}{naira(Math.abs(value))}</td>)}
              </tr>
            )}</tbody>
          </table>
        </div>
      </section>

      <aside className="calculator-disclaimer">
        <strong>For planning only</strong>
        <p>Martingale staking can require rapidly increasing amounts and can lose the full sequence. Bet49 and Winning Color use the same recovery as the extension and automation; other markets use this calculator’s own formulas. Actual returns can differ because of game rules, limits, rounding, or losses. Past results do not predict future draws.</p>
      </aside>
    </main>
  );
}

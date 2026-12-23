import React, { useEffect, useState } from 'react';
import { rollover, shownSteps, stakeLadder } from '../stake-ladder.js';
import './prediction-insight.css';

const money = v => `₦${Number(v).toLocaleString('en-NG', { maximumFractionDigits: v < 100 ? 2 : 0 })}`;
const short = v => v >= 1e6 ? `${(v / 1e6).toFixed(v < 1e7 ? 1 : 0)}m` : v >= 1e4 ? `${Math.round(v / 1e3)}k` : v >= 1e3 ? `${(v / 1e3).toFixed(1).replace(/\.0$/, '')}k` : String(v >= 100 ? Math.round(v) : Math.round(v * 100) / 100);
const oneIn = chance => chance >= .5 ? `${Math.round(chance * 100)}% of the time` : `about 1 time in ${Math.round(1 / chance).toLocaleString('en-NG')}`;

// Columns you can tap. The chosen one is explained underneath.
function Columns({ items, chosen, onChoose, label, axis }) {
  const max = Math.max(...items.map(i => i.value));
  return <><div className="pi-columns" role="group" aria-label={label}>{items.map(i => <button type="button" key={i.key} aria-pressed={i.key === chosen} aria-label={i.name}
    className={i.now ? 'is-now' : ''} style={{ '--share': Math.max(.015, i.value / max) }} onClick={() => onChoose(i.key)}><span>{short(i.value)}</span><i /><b>{i.tick}</b></button>)}</div>
    <p className="pi-axis">{axis}</p></>;
}

export function TryStake({ value, onChange, label = 'Try a base stake (₦)' }) {
  return <label className="pi-try"><span>{label}</span><input type="number" min="0.01" max="1000000000" step="0.01" inputMode="decimal" value={value} onChange={e => onChange(e.target.value)} /></label>;
}

// Each step's stake as a column. luck: the market's win rate by luck alone. worst: longest losing run lately.
export default function StakeLadder({ market, base, step, profitMode, luck, worst }) {
  const [chosen, setChosen] = useState(null), now = Number(step) || null;
  useEffect(() => { setChosen(null); }, [market, now]);
  const all = stakeLadder(market, base, Math.max(8, (now || 1) + 2), profitMode), shown = shownSteps(all, now || 1);
  if (!shown.length) return <p className="pg-empty">Enter a base stake to see its steps.</p>;
  const pick = shown.find(s => s.step === chosen) || shown.find(s => s.step === now) || shown[Math.min(3, shown.length - 1)], lost = pick.step - 1;
  return <section className="pi-ladder pg" aria-label="Stake at every step">
    <div className="pi-title"><h3>What each step costs</h3><p>After a loss you move one step right. A win takes you back to step 1. Tap a column.</p></div>
    <Columns label="Stake at each step" axis="Step" chosen={pick.step} onChoose={setChosen} items={shown.map(s => ({ key: s.step, value: s.stake, tick: s.step, now: s.step === now, name: `Step ${s.step}: stake ${money(s.stake)}` }))} />
    <dl className="pi-facts" aria-live="polite">
      <div><dt>Step {pick.step} stake{pick.bets > 1 ? `, on each of ${pick.bets}` : ''}</dt><dd>{money(pick.stake)}</dd></div>
      <div><dt>Spent by then</dt><dd>{money(pick.spent)}</dd></div>
      <div><dt>{pick.profit >= 0 ? 'Left over if it wins' : 'Still down if it wins'}</dt><dd className={pick.profit >= 0 ? 'cp-win' : 'cp-loss'}>{money(Math.abs(pick.profit))}</dd></div>
      <div><dt>If it loses</dt><dd className="cp-loss">{money(pick.spent)} lost</dd></div>
    </dl>
    {(lost > 0 && luck > 0 || worst > 0) && <p className="pi-note">{lost > 0 && luck > 0 && <>By luck alone, a round reaches step {pick.step} {oneIn((1 - luck) ** lost)}. </>}
      {worst > 0 && <>The longest losing run in this tracking period was {worst}, so it needed step {worst + 1}.</>}</p>}
  </section>;
}

export function RolloverLadder({ luck }) {
  const [base, setBase] = useState('1000'), [chosen, setChosen] = useState(5);
  const items = rollover(base, 10), pick = items[chosen];
  return <section className="pi-ladder pg" aria-label="Rollover growth">
    <div className="pi-title"><h3>How a rollover grows</h3><p>Every win at 1.10 is staked again. One loss ends it and the whole amount is lost. Tap a column.</p></div>
    <TryStake value={base} onChange={setBase} label="Try a first stake (₦)" />
    {pick && <><Columns label="Amount after each win" axis="Wins in a row" chosen={chosen} onChoose={setChosen} items={items.map(i => ({ key: i.wins, value: i.amount, tick: i.wins, name: `${i.wins} wins: ${money(i.amount)}` }))} />
      <dl className="pi-facts" aria-live="polite"><div><dt>After {pick.wins} {pick.wins === 1 ? 'win' : 'wins'}</dt><dd>{money(pick.amount)}</dd></div>
        <div><dt>Profit so far</dt><dd className="cp-win">{money(pick.amount - items[0].amount)}</dd></div>
        {luck > 0 && <div><dt>Chance of getting there by luck</dt><dd>{Math.round(luck ** pick.wins * 100)}%</dd></div>}</dl></>}
  </section>;
}

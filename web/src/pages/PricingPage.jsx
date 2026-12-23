import React, { useState } from 'react';
import PageBand from '../components/PageBand.jsx';
import './public-pages.css';

const gameOptions = [
  ['betzero', 'BetZero'], ['bet49', 'Bet49'], ['rainbow', 'Rainbow Color'],
  ['totalColor', 'Total Color (3-way)'], ['totalColor1', 'Winning Color'], ['hilo', 'High / Low'],
];
const PERIODS = { week: { days: 7, price: 5000, access: 'weekly access' }, month: { days: 30, price: 15000, access: 'Premium' } };
const ELITE = 60000, ELITE_EXTENSION = 120000;
const naira = amount => `₦${amount.toLocaleString('en-NG')}`;

export default function PricingPage() {
  const [period, setPeriod] = useState('month');
  const [selected, setSelected] = useState(['betzero']);
  const { days, price, access } = PERIODS[period], total = selected.length * price;
  const toggle = id => setSelected(current => current.includes(id) ? current.filter(game => game !== id) : [...current, id]);

  return <main className="cp-page plans-page">
    <PageBand title="Plans and pricing" text="Start with one free market, choose Premium markets, or get all predictions with Elite.">
      <span>Premium starts at</span><strong>{naira(PERIODS.week.price)}</strong><span>for one game, 7 days</span></PageBand>
    <div className="cp-wrap cp-body">
      <section className="plan-row" aria-label="Plans">
        <article className="plan-card">
          <h2>Free trial</h2><p className="plan-price">Free</p>
          <p>Try one market and learn how each prediction works.</p>
          <ul><li>Choose one market for each draw</li><li>Prediction appears in the final 10 seconds</li><li>Prediction guide and public history</li></ul>
          <a className="btn btn-secondary" href="free-trial.html">Open free trial</a>
        </article>
        <article className="plan-card is-main">
          <h2>Elite</h2><p className="plan-price">{naira(ELITE)} <small>for 30 days</small></p>
          <p>Every prediction market in one monthly plan.</p>
          <ul><li>All six prediction markets included</li><li>Predictions available as soon as they are generated</li><li>Elite Telegram access entitlement</li><li>Save {naira(PERIODS.month.price * 6 - ELITE)} vs. six separate Premium games</li></ul>
          <a className="btn cp-btn-main" href="signup.html">Create account to request Elite</a>
        </article>
        <article className="plan-card">
          <h2>Elite with extension</h2><p className="plan-price">{naira(ELITE_EXTENSION)} <small>for 30 days</small></p>
          <p>All predictions plus browser extension automation in one monthly plan.</p>
          <ul><li>All six prediction markets included</li><li>Browser extension and connected automation dashboard</li><li>Game, stake, progression and session controls</li><li>Owner approval and extension key included</li><li>An optional daily loss limit you can tick in the extension to pause automation for the day</li></ul>
          <a className="btn btn-primary" href="signup.html">Create account to request All Access</a>
        </article>
      </section>

      <section aria-labelledby="premium-title">
        <div className="cp-head"><div><h2 id="premium-title">Premium: pay only for the games you want</h2><p className="cp-lead">Tick your games and choose how long. The total updates as you go.</p></div>
          <div className="cp-switch" role="group" aria-label="How long">{Object.entries(PERIODS).map(([id, item]) => <button type="button" key={id} aria-pressed={period === id} onClick={() => setPeriod(id)}>{item.days} days</button>)}</div></div>
        <div className="premium-builder">
          <fieldset><legend className="sr-only">Select Premium games</legend>
            {gameOptions.map(([id, label]) => <label key={id} className={selected.includes(id) ? 'is-picked' : ''}><input type="checkbox" checked={selected.includes(id)} onChange={() => toggle(id)} /><span>{label}</span><small>{naira(price)}</small></label>)}
          </fieldset>
          <div className="plan-total" aria-live="polite">
            <span>{selected.length} {selected.length === 1 ? 'game' : 'games'} for {days} days</span><strong>{naira(total)}</strong>
            {period === 'month' && total > ELITE && <p>Elite gives you all six games for {naira(ELITE)}.</p>}
            <a className="btn cp-btn-main" href="signup.html">Create account to request {access}</a>
          </div>
        </div>
      </section>

      <section aria-labelledby="approval-title"><div className="cp-head"><div><h2 id="approval-title">How you get a plan</h2><p className="cp-lead">Plans are approved by hand. Payment processing and automatic Telegram invites are not connected yet.</p></div></div>
        <ol className="cp-steps"><li><h3>Create an account</h3><p>It is free. Confirm your email address, then log in.</p></li><li><h3>Contact the owner</h3><p>Say which plan you want and arrange payment.</p></li><li><h3>Get approved</h3><p>Your markets open once the owner approves the plan.</p></li></ol>
        <p className="cp-note">Monthly plans last 30 days. Weekly Premium is {naira(PERIODS.week.price)} per selected game for 7 days. Elite with extension is monthly only. Renew the same plan early and you keep the days you have left. Prices are in Nigerian naira. Refunds are explained in the <a href="terms.html">terms of service</a>.</p></section>

      <aside className="cp-warning" aria-label="Before you choose a plan"><strong>No guaranteed wins</strong><p>Balls49 results are drawn by the game, and no prediction can promise a win. A plan gives you our predictions, not profits. You can see how each game's real win rate compares with random picks on the <a href="time-analysis.html">Time Analysis</a> page. Only bet money you can afford to lose.</p></aside>
    </div>
  </main>;
}

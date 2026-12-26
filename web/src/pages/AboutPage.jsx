import React from 'react';
import PageBand from '../components/PageBand.jsx';
import { Ball } from '../components/HomeHero.jsx';
import './public-pages.css';

export default function AboutPage() {
  return <main className="cp-page about-page">
    <PageBand title="About Emmy-Bet" text="Emmy-Bet publishes predictions for the 49ja draws, real football and virtual football, and keeps the result of each one." />
    <div className="cp-wrap cp-body">
      <section aria-labelledby="about-do">
        <div className="cp-head"><div><h2 id="about-do">What we do</h2><p className="cp-lead">Every 49ja pick goes through the same three steps. Football predictions cover six competitions.</p></div></div>
        <ol className="about-steps">
          <li><div className="about-picture" aria-hidden="true"><span className="about-pick">?</span></div><h3>We publish a pick</h3><p>Before each 49ja draw we work out a pick for every market from past draws.</p></li>
          <li><div className="about-picture" aria-hidden="true">{[4, 12, 23, 31, 44, 49].map(n => <Ball key={n} number={n} />)}</div><h3>The draw comes out</h3><p>Six numbers are drawn. We record them as they are.</p></li>
          <li><div className="about-picture" aria-hidden="true"><span className="about-mark is-win">Won</span><span className="about-mark is-loss">Lost</span><span className="about-mark">Skipped</span></div><h3>The pick is marked</h3><p>Each pick is marked won, lost or skipped, and it stays on record.</p></li>
        </ol>
      </section>
      <div className="about-pair">
        <section className="cp-panel"><h2>What you can check</h2><p>Recorded picks sit beside the actual numbers on the <a href="history.html">results page</a>, losing runs included. <a href="record.html">Our record</a> compares them with what random picks would have won.</p></section>
        <section className="cp-panel about-limits"><h2>What we do not promise</h2><p>No prediction can guarantee a win. You decide whether to play, how much to stake and when to stop.</p></section>
        <section className="cp-panel"><h2>For educational purposes only</h2><p>Emmy-Bet is here to help you learn how these games behave: the statistics, the patterns and how often picks lose. Football predictions, results, time and gap analysis, our record, the guide and the calculator are free to use. 49ja predictions need a plan, apart from the free trial.</p></section>
        <section className="cp-panel"><h2>We are independent</h2><p>Emmy-Bet is not a bookmaker, and it is not affiliated with any bookmaker or game company. We do not take bets or hold betting money.</p></section>
      </div>
      <section className="cp-call"><div><h2>See how it works for yourself</h2><p>Try 5 free picks every 3 hours, or read what each pick means first.</p></div>
        <div className="cp-call-actions"><a className="btn cp-btn-main" href="free-trial.html">Try the free picks</a><a className="btn cp-btn-line" href="guide.html">Read the prediction guide</a></div></section>
    </div>
  </main>;
}

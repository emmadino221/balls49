import React from 'react';
import PageBand from '../components/PageBand.jsx';
import { Ball } from '../components/HomeHero.jsx';
import './public-pages.css';

// One made-up draw, read six ways: 3 red, 2 blue, 1 green, total 133.
const DRAW = [4, 12, 19, 23, 31, 44];
const Color = ({ name }) => <span className={`guide-color is-${name.toLowerCase()}`}><i aria-hidden="true" />{name}</span>;

const markets = [
  { name: 'BetZero', pick: 'A set of four selected numbers.', result: 'A win means none of those numbers appeared in the actual draw.',
    example: [7, 15, 28, 40].map(n => <Ball key={n} number={n} />), won: true, why: 'None of the four came out.' },
  { name: 'Bet49', pick: 'One selected number.', result: 'A win means the selected number appeared in the actual draw.',
    example: <Ball number={23} />, won: true, why: '23 came out.' },
  { name: 'Rainbow Color', pick: 'One predicted ball color.', result: 'A win means at least two drawn balls match the predicted color.',
    example: <Color name="Red" />, won: true, why: 'Three red balls came out.' },
  { name: 'Total Color (3-way)', pick: 'Use the two highest-ranked colors from the shared color ranking, plus No Winning Color. The remaining color is omitted. If the ranking is unavailable, this market has no pick.',
    result: 'A win means the actual outcome is one of the three selections. A tie for the most frequent color is DRAW / No Winning Color. When that outcome is eliminated, another DRAW is a loss.',
    example: <><Color name="Red" /><Color name="Green" /><Color name="None" /></>, won: true, why: 'Red came out most.' },
  { name: 'Winning Color', pick: 'The highest-ranked color from the shared color ranking.', result: 'A win means that color is the actual winning color.',
    example: <Color name="Blue" />, won: false, why: 'Red came out most, not blue.' },
  { name: 'High / Low', pick: 'A prediction of HIGH or LOW based on the draw total.', result: 'The prediction wins when it matches the recorded range. The bot may show no pick when conditions are not met.',
    example: <span className="guide-side">HIGH</span>, won: false, why: 'The total is 133, which is LOW.' },
];

export default function GuidePage() {
  return <main className="cp-page read-guide">
    <PageBand title="How to read predictions" text="Understand each market, what a result means, and how the history page calculates its summaries." />
    <div className="cp-wrap cp-body">
      <section aria-labelledby="markets-heading">
        <div className="guide-draw"><div><h2 id="markets-heading">What each pick means</h2><p className="cp-lead">Here is one example draw. Below, each market shows a pick for it and whether that pick would have won.</p></div>
          <div className="guide-draw-balls"><div>{DRAW.map(n => <Ball key={n} number={n} />)}</div><span>3 red, 2 blue, 1 green. Total 133.</span></div></div>
        <div className="guide-markets">{markets.map(market => <article key={market.name}>
          <h3>{market.name}</h3>
          <div className="guide-rule"><p><strong>Pick:</strong> {market.pick}</p><p><strong>Win rule:</strong> {market.result}</p></div>
          <div className="guide-example"><div className="guide-example-pick">{market.example}</div>
            <p><strong className={market.won ? 'cp-win' : 'cp-loss'}>{market.won ? 'Won' : 'Lost'}</strong> {market.why}</p></div>
        </article>)}</div>
      </section>

      <div className="guide-pair">
        <section className="cp-panel" aria-labelledby="key-title"><h2 id="key-title">Ball color key</h2>
          <p>49 is yellow. For any other number, divide it by 3 and look at what is left over.</p>
          <ul className="guide-key"><li><Ball number={4} /><span><strong>Red</strong> 1 left over</span></li><li><Ball number={23} /><span><strong>Blue</strong> 2 left over</span></li><li><Ball number={12} /><span><strong>Green</strong> nothing left over</span></li><li><Ball number={49} /><span><strong>Yellow</strong> only 49</span></li></ul></section>
        <section className="cp-panel" aria-labelledby="range-title"><h2 id="range-title">High, mid and low</h2>
          <p>Add the six numbers together. The total decides the range.</p>
          <ul className="guide-range"><li><strong>LOW</strong><span>up to 148</span></li><li><strong>MID</strong><span>149–151</span></li><li><strong>HIGH</strong><span>152 or more</span></li></ul></section>
      </div>

      <section aria-labelledby="labels-title"><div className="cp-head"><div><h2 id="labels-title">ENTER, HOLD, and skipped picks</h2></div></div>
        <dl className="guide-labels"><div><dt>ENTER and HOLD</dt><dd>These describe the bot’s model recommendation at that time. The displayed model score is a score from the system; it is not a guarantee that a pick will win.</dd></div>
          <div><dt>Skipped</dt><dd>There was no active pick for that market. Skips are shown for context and are not counted as wins or losses.</dd></div></dl></section>

      <section className="cp-panel guide-numbers" aria-labelledby="numbers-title"><div><h2 id="numbers-title">How the numbers are calculated</h2>
          <p className="guide-formula"><span>Win rate</span> = wins ÷ (wins + losses)</p></div>
        <div><p>Skipped picks are excluded. A market with no settled picks has no win rate yet.</p>
          <p>Maximum losing streak is the greatest number of consecutive losses recorded since the tracking period was last reset.</p>
          <p>Use the draw-range selector to choose recent results or all time. All-time history loads in batches; its summaries reflect the draws currently loaded.</p>
          <a className="btn btn-secondary" href="history.html">Explore prediction history</a></div></section>

      <aside className="cp-warning" aria-label="Important information"><strong>Keep results in perspective</strong><p>Past results do not predict future draws. Predictions can be wrong; use the information for review, set limits, and never stake money you cannot afford to lose.</p></aside>
    </div>
  </main>;
}

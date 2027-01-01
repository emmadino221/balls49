import React, { useState } from 'react';
import MarketDashboard from '../components/MarketDashboard.jsx';
import LossReview from '../components/LossReview.jsx';
import LiveDraws from '../components/LiveDraws.jsx';
import FloatingTimer from '../components/FloatingTimer.jsx';
import LiveLogicLock from '../components/LiveLogicLock.jsx';
import LogicBoard from '../components/LogicBoard.jsx';
import DailyLosingStreaks from '../components/DailyLosingStreaks.jsx';
import RuleStreaks from '../components/RuleStreaks.jsx';
import StayBoard from '../components/StayBoard.jsx';
import PageBand from '../components/PageBand.jsx';
import SignInPanel from '../components/SignInPanel.jsx';
import './member-pages.css';

// Fixed rules on our own statistics went live on 15 December 2026, 14:35 Nigeria time. Once rule
// switching (adaptive-rules.js) is live, the page counts from the first draw that used it, which the
// loss review reports; until then it counts from the fixed rules.
export const OWN_STATISTICS_SINCE = Date.UTC(2026, 11, 15, 13, 35);

// The rules each market can use (adaptive-rules.js). A market switches rule when its losing run
// beats its longest in the last 100 draws; the first rule listed is where each market starts.
const RULES = [
  ['BetZero', 'The numbers that came out least, the numbers that came out most, or the last draw\'s numbers (in the last 100 draws today); or Fast and Slow: the numbers with the shortest or longest average stay on 1 over the last 2,000 draws.'],
  ['BetZero Single', 'The number that came out least, the number that came out most, or one of the last draw\'s numbers (in the last 100 draws today).'],
  ['Bet49', 'The number that came out most, the number that came out least, or one of the last draw\'s numbers.'],
  ['Rainbow, Winning Color', 'The colour with the fewest wins, the colour with the most wins, or the colour that won the last draw.'],
  ['Total Color 3-way', 'The two colours with the fewest wins or the two with the most, plus No Winning Color.'],
  ['High / Low', 'The side that came up more often, the side that came up less often, or the side of the last draw.'],
  ['When the rule changes', 'Never, while you keep it on one logic above. Otherwise, when a market loses more times in a row than its longest losing run in the last 100 draws, the other rules are replayed on those 100 draws, and the one that lost least takes over.'],
];

export default function StatisticsAnalysisPage({ session }) {
  const [rulesSince, setRulesSince] = useState(null);
  const [latestDraw, setLatestDraw] = useState(0);
  const since = rulesSince?.time ?? OWN_STATISTICS_SINCE;
  const fromDraw = rulesSince?.drawId ?? null;
  const setStart = next => setRulesSince(prev => prev?.time === next?.time && prev?.drawId === next?.drawId ? prev : next);
  if (session?.checking) return <main className="cp-page"><PageBand title="Statistics analysis" text="Every prediction comes from statistics we calculate ourselves from past draws." /><div className="cp-wrap cp-body"><p className="cp-message" role="status">Checking owner session…</p></div></main>;
  if (!session?.admin) return <main className="cp-page"><PageBand title="Statistics analysis" text="Every prediction comes from statistics we calculate ourselves from past draws." />
    <div className="cp-wrap cp-body"><SignInPanel owner title="Owner sign-in required" text="Sign in as the owner to see the statistics analysis." points={['Live draws as they arrive', 'Every logic\'s own wins and losses', 'Why picks were lost']} /></div></main>;
  return <main className="cp-page stats-page">
    <PageBand title="Statistics analysis" text="Every prediction comes from statistics we calculate ourselves from past draws.">
      {latestDraw ? <><span>Latest draw</span><strong>#{latestDraw}</strong></> : null}</PageBand>
    <FloatingTimer />
    <div className="cp-wrap cp-body">
    <p className="cp-lead">Nothing is requested from the game's
        statistics any more. This page counts only {rulesSince
          ? <>predictions made since rule switching started (from draw {rulesSince.drawId}, {new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(rulesSince.time)} hour, Nigeria time)</>
          : <>predictions made with the new rules (from 15 December, 14:35 Nigeria time)</>}, so you can watch their results build up.</p>
    <LiveDraws onNewDraw={setLatestDraw} />
    <LiveLogicLock refresh={latestDraw} />
    <LogicBoard refresh={latestDraw} />
    <DailyLosingStreaks refresh={latestDraw} />
    <RuleStreaks refresh={latestDraw} />
    <StayBoard refresh={latestDraw} />
    <MarketDashboard since={since} fromDraw={fromDraw} refresh={latestDraw} />
    <LossReview since={since} fromDraw={fromDraw} refresh={latestDraw} onRulesSince={setStart} />
    <section className="cp-panel" aria-labelledby="rules-title">
      <h2 id="rules-title">The rules behind the numbers</h2>
      <dl className="stats-rules">
        {RULES.map(([name, rule]) => <div key={name}>
          <dt>{name}</dt><dd>{rule}</dd></div>)}
      </dl>
      <p className="cp-note">Statistics restart each Nigeria midnight, as the game's own do. When a draw is missing or the rule meets a tie, a market skips instead of guessing. Draws are random: no rule here beat luck on our past draws, and switching rules after a long losing run reacts to what just happened rather than predicting what comes next.</p>
    </section>
  </div>
  </main>;
}

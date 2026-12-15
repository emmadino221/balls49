import React from 'react';
import MarketDashboard from '../components/MarketDashboard.jsx';
import LossReview from '../components/LossReview.jsx';

// Every prediction from this time on uses the new rules (own-picks.js) on our own statistics
// (deployed 15 December 2026, 14:35 Nigeria time). Our own statistics began at 11:32 that day.
export const OWN_STATISTICS_SINCE = Date.UTC(2026, 11, 15, 13, 35);

// The rules in own-picks.js. One idea: numbers that come out often are expected to come out,
// numbers that rarely come out to stay away, and the colour that has won least to win.
const RULES = [
  ['BetZero', 'The 4 numbers that came out least in the last 100 draws today.'],
  ['BetZero Single', 'The number that came out least in the last 100 draws today.'],
  ['Bet49', 'The number that came out most in the last 100 draws today.'],
  ['Rainbow, Winning Color', 'The colour with the fewest wins in our colour totals (last 100 draws today).'],
  ['Total Color 3-way', 'The two colours with the fewest wins, plus No Winning Color.'],
  ['High / Low', 'The side, HIGH or LOW, that came up more often in the last 100 draws today.'],
];

export default function StatisticsAnalysisPage({ session }) {
  if (session?.checking) return <main className="page-wrap"><section className="content-card" role="status">Checking owner session…</section></main>;
  if (!session?.admin) return <main className="page-wrap"><section className="content-card">
    <span className="overline">OWNER ONLY</span><h1>Owner sign-in required</h1>
    <p>Sign in as the owner to see the statistics analysis.</p></section></main>;
  return <main className="page-wrap" style={{ display: 'grid', gap: 24, paddingBlock: '30px 56px' }}>
    <section>
      <span className="overline">OWNER ONLY · OUR OWN STATISTICS</span>
      <h1 style={{ margin: '10px 0 8px', fontSize: 'clamp(30px, 4vw, 46px)', letterSpacing: '-.05em' }}>Statistics Analysis</h1>
      <p style={{ maxWidth: 760, margin: 0, color: 'var(--muted)', lineHeight: 1.65 }}>
        Every prediction now comes from statistics we calculate ourselves from Bet9ja's draws. Nothing is requested from Bet9ja's
        statistics any more. This page counts only predictions made with the new rules (from 15 December, 14:35 Nigeria time), so you can watch their results build up.</p>
    </section>
    <MarketDashboard since={OWN_STATISTICS_SINCE} />
    <LossReview since={OWN_STATISTICS_SINCE} />
    <section className="content-card" aria-labelledby="rules-title">
      <span className="overline">HOW EACH PICK IS MADE</span><h2 id="rules-title">The rules behind the numbers</h2>
      <dl style={{ display: 'grid', gap: 10, margin: '14px 0 0' }}>
        {RULES.map(([name, rule]) => <div key={name} style={{ display: 'grid', gridTemplateColumns: 'minmax(140px, 260px) 1fr', gap: 12 }}>
          <dt style={{ fontWeight: 600 }}>{name}</dt><dd style={{ margin: 0, color: 'var(--muted)' }}>{rule}</dd></div>)}
      </dl>
      <p style={{ marginTop: 14, color: 'var(--muted)', fontSize: 13 }}>Statistics restart each Nigeria midnight, as Bet9ja's do. When a draw is missing or the rule meets a tie, a market skips instead of guessing. Draws are random: no rule here beat luck on our past draws.</p>
    </section>
  </main>;
}

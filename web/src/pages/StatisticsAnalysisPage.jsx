import React from 'react';
import MarketDashboard from '../components/MarketDashboard.jsx';

// Every prediction from this time on uses our own statistics from Bet9ja's draws
// (BetZero Lab cleared and switched over, 15 December 2026, 11:32 Nigeria time).
export const OWN_STATISTICS_SINCE = Date.UTC(2026, 11, 15, 10, 32);

const RULES = [
  ['BetZero', 'The four lowest numbers whose streak is exactly 1, from our own number streaks.'],
  ['Bet49', 'The number missing longest in the last 100 draws, kept until it appears.'],
  ['BetZero Single', 'The smallest number of the last draw plus 10.'],
  ['Rainbow, Winning Color, Total Color 3-way', 'From our own colour totals: the winning colour of the last 100 draws today.'],
  ['High / Low', 'Follows the MIN/MAX rule over today\'s draws; our own High/Low streak is recorded with it.'],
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
        statistics any more. This page counts only predictions made since the switch, so you can watch the new results build up.</p>
    </section>
    <MarketDashboard since={OWN_STATISTICS_SINCE} />
    <section className="content-card" aria-labelledby="rules-title">
      <span className="overline">HOW EACH PICK IS MADE</span><h2 id="rules-title">The rules behind the numbers</h2>
      <dl style={{ display: 'grid', gap: 10, margin: '14px 0 0' }}>
        {RULES.map(([name, rule]) => <div key={name} style={{ display: 'grid', gridTemplateColumns: 'minmax(140px, 260px) 1fr', gap: 12 }}>
          <dt style={{ fontWeight: 600 }}>{name}</dt><dd style={{ margin: 0, color: 'var(--muted)' }}>{rule}</dd></div>)}
      </dl>
      <p style={{ marginTop: 14, color: 'var(--muted)', fontSize: 13 }}>Statistics restart each Nigeria midnight, as Bet9ja's do. When a draw is missing, a market skips instead of guessing.</p>
    </section>
  </main>;
}

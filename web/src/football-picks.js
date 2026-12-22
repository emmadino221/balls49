// The published football picks: the safer versions saved with each prediction (football-model.js),
// plus both teams to score. A market the prediction was saved without is left out.
export function publishedPicks(prediction, home, away) {
  const safe = prediction?.safe, both = prediction?.markets?.btts, rows = [];
  if (safe?.result) rows.push({ key: 'result', market: 'Win or draw', label: safe.result.pick === '1X' ? `${home} or draw` : `${away} or draw`, ...pickFields(safe.result) });
  if (safe?.goals) rows.push({ key: 'goals', market: 'Goals', label: safe.goals.pick === 'OVER15' ? 'Over 1.5 goals' : 'Under 3.5 goals', ...pickFields(safe.goals) });
  if (both) rows.push({ key: 'btts', market: 'Both teams score', label: both.pick === 'YES' ? 'Both teams to score' : 'Not both teams to score', probability: both.probabilities?.[both.pick], outcome: both.outcome });
  return rows;
}
const pickFields = ({ pick, probability, outcome }) => ({ pick, probability, outcome });

// The surest win-or-draw or goals pick of a match that has not started, or null.
export function bestPick(prediction, home, away) {
  if (prediction?.outcome !== 'PENDING') return null;
  return publishedPicks(prediction, home, away).filter(row => row.key !== 'btts' && Number.isFinite(row.probability))
    .sort((a, b) => b.probability - a.probability)[0] || null;
}

import '../../balls49-extension/bet49-staking.js';

// What a win pays and how many selections each draw needs.
export const ECONOMICS = { betzero: [1.65, 1], rainbow: [1.5, 1], hilo: [2, 1], totalColor: [3.8, 3], totalColor1: [3.8, 1], bet49: [7.8, 1] };

// The stake of each attempt when every one before it lost.
export function planRows(game, base, steps, bet49ProfitMode = 'fixed') {
  const rows = [], first = Number(base);
  if (!ECONOMICS[game]) return rows;
  const [odds, count] = ECONOMICS[game], target = first * (odds - count);
  let lost = 0;
  for (let i = 0; i < steps; i++) {
    const stake = game === 'bet49' ? globalThis.Bet49Staking.nextStake(first, lost, i, bet49ProfitMode) : i === 0 ? first : Math.ceil((lost + target) / (odds - count));
    const total = stake * count;
    lost += total;
    rows.push({ step: i + 1, stake, total, reserve: lost });
  }
  return rows;
}

// Example draws for the pictures, following the plan's own rules: watch, bet, pause, come back.
// kind: win / loss (only watched), lost (a bet that lost), bet (the next bet), pause.
export function planScenes({ waitLosses, pauseLosses }, stakes) {
  const waits = Array.from({ length: waitLosses }, () => ({ kind: 'loss' }));
  return {
    enter: [{ kind: 'win' }, ...waits, { kind: 'bet', amount: stakes[0] }],
    pause: [...stakes.slice(0, pauseLosses).map(amount => ({ kind: 'lost', amount })), { kind: 'pause' }],
    resume: [{ kind: 'loss' }, { kind: 'win' }, ...waits, { kind: 'bet', amount: stakes[pauseLosses] }],
  };
}

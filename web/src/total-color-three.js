// Total Color 3-way: three bets every draw (two colours and No Winning Color), the same stake on each, at 3.80.
// One of them winning pays 3.80 for the 3 staked, so a draw won returns 0.80 of one stake as profit.
export const BETS = 3;
const NET = 0.8;

export const targetProfit = (base, bets) => Math.ceil(base) * NET * (bets + 1);
// Stake per bet that recovers every earlier loss plus the first draw's profit once for each draw played, in whole
// naira. losses: everything staked so far; bets: draws already lost. 0 when it cannot be calculated.
export function nextStake(base, losses, bets) {
  if (!(base > 0) || !Number.isFinite(base) || !(losses >= 0) || !Number.isSafeInteger(bets) || bets < 0) return 0;
  const stake = Math.ceil((losses + targetProfit(base, bets)) / NET - 1e-9);
  return Number.isSafeInteger(stake * BETS) && stake > 0 ? stake : 0;
}
export const netResult = (stake, losses) => Math.round((stake * NET - losses) * 100) / 100;

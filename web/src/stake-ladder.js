import '../../balls49-extension/bet49-staking.js';
import '../../balls49-extension/tc1-staking.js';

// The stake of every step for one market's personal plan, and what it means for your money.
// bets: how many bets a draw places at that stake. A step's `spent` includes the step itself.
const RULES = {
  betzero: { odds: 1.65 }, bet49: { odds: 7.8 }, rainbow: { odds: 1.5 }, hilo: { odds: 2 },
  totalColor: { odds: 3.8, bets: 3 }, totalColor1: { odds: 3.8 },
};
const roundMoney = value => Math.round((value + Number.EPSILON) * 100) / 100;

export function stakeLadder(market, baseAmount, steps, bet49ProfitMode = 'fixed') {
  const rule = RULES[market], base = Number(baseAmount), ladder = [];
  if (!rule || !Number.isFinite(base) || base < 0.01) return ladder;
  const bets = rule.bets || 1;
  let spent = 0, stake = base;
  for (let step = 1; step <= steps; step++) {
    if (market === 'bet49') stake = globalThis.Bet49Staking.nextStake(base, spent, step - 1, bet49ProfitMode);
    else if (market === 'totalColor1') stake = globalThis.TC1Staking.nextStake(base, spent, step - 1, 'fixed');
    else if (step === 1) stake = roundMoney(base);
    else if (market === 'hilo') stake = roundMoney(stake * 2);
    else if (market === 'totalColor') stake = roundMoney(spent / 0.8);
    else stake = roundMoney((spent + base * (rule.odds - 1)) / (rule.odds - 1));
    if (!Number.isFinite(stake) || stake <= 0) break;
    spent = roundMoney(spent + stake * bets);
    ladder.push({ step, stake, spent, profit: roundMoney(stake * rule.odds - spent), bets });
  }
  return ladder;
}

// BetZero Single is played as a rollover: everything won is staked again at 1.10.
export function rollover(baseAmount, wins) {
  const base = Number(baseAmount);
  if (!Number.isFinite(base) || base < 0.01) return [];
  return Array.from({ length: wins + 1 }, (_, i) => ({ wins: i, amount: roundMoney(base * 1.1 ** i) }));
}

// Which steps to draw: eight of them, always with the current step in view.
export function shownSteps(ladder, current, most = 8) {
  const from = Math.max(0, Math.min(current - most + 2, ladder.length - most));
  return ladder.slice(from, from + most);
}

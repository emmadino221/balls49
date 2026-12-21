import '../../balls49-extension/bet49-staking.js';
// Bet49 on four numbers: four separate single bets at 7.80, the same stake on each, every draw.
// A draw wins when at least one of the four comes out; every number that comes out pays 7.80 x its stake.
export const NUMBERS = 4;
export const ODDS = 7.8;

const choose = (n, k) => { let r = 1; for (let i = 0; i < k; i++) r = r * (n - i) / (i + 1); return r; };
// Chance that exactly 0, 1, 2, 3 or 4 of the numbers are among the 6 balls drawn from 49.
export const HIT_CHANCES = [0, 1, 2, 3, 4].map(k => choose(NUMBERS, k) * choose(49 - NUMBERS, 6 - k) / choose(49, 6));
export const LOSS_CHANCE = HIT_CHANCES[0];
// Average result per naira staked.
export const AVERAGE_RETURN = 6 / 49 * ODDS - 1;

// Stake per number after `losses` lost draws costing `lost` in all. Sized so ONE number out recovers it all:
// 'fixed' adds one base stake, 'accumulating' adds the first step's profit once more for every lost draw.
// The same helper the bot uses for the four-number test (whole naira).
export const nextStake = (base, lost, losses, mode) => globalThis.Bet49Staking.nextStake(base, lost, losses, mode, NUMBERS);

// Net result of the whole run when `hits` numbers come out at this stake, after `lost` naira of earlier losses.
export const netResult = (stake, hits, lost = 0) => Math.round((stake * (hits * ODDS - NUMBERS) - lost) * 100) / 100;

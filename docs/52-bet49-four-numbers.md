# Bet49 four numbers (test)

Four single Bet49 bets each draw at 7.80, one on each of BetZero Fast's 4 numbers, the same stake on
each. A draw wins when at least one comes out; every number that comes out pays 7.80 x its stake.
It is a test: the live Bet49 prediction, the website's picks and other members are unchanged.

## The sums

With stake S per number a draw costs 4S. Net: none out -4S, one +3.8S, two +11.6S, three +19.4S.
Chances (6 of 49): none 58.25%, one 34.95%, two or more 6.80%, so a draw wins 41.75% of the time.
The average result is -4.49% of the money staked, whichever numbers are picked.

Next stake per number = ceil((losses so far + target) / 3.8), where losses count all 4 stakes and the
target after a loss is one base stake (the default, `fixed`), or 3.8 x the base stake times losses + 1
(accumulating profit). The first draw pays its normal profit. From 50 per number, `fixed`: 50 (win 190),
66, 136, 279, 573 (each win about 50 up; 4,416 at risk over 5 steps; all 5 lose 6.7% of the time). `Bet49Staking.nextStake(..., numbers = 4)`.

## Where it is

- Martingale page: "Bet49 four numbers", recover losses + base stake, or accumulating profit (`web/src/bet49-four.js`).
- Owner page: a "Bet49 four numbers" card and W/L column. It wins exactly when BetZero Fast loses, so
  it is read from the same saved tracker, including the draws saved before this was added.
- Extension 3.0: "Test Bet49 four numbers" under Logics to Play (`bet49Test`). That session's Bet49
  plays Fast's 4 numbers (`sessionPred` in `bot.js`) with its own stake per number, profit mode, steps
  and limits; the Bet49 ticks don't apply. Not with Follow best against luck or a suggested plan. The
  bets are placed one after another; if betting closes first, only those placed are settled.
- With a test on, the overlay's rule tag says "Testing ..." and its reason describes the test.

## Past draws

On 1,495 saved draws it won 42.1%, with a longest losing run of 14. A flat 100 per number lost 2.6% of the
money staked. That is chance: Balls49 draws are random.

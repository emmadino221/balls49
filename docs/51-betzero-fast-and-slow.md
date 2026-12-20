# BetZero: Fast and Slow (stay on 1)

Two more BetZero rules, beside Cold, Hot and Repeat, as the owner asked (20 December 2026).

- A number is **on 1** when it comes out in a draw it was not in the draw before.
- Its **stay** is the number of draws from there to the draw where it comes out a second draw in
  a row. Coming out again on its own in between does not end the stay.
- Each number's **average stay** is taken over the last 2,000 draws; a number needs 3 finished stays.
- **Fast** picks the 4 numbers with the shortest average stay; **Slow** the 4 with the longest.
  Ties: more finished stays, then the lower number.
- Slow leaves out a number whose stay has just ended (it came out two draws in a row) until it
  comes out on its own again; the next slowest takes its place (owner's request, 20 December 2026).
  On 1,495 saved draws this changed Slow's pick on 26% of draws; it lost 41.1% against 40.9% before.

Code: `stay-statistics.js`, rules `FAST_STAY` and `SLOW_STAY` in `adaptive-rules.js`.

## Where the draws come from

The collector and the prediction history both restart at Nigeria midnight, so the worker keeps
`draw_archive.json`: the last 2,000 draws, filled at start from today's prediction history and then
from the collector before every prediction. A missing draw breaks "in a row", so open stays are
dropped at a gap. Until the archive holds 500 draws (about 7 hours after the first deploy), or when
the last draw is missing, Fast and Slow pick nothing.

## How they are used

- Live, like the other rules: BetZero can switch to them after a losing run longer than its longest
  in the last 100 draws. The replay works Fast and Slow out from the archive for each replayed draw.
  When no rule has 30 replayed results, the next rule that could pick is used, so the market never
  switches to a rule that cannot pick yet.
- Tags: **Fast** (pink) and **Slow** (brown) on the predictions page and the extension overlay.
- Logics to Play (extension 2.8) has a tick box for each. A member who saved BetZero logics with an
  older extension has Fast and Slow unticked: the bot waits on those draws until they tick them.
- Owner page (Statistics Analysis): "Stay on 1" lists the 5 fastest and 5 slowest numbers, from
  `/admin/stay-statistics`. Owner only, because the first 4 are the BetZero pick when the rule is in use.
- Followed every draw: the worker saves Fast and Slow's picks for every draw in `stay_tracker.json`
  (the last 2,000 draws, kept through midnight), whether or not BetZero uses them, and settles them
  when the draw is in the archive. A draw with no pick (statistics not ready) is not counted.
- At the top of the owner page, "BetZero Fast" and "BetZero Slow" sit with the other current
  predictions (the 4 numbers, win rate, losing and winning run now and their longest), and the
  latest draws table has a W/L column for each. "Stay on 1" further down repeats the record and
  lists the latest 20 draws with both picks.

## Backtest

On 1,486 saved draws (October to November): Fast lost 42.8% and Slow 40.5% of BetZero bets. Luck
loses 41.7%, and BetZero at 1.65 needs under 39.4% to break even, so neither wins over time.
Balls49 draws are random; these are a way to pick, not an edge.

## Test a logic (extension 2.9)

In the popup under Logics to Play, "Test a logic (BetZero)" can be Off, Fast or Slow. With Fast,
that member's BetZero bets Fast's 4 numbers (from `stay_tracker.json`) on every draw, with their
BetZero stake, steps and limits; the Logics to Play ticks don't apply to BetZero while it is on.
Only that session changes (`sessionPred` in `bot.js`): the shared prediction, the website and
other members keep the normal BetZero. The bet is settled on the numbers placed
(`lastBetDetails.betzeroNumbers`), in the step progression and in the automation history. When
Fast or Slow has no pick for the draw (fewer than 500 draws in a row), BetZero waits.

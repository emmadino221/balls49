# Every logic: its own record, and playing it (extension 3.2)

Added 23 December 2026, as the owner asked. Every logic (rule) of every market now makes its own pick
for each draw and keeps its own wins and losses, as BetZero Fast and Slow already did.

## The record

- 23 logics: the 22 rules in `adaptive-rules.js` (BetZero Single included) and Bet49 4 numbers.
- `logic-tracker.js` saves `logic_tracker.json` (worker folder, not in git). The totals never reset: not at
  midnight, on a restart, or after any number of draws. The last 2,000 draws are kept one by one and older
  ones are added into running totals. "Stay on 1" shows the same Fast and Slow totals. The pick is saved before the draw and never changed; it is judged when
  the draw is in the archive. A draw where a logic has no pick (a tie, or statistics not ready) neither
  counts nor ends a run.
- On the first run the last 100 of today's draws are worked out from the draws before each of them, and
  the Fast and Slow record is carried over from `stay_tracker.json`. So Fast, Slow and Bet49 4 numbers
  start with more draws than the rest. Draws missed during a restart are filled in the same way.

## Statistics Analysis page

- "Live predictions" shows only what the website and members get, and the latest draws table only their results.
- "Every logic, on its own" lists each market's logics: next pick, win rate beside the chance of winning
  by luck, won and lost, losing and winning runs (now and longest) and the last 20 results. The logic the
  live prediction uses now is marked. From `/admin/logic-statistics`, owner only.

- Between draws the bot has no current prediction for a few seconds. The website and the page keep the last
  board (and Fast / Slow) on screen meanwhile; the next picks say "Waiting for the bot…".
- The draw countdown floats over the page (`FloatingTimer.jsx`): drag it anywhere, or use the arrow keys.
  Its place is remembered on that device. All countdowns on the page share one clock (`web/src/draw-clock.js`).

## Playing a logic

Under Logics to Play each game has a choice: Live prediction (with its tick boxes, as before), or one
logic, which is played on every draw. Saved as `config.logicPlay`, `{ betzero: "HOTTEST" }`.

- Only that session changes (`logic-play.js`, `sessionPred` in `bot.js`). The bet is settled on the pick
  it placed (`lastBetDetails.ownPicks`), in the steps, the balance and the automation history.
- No pick for the draw: the game waits and keeps its step.
- Pause at the usual losses (docs/60) counts the chosen logic's own losing run.
- The auto tip, AI Optimize, gap windows, sniper and Follow best against luck still go by the live
  prediction. Bet49 4 numbers cannot run with Follow best against luck or a suggested plan.
- It replaces "Test a logic (BetZero)" and "Test Bet49 four numbers"; both choices are carried over, and
  extensions 2.9 to 3.1 keep working. With a bot that is not updated the extension says so on save.
- The BZ Single Rollover is not affected, so BetZero Single logics are tracked but not chosen here.

Balls49 draws are random: over time every logic drifts to its luck figure, and below break-even.

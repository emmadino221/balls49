# The owner keeps a live prediction on one logic

Statistics Analysis > "Logic for the live predictions", owner only. Each market is Automatic (docs/49: it changes logic
after a long losing run) or stays on one logic until the owner changes it.

- It changes the live prediction for everyone: website, Telegram, and automation that follows it. It starts with the
  next prediction; one already published is never changed.
- The bot saves it in `live_logic.json` (not in git, not in the Drive backup). Restarts and midnight keep it.
- A locked market never switches, but its losing run is still counted. Back on Automatic it carries on with the same
  logic and switches at the next loss if that run is already past its limit.
- Bet49 4 numbers is not offered: it is four single bets, which the live Bet49 prediction is not.
- Members who ticked only some logics in the extension wait while the locked one is not among them. Members who
  chose their own logic are not affected.
- One logic is not more likely to win than another: draws are random.

## Lowest daily average (1 January 2027)

A market can also follow the logic with the lowest average daily losing streak (docs/75).

- The average is of each finished day's highest losing streak, over the full days of the last 7. All logics are compared on
  the same days; at least 2 are needed, and until then the market stays as it is. A tie keeps the logic it is on.
- It can change only when a day is finished, so normally just after midnight. During the day it stays on that logic.
- It never moves to Learning or Highest. They play only when the owner picks them by name.
- The website keeps the choice (`live_logic_lowest`), checks every 5 minutes and tells the bot which logic to stay on, the
  same way as a choice made by hand. No bot or extension change. If the website is off, the bot stays on the last logic.
- A low average in the past does not make a logic more likely to win: draws are random.

Code: `lowest-daily.js`, tests: `test_lowest_daily.js`.

## Files

Code: `live-logic.js`, `update()` in `adaptive-rules.js`, `/admin/live-logic`, `LiveLogicLock.jsx`.
Tests: `test_live_logic.js`.

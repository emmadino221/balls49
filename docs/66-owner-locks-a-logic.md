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

Code: `live-logic.js`, `update()` in `adaptive-rules.js`, `/admin/live-logic`, `LiveLogicLock.jsx`.
Tests: `test_live_logic.js`.

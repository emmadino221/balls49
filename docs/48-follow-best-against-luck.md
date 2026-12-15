# Follow best against luck

A member automation setting (extension popup and the website's Automation page). When it is on,
the automation plays **one** of the member's ticked games each draw: the one the Statistics Analysis
page ranks best against luck, and it recovers one shared shortfall whichever game lost.

## Which game plays

- The ranking is the page's own: `rankAgainstLuck` in `web/src/market-dashboard.js` orders markets
  with at least 30 settled results by win rate minus luck rate. "Best against luck" on the page is
  the first.
- Range: the page's default, since rule switching started (`rulesFromDraw` / `rulesSince` from
  `/public-loss-review`), or since the fixed rules (15 December 2026, 14:35 Nigeria time) before it.
- The prediction worker runs member automation, so `best-against-luck.js` fetches the website's
  `/public-loss-review` and `/public-time-history` from the address it publishes to
  (`PREDICTION_INGEST_URL` without `/internal/prediction-snapshot`, or `BEST_LUCK_SITE_URL`). It asks
  again at most every 20 seconds, and only for newer draws.
- Each draw, the candidates are the member's ticked games with a base stake above 0 and a pick that
  passes the usual entry checks (summary gate, optimizer gate, sniper, cooldown). Bet49 needs exactly
  one number. The best-ranked candidate plays. BetZero Single is never chosen (it cannot be played
  on its own).
- No ranking yet (fewer than 30 results), the website unreachable, or a ranking older than 10
  minutes: the draw is skipped. The status line says why.

## Stakes

One shortfall (`session.bestLuck.deficit`) is shared by all games:

- A loss adds what the bet cost (all three selections on Total Color 3-way).
- The next stake per selection is the base stake while nothing is owed; otherwise
  `(shortfall + base x gain) / gain`, rounded up, where gain is what one naira on a winning selection
  returns above the cost: odds - 1, or odds - 3 for Total Color 3-way (three selections, one wins).
  So one win covers the shortfall plus that game's normal profit.
- A win takes off what it returned above the cost; at 0, stakes go back to base.

Example with base stakes of N500: lose N500 on High / Low and N3,000 on Total Color 3-way (N1,000 on
each selection), then BetZero (1.65) is best: stake (3,500 + 325) / 0.65 = N5,885.

Max steps (of the game about to play) counts losses in a row on the shared shortfall and pauses
automation when exceeded; take profit, stop loss and the daily loss limit apply as usual. The games'
own steps are not used. Turning the setting on or off starts the shortfall afresh.

## Settings it cannot be used with

It sets the stake and picks the game, so saving is refused with accumulating profit, weighted
staking, the BetZero / Rainbow, High / Low or 3-way rollovers, the BetZero Single rollover, Shadow
mode, gap playing windows or Follow the auto tip (`conflict()` in `automation-control.js`). Applying a
suggested plan turns it off.

## Caution

Every market is within luck on our draws, so the best one is mostly the one that had a lucky run
recently, and it changes as results come in. Recovery stakes grow fast on low-odds games (BetZero
1.65, Rainbow 1.50): the limits above are what protect a member.

Tests: `test_best_against_luck.js`, `test_settings_conflicts.js`, `test_automation_settings.js`.

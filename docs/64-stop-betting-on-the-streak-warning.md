# Stop betting while the losing streak warning is on (4.1)

One switch, off at first: extension > Tips, or website > Automation > Settings. It is saved in the bot at once,
apart from Save settings, so it also works while automation runs and leaves a suggested plan in place.

- A game stops when its warning starts and carries on from the same step after its prediction wins. That win is not
  bet. Every game stops on its own.
- It starts at this many losses in a row: BetZero 3, Rainbow 3, High / Low 4, Total Color 3-way 2, Winning Color 9,
  Bet49 20 (5 when it plays four numbers).
- `warnFrom()` in `streak-warning.js` gives these from each game's fixed chance of losing. The bot counts the
  prediction's own losses, bet or not, so it does not depend on the website. If another sign ever earns a place in
  the website's warning, the website can warn a little earlier than the bot stops. None has so far.
- A game playing one chosen logic goes by that logic's results. The website shows the live prediction's warning, so
  the two can differ.
- Settings that would never bet are refused: Follow losses, Sniper or a suggested plan that starts a game only
  where the warning already stops it. A plan that updates itself into such a rule is handled like any update that
  cannot be used.
- The BetZero Single rollover is not included.

It means fewer bets, not a better chance on the next one. The losses stay to be won back.

Code: `warning-pause.js`. Tests: `test_warning_pause.js`.

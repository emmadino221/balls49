# Pause at the usual losses (extension 3.3)

A tick box under Follow the auto tip, on the Automation page and in the extension. Off by default, and
it does nothing while Follow the auto tip is Off. Saved as `config.tipPause`.

- Each game's usual losses are its average losing run, rounded: the number the chat's tip shows.
- When the game's prediction has lost that many in a row, the game places no bet until the prediction
  wins. The step is kept, so it carries on where it stopped, and the count starts again from 0.
- The prediction's losses count, whether or not the draw was bet on (a WAIT draw also counts).
- All games (best one): a paused game is left out, so the next best PLAY can bet.
- A game playing one chosen logic goes by that logic's own losing run (from 50 results on).
- The numbers are kept with each draw's tip (`lost`, `usual`). Missing draws start the count again.
- The BetZero Single Number Rollover is not affected.
- Stop-loss, max steps and the daily loss limit still apply.

## Check on past draws

4,334 draws, 1 October to 9 November 2026, every prediction, without the tip:

| Game | Usual | All bets | With the pause | Longest losing run of placed bets |
| --- | --- | --- | --- | --- |
| BetZero | 2 | 4,285, won 57.6% | 3,513, won 57.8% | 9 -> 8 |
| Bet49 | 8-9 | 3,288, won 11.4% | 2,171, won 11.0% | 43 -> 41 |
| Rainbow | 1-2 | 3,989, won 65.7% | 3,403, won 65.6% | 7 -> 9 |
| High / Low | 2 | 3,120, won 47.9% | 2,274, won 48.0% | 10 -> 12 |
| Total Color 3-way | 1 | 3,967, won 74.5% | 2,956, won 75.0% | 6 -> 5 |

It bets 15 to 34 in 100 less often. The win rate stays about the same, and a run of losing bets can get
longer, because the win that ends the pause is not bet.

With the PLAY tip as well, on 1,200 of those draws: BetZero 558 bets won 57.9%, with the pause 481 won
58.6% (longest losing run 6 -> 5); Rainbow 315 won 65.1%, with the pause 293 won 66.6% (5 -> 4). These
are small samples, and the differences are within luck.

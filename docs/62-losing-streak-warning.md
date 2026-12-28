# Losing streak warning

Each 49ja game shows a losing streak warning on the predictions page and the free trial page. Every visitor
can turn it on or off with a button, kept in that browser. It is on at first. It changes no pick and no bet.

`streak-warning.js` works it out on the website from the last 30 days in `time_analysis_history`, which the
midnight reset does not clear. `GET /public-streak-warnings` returns every game; it holds no picks. The
results are studied again every six hours. After each draw only the new result is added.

- A long streak is one that at most 1 in 20 of the game's losing streaks reaches (BetZero 5, Bet49 24, Rainbow 4,
  High / Low 6, Total Color 3-way 4, Winning Color 12, BetZero Single 3).
- The chance of reaching it within the next picks (twice that length) comes from the losses in a row now and the
  picks' own chance of losing. Watch: 1.4 times the usual chance or more. Warning: 2.5 times or more.
- Six more signs are checked: last 50 picks, today, this hour, gaps between long streaks, long streaks in
  the last 200 picks, a long run of wins. A sign counts only while it came before clearly more long streaks
  than expected in both halves of the 30 days.

## Test on past draws

43,564 draws, 3 to 28 December 2026. Models learned on the first 60% and were tested on the rest. Adding all the
other signs, by a linear or a tree model, never made the chances more accurate than the losses in a row alone, in
any game. The same test on made-up random draws gave the same picture. None of the signs is counted today.

How often a long streak followed, over the same draws:

| Game | After a warning | Without one |
| --- | --- | --- |
| BetZero | 28% | 6% |
| Bet49 | 76% | 24% |
| Rainbow | 37% | 7% |
| High / Low | 41% | 10% |
| Total Color 3-way | 12% | 2% |
| Winning Color | 59% | 16% |
| BetZero Single | 12% | 1% |

This is because the streak has already begun. The next pick keeps its own chance of losing.

# Learning for every game

BetZero Single, Bet49, Winning Color and High / Low now have a practice prediction too, at the top of the Prediction
analysis page and of each game's Analysis tab, in the same order as the others: the pick, what happened next, today's
counts (number games).

| Game | The pick | Wins when | Luck |
|---|---|---|---|
| BetZero Single | the number least likely to come out | it does not come out | 87.8% |
| Bet49 | the number most likely to come out | it comes out | 12.2% |
| Winning Color | the color most likely to win | it has the most balls (a tie loses) | 25.3% |
| High / Low | the side most likely to come | the total is 152+ (high) or 148- (low); 149 to 151 loses | 48.2% |

Each keeps its own wins, losses, win rate and highest losing streak for 30 days, saved before the draw. The number games
learn as BetZero does (docs/70), the other two as Total Color does (docs/69). What happened next shows counts, not
percentages.

Learning is also a logic for these games (docs/71): on the owner's statistics page, as a live choice, and in extension
4.4. BetZero Single has no logic choice in the extension; its rollover follows the live prediction. Older extensions with
all the logics they know ticked keep playing every logic. Choosing Learning for Bet49, Winning Color or High / Low needs
4.4 and the updated bot.

`/public-learning?market=` has the record without the coming pick; that comes with `/account/analysis?market=`, for
members with the game in their plan. BetZero Single comes with Bet49.

Over 5,029 real draws all four did as well as luck: BetZero Single 87.4% (longest losing streak 3), Bet49 12.4% (51),
Winning Color 25.1% (21), High / Low 48.2% (11).

Code: `betzero-memory.js` (`least`, `most`), `total-color-memory.js` (`createWinnerLearner`, `createSideLearner`),
`color-memory.js` (`GAMES`), `web/src/components/GameLearning.jsx`. Tests: `test_game_learning.js`.

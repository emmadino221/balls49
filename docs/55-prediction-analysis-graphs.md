# Prediction analysis: graphs, not predictions

Changed 23 December 2026, as the owner asked. The menu's "Prediction analysis" opened the 49ja page with its
live picks on top. It now opens its own page, `analysis.html`, built from finished draws only.
Old `predictions.html#analysis` links go there too.

- Access is as before: Premium and Elite members, for the markets in their plan (BetZero Single comes with Bet49).
- Range: last 100, last 300, or all of today's draws. `/public-history` starts again at Nigeria midnight, so
  number and colour graphs do too; "Win rate day by day" uses 30 days of `/public-time-history`.
- Number games: a 49-ball board (came out, picked, right picks) and a percentage for each number, in all
  draws and when picked, beside its real chance (6 in 49 to come out, 43 in 49 to stay out).
- Colour games: the latest draws ball by ball. High / Low: each draw's total. Both list a percentage for
  each pick, beside how often it would have won in all draws.
- All: win rate against luck, how long losing runs last, the win rate over the last 50 results and by day.
  BetZero also shows how many of its four numbers came out, against luck.

Files: `web/src/prediction-graphs.js` (sums, tested by `test_prediction_graphs.js`),
`web/src/components/PredictionGraphs.jsx`, `web/src/pages/AnalysisPage.jsx`.

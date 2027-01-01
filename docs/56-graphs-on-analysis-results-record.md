# Graphs on Time analysis, Gap analysis, Results and Our record

These pages share the graph style of Prediction analysis (doc 55). They show finished results only; predictions, settings and bets are not touched.

- **Time analysis:** a 24-hour dial (win rate against luck) and a map of every day by hour, coloured by distance from luck.
- **Gap analysis:** every winning and losing run in order, finished streaks by length, and the recent gaps. The automation window tools are unchanged. "How many draws" also offers all draws today, the last 7 days and all saved draws (up to 90 days), read from `/public-time-history`.
- **Results:** won/lost squares for each game, how often each ball came out, and every draw's total.
- **Our record:** PLAY and WAIT as points above or below luck, PLAY against WAIT for virtual football, and each day's win rate against luck. The soft band is the 95% range chance gives for that many picks.

Code: `web/src/components/HistoryGraphs.jsx`, sums in `web/src/history-graphs.js`, tests in `test_history_graphs.js`.

**Prediction analysis** now shows the movable draw timer and loads the newest results about 3 seconds after each draw (again every 5 seconds until that draw is settled). "All today" covers the whole day; it used to stop at 1,000 draws.

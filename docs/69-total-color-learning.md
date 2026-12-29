# Total Color 3-way: practice prediction and what happened next

The same idea as Rainbow (docs/68), on 49ja > Total Color 3-way > Analysis, above everything else, and on the Prediction
analysis page. A draw has four results: red, blue or green wins with the most balls, or no color wins (a tie). A pick
plays three, so it loses only when the one it leaves out comes.

After every draw the website records:

- which result came after each result;
- how often a result came after staying away for 1 to 3, 4 to 7, or 8 or more draws.

From 300 draws on, the practice pick leaves out the result with the lowest chance after what just happened, with every
record starting from 500 draws of plain luck. It is saved before the draw (`total_color_practice`) and gets a win or a
loss when the draw finishes. The live prediction uses it only when the owner chooses it (docs/71).

It learns from the draws Rainbow already saves (`color_draws`, 30 days). The first start goes over those once; these are
counted apart as "earlier draws". "Luck gives" is the average chance of the picks really made: 76.0% when "no winning
color" is left out, 74.7% when a color is.

Tested on 5,029 real draws: 75.0% won, luck 75.6%. On made-up draws with a hidden pattern: 82.9%, luck 75.0%.

`/public-total-color` has the record without the coming pick; that comes with `/account/analysis?market=totalColor`, for
members with the market in their plan.

Code: `total-color-memory.js`, `color-memory.js`, `web/src/total-next.js`, `use-live-record.js`,
`TotalColorLearning.jsx`. Tests: `test_total_color_memory.js`.

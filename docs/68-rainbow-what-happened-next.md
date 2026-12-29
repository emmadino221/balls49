# Rainbow: what happened next

On 49ja > Rainbow > Analysis and on the Prediction analysis page for Rainbow, in this order: practice prediction, what
happened next, color counts (docs/67). After every finished draw the website records what each color did in the draw after:

- how often a color came out 2+ after it had 0 or 1, 2, 3, or 4 or more balls;
- what two colors did after both got +1 in the same draw, and after they were level on today's 2+ count.

`color_draws` in the site database keeps each draw's red, blue and green balls for about 30 days, through midnight and
restarts. It starts from the draws of the day it is first installed. Only draws that follow each other directly count.

It compares with exact luck (64.9% for one color) and says "Same as luck", "Above" or "Below" only from 200 cases and a
clear difference (3.2 standard errors), because many shares are checked at once. It changes no prediction.

Tested first on 5,329 pairs of real draws: 63.6% to 66.9% in every group, all within luck.

## Practice prediction

From 300 draws on, the record picks one color for the next draw: the one with the highest chance of 2+ after what just
happened, with every result starting from 500 draws of plain luck. The pick is saved before the draw (`color_practice`)
and gets a win or a loss when it finishes. Picks for draws that were already finished are counted apart ("earlier
draws"). The live prediction uses it only when the owner chooses it (docs/71). The record is public; the pick for the next draw
comes with `/account/analysis?market=rainbow`, so only members with Rainbow see it.

Tested on 5,029 real draws: 64.9% won, the same as luck. On made-up draws with a hidden pattern: 69.7%.

Code: `color-memory.js`, `next` in `/public-color-counts`, `web/src/color-next.js`, `ColorNext.jsx`.
Tests: `test_color_memory.js`.

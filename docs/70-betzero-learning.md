# BetZero: practice prediction and what happened next

The same idea as Rainbow (docs/68) and Total Color 3-way (docs/69), on 49ja > BetZero > Analysis, above everything else,
and on the Prediction analysis page. The practice pick is four numbers; it wins when none of them come out (luck 58.2%).

After every draw the website records:

- how often each number came out again in the draw right after it came out (+1);
- how often a number came out after staying away 1 to 3, 4 to 7, 8 to 14, or 15 or more draws;
- which numbers came out after each other number.

From 300 draws on, the pick is the four numbers least likely to come out next, with every record starting from 500 draws
of plain luck. It is saved before the draw (`betzero_practice`) and gets a win or a loss when the draw finishes, with the
highest losing streak. The live prediction uses it only when the owner chooses it (docs/71). The page also counts how many times
each number came out today.

`color_draws` now keeps the six numbers of each draw too (`balls`). Draws saved before this have none, so BetZero starts
learning from the draws of the day it is installed; Rainbow and Total Color keep all their draws and records.

Tested on 5,029 real draws: 58.5% won, luck 58.2%, highest losing streak 9. Random draws: 58.1%, streaks of 8 to 11.
On made-up draws with a hidden pattern: 91.0%.

## The four highest

A second practice prediction, apart from the first: of the six numbers in the last draw, the four with the highest
percentage under What happened next. The percentage is how often a number came out again in the very next draw. It wins by
the same BetZero rule (none come out) and keeps its own wins, losses and highest losing streak
(`betzero_repeat_practice`). It is not a logic: the live prediction and the extension cannot play it.

`/public-betzero-learning` has the record without the coming pick; that comes with `/account/analysis?market=betzero`,
for members with the market in their plan.

Code: `betzero-memory.js`, `color-memory.js`, `web/src/betzero-next.js`, `BetzeroLearning.jsx`.
Tests: `test_betzero_memory.js`.

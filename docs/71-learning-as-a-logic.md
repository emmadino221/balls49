# Learning as a logic

The practice predictions of BetZero, Rainbow and Total Color 3-way (docs/68 to 70) are now also a logic, "Learning":

- **Owner, Statistics analysis > Every logic, on its own:** its next pick, wins, losses and losing runs, like the others.
  It starts counting with the first draw after the update; earlier draws are not filled in.
- **Owner, Logic for the live predictions:** Learning can be chosen. The live prediction then uses it for everyone, and
  the practice section says so.
- **Extension 4.2, What it plays:** a member can play Learning on every draw instead of the live prediction. The tick
  "Learning" under Live prediction matters only while the owner has the live prediction on Learning.

BetZero's second practice prediction, the four highest, is a logic too: "Highest" (rule `LEARNED_HIGHEST`, extension 4.3).
Everything on this page holds for it as well. It keeps its own record, and only BetZero has it.

Automatic never switches to Learning. When the owner goes from Learning back to Automatic, the game starts again at its
first logic.

## One pick everywhere

The bot makes the picks. It learns from its own saved draws (the last 2,000 at first, then up to 30 days) and sends the
pick with the logic records. The website uses that pick for the practice prediction and its record, saved before the
draw. If the bot sends none for five draws, the website makes its own again, as before.

## Total Color without the tie

Learning can leave out "no winning color". It then plays red, blue and green, and loses only on a tie. Luck is 76.0%
for those picks and 74.7% for the others; the owner page shows the average of the picks really made.

## Older extensions

They do not know Learning. If all their logics are ticked they keep playing every logic, Learning included. If only some
are ticked, they wait while the live prediction is on Learning. Choosing Learning needs 4.2 and the updated bot.
4.2 treats Highest the same way; choosing it needs 4.3 and the updated bot.

Draws are random: over 5,029 real draws the BetZero picks won 58.5%, and luck gives 58.2%.

Code: `learned-picks.js`, `color-memory.js` (`adopt`), `adaptive-rules.js`, `logic-tracker.js`, `total-color.js`,
`logic-filter.js`, `balls49-extension/logics.js`. Tests: `test_learned_picks.js`.

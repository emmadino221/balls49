# Rainbow: how many times each color comes out

49ja predictions > Rainbow > Analysis. For each color: in how many draws it had 2+, 3+, 4+, 5+ or all 6 of the six
balls. A draw counts at every level it reaches: 3 greens add 1 to green at 2+ and at 3+. Every color counts, not only the
one with the most balls. Two views: the last 100 draws, and today.

- Today starts over at Nigeria midnight with the public history. The last 100 draws carry on: the reset keeps the
  latest ones in the `color_draws_kept` site setting.
- The leading color is the one with 2 or more balls in the most draws, which is what wins Rainbow.
- The page asks every 4 seconds while it is open, gives up on a request that hangs, and counts a draw once it has
  finished. Every count the draw adds to jumps and shows the change ("2 → 3"), and keeps a +1 until the next draw. In
  the last 100 draws a count can also stay or go down, as the oldest draw leaves; the pop-up then says "+1".
- The Rainbow tab no longer shows the current pick's percentage ring.
- Finished draws only, so visitors see it too. Red, blue and green have 16 balls each and equal chances; 49 is yellow.

Code: `color-counts.js`, `/public-color-counts`, `web/src/color-lead.js`, `ColorTimes.jsx`. Tests: `test_color_counts.js`.

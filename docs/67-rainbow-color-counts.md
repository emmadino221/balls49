# Rainbow: how many times each color comes out

49ja predictions > Rainbow > Analysis. For each color: in how many draws it had 2+, 3+, 4+, 5+ or all 6 of the six
balls. A draw counts at every level it reaches: 3 greens add 1 to green at 2+ and at 3+. Every color counts, not only the
one with the most balls. Two views: the last 100 draws, and today.

- Today starts over at Nigeria midnight with the public history. The last 100 draws carry on: the reset keeps the
  latest ones in the `color_draws_kept` site setting.
- The leading color is the one with 2 or more balls in the most draws, which is what wins Rainbow.
- The page asks every 5 seconds while it is open, and counts a draw once it has finished. A count that goes up jumps
  and shows the change ("2 → 3"). In the last 100 draws a count can also stay or go down, as the oldest draw leaves.
- Finished draws only, so visitors see it too. Red, blue and green have 16 balls each and equal chances; 49 is yellow.

Code: `color-counts.js`, `/public-color-counts`, `web/src/color-lead.js`, `ColorTimes.jsx`. Tests: `test_color_counts.js`.

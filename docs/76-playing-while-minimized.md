# Playing while the game window is minimized (extension 4.6)

Minimizing the game window, or opening another tab over it, sometimes stopped automation. Three causes:

- **The page's own countdown slowed down.** Chrome runs a hidden page's timers rarely, down to once a minute. The
  extension already timed itself (`timers.js`), but the page did not know betting had opened, so Place Bet stayed grey.
  `page-timers.js` now runs the page's timers that are due, twice a second, only while automation is running and the tab
  is hidden.
- **A grey button stopped everything.** A Place Bet button that stayed grey was reported as a fault, which stops
  automation. Nothing was clicked, so now that draw is skipped. The third such draw in a row still stops it, because then
  something else is wrong, such as the balance or the stake.
- **Memory Saver could put the tab to sleep.** The extension now tells Chrome never to do that to the game tab.

It still cannot play when the tab or Chrome is closed, the computer sleeps, the internet drops, or the betting site signs
out. On a laptop, keep it plugged in: Energy Saver can freeze hidden tabs, and an extension cannot prevent that.

Only the extension changes: no bot or website update. Tests: `test_minimized_play.js`.

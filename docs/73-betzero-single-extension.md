# BetZero Single in the extension (4.5)

The BetZero Single card (before: "BetZero Single rollover") has three new choices.

- **How it plays.** *Play normally* bets the base stake on every draw. *Rollover* bets each win again on the next
  draw, as before. Playing normally is saved as a run of one draw (`windowMode: 'manual'`, `manualDraws: 1`), so it
  needs no new money rules: a win returns to the base stake, a loss goes to the next loss step.
- **After a loss, multiply the stake by.** Any number above 1. The card lists the stake of every step. A win pays
  1.10, so about 11 times is needed to win back a loss with profit. A loss on the last step pauses the game until
  the settings are saved again.
- **What it plays.** The live prediction, or one logic: Cold, Hot, Repeat or Learning (`rollover.logic`). The number
  comes from the bot's logic records, and automatic run lengths are measured from that logic's own wins.

An older extension or page that does not send `logic` keeps the saved one. The settings cannot be changed while the
game is playing. The bot returns `rolloverLogic` when settings are saved, so the extension can warn when the bot is
older. Update the bot first, then reload the extension. The website needs no update.

Tests: `test_betzero_rollover.js`, `test_logic_filter.js`, `test_overlay_picks.js`.

# Logics to Play (extension)

Added 20 December 2026. Members tick, for each game, the prediction logics they want to bet on. The
bot bets that game only on draws whose prediction came from a ticked logic (the same logic the rule
tag names). Extension 2.7.

- Everything starts ticked, which plays every prediction as before. Older saved settings and older
  extensions are unaffected.
- On a draw with an unticked logic the game places no bet and its step is kept. A recovery carries on
  with its next stake when a ticked logic comes back, which can take a long time: logics change
  after a bad losing run, so a recovery is often the moment the logic changes.
- Max Step, stop loss, take profit and the other entry filters still apply. Max Step stops the bot
  even while a logic is being waited for.
- With Follow best against luck, or Follow the auto tip on All games, games whose logic is not ticked
  are left out of the choice for that draw.
- The BetZero Single Number Rollover is not affected.
- The extension refuses to save an enabled game with no logic ticked. If the server is too old to
  know the setting, the extension says so, because that bot would bet on every logic.

Code: `logic-filter.js` (the filter), `balls49-extension/logics.js` (names shown in the extension;
`test_logic_filter.js` keeps them the same as `adaptive-rules.js`). Saved as `config.logicFilter`,
`{ betzero: ["COLDEST"] }`; a missing game means every logic.

Draws are random. This chooses which predictions to bet on; it does not make them win more.

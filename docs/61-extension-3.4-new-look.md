# Extension 3.4: new look, simpler setup

The popup and the panel on the game page use the website's colours: green on white, or yellow on
charcoal. It follows the computer's light or dark setting unless one is chosen under More.

- **Games**: one card per game with its stake, max steps and step now. A game that is off shows only its
  name. Options holds the game's logics, recovery, AI Optimize, gap window and sniper; the closed card
  names whatever is switched on inside.
- **Tips**: follow the auto tip, pause at the usual losses, follow best against luck.
- **Limits**: stop loss, take profit, daily limit, pause after losses, shadow mode, flat betting.
- **More**: suggested plan, colours, sound, Telegram, clear session, log out.

Removed: the ENTER/WAIT score boxes of the old model, which could disagree with the auto tip. The old
summary entry gate shows only for someone who still has it on. "Use extension control" shows only
while the website is in control.

What Save settings sends to the bot did not change. `popup-cards.js` builds the cards; the element ids
are the ones `popup.js` always used.

# Graphs on the 49ja page and in Owner tools

- **Stake plan:** a column for each step's stake. Tap one to see the money spent by then, what is left if it wins and what is lost if it does not. `web/src/stake-ladder.js` holds the one stake calculation; the recommended stake uses it too. Guests and the owner can try any base stake; nothing is saved. BetZero Single shows how a rollover grows.
- **Analysis:** the current pick as rings (members only, from `/account/analysis`), and recent results, win rate and longest losing run from finished draws (`/public-history`), which everyone can see.
- **AI Optimize record:** PLAY and WAIT draws of the chosen game out of 100, against luck, then every game against the luck line.
- **Owner tools:** opens on Overview: messages to answer, accounts without a plan, plans ending within 7 days, members by plan, new accounts each week, and the plans ending next. Renew opens the approval form filled in with that member's plan. Counts are in `web/src/owner-overview.js`.

Only the website changes; the server and the bot do not.

**Strategy suggestions:** "Show me in pictures" opens the chosen game plan as four pictures (Enter, Pause, Resume, Stop) with the visitor's own stake. The examples and stakes come from `web/src/plan-pictures.js`, which the stake table uses too.

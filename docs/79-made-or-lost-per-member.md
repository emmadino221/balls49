# Made or lost per member (owner's automation monitor)

The owner's Automation monitor shows about how much each member's automation made or lost between two days.

- `member-money.js` (bot) keeps one amount per Nigeria day in the saved session (`session.money`). It counts the change in
  `stats.totalReturned` when a bet settles, so deposits, withdrawals and bets placed by hand do not change it, and a wipe does not clear it.
- The last 400 days are kept one by one; older days are added together and still count in "Since they started".
- Days before the record began are estimates from the finished sessions the bot still had (the last 20), shared evenly over the time each ran.
  Summaries measured from the balance (before 10 December 2026) are left out.
- `automation-overview.js` sends the days with each row; the page adds up the chosen days (`web/src/money-range.js`), so changing dates needs no request.
- Members are counted as up or down, never added together.

Both the bot and the website must be updated. Until the bot is, the page says the amounts are not ready yet.

# Highest losing streak each day (Statistics Analysis, owner only)

Added 1 January 2027. One table per market: every live prediction and every logic, with its highest losing streak on
each day. Today is the first column and goes up as draws finish. Red is the highest of that day in the market, green the
lowest. "Highest" and "Average" are over the 7 or 30 days shown; the average leaves out today and days cut short.

- A streak is counted inside one Nigeria day: it starts again at midnight. A draw without a pick neither counts nor ends it.
- `*`: fewer than three quarters of that day's picks were counted for this row, so its number can be too low.
- Live predictions: from `time_analysis_history`, so up to 30 days at once.
- Logics: the bot already sends each logic's last 20 results with every prediction. The website keeps them, one row per
  draw, in `logic_daily_results` (31 days). No bot or extension change.
- Earlier days, and draws missed while the website was off, are worked out from the saved draws (`color_draws`) with the
  same rules as the bot; Learning and Highest use their saved practice picks. This starts 20 seconds after a restart,
  then every hour, a few draws at a time. The first time takes some minutes. Draws saved without their numbers cannot be
  worked out, so those days show a dash. Fast and Slow need 500 draws before they pick.
- The bot's own result always replaces a worked-out one.

Code: `daily-logic-streaks.js`, `GET /admin/daily-losing-streaks?days=7|30` (owner session), `DailyLosingStreaks.jsx`.
Tests: `test_daily_logic_streaks.js`.

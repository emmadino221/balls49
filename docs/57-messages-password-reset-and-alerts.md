# Messages, password reset and alerts

**Contact page.** Messages are saved in the website database (`support-messages.js`) and read under
Predictions > Site owner tools > Messages. A Telegram note, without the sender's details, tells the owner
a message is waiting, at most once every ten minutes. Deleting an account deletes its messages.

**Forgot password.** `reset-password.html` emails a link that works once, for 30 minutes
(`password-reset.js`; only a hash of the secret is stored). The page gives the same answer whether or not
the account exists. Changing the password signs the member out on every device.

**Bot restart during a bet.** A bet the extension has claimed but not reported yet is saved with the session
(`bet-in-flight.js`), so its report is still accepted and counted after a restart.

**Website down.** The bot messages the owner when the website has not accepted an update for five minutes, and
again when it is back (`site-watchdog.js`). Change the time with `SITE_DOWN_ALERT_MINUTES`.

Alerts need `TELEGRAM_BOT_TOKEN` and `TELEGRAM_OWNER_CHAT_ID` (or `TELEGRAM_ALERT_CHAT_ID`): in the website's
settings for messages and "no predictions", and in the bot's settings for "website down". The messages
and reset links work without Telegram; the reset links use the same Resend email as signup.

Tests: `test_password_reset_contact.js`, `test_bet_in_flight.js`, `test_site_watchdog.js`.

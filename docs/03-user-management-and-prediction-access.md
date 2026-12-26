# Website Accounts, Market Access, and Personal Stake Plans

> **Documentation status ? 15 November 2026:** The immediate password-signup description is superseded by the verified-code flow in 25-email-verification.md. Current membership and extension linking are described in 26-website-automation.md. See [Current architecture](00-current-architecture.md).

## Two separate identity/session systems

The website account system and extension automation sessions are separate:

- Website accounts use email/password authentication, salted password hashes, SQLite-backed users/sessions, and an HttpOnly session cookie. `publicAccount()` derives the current plan from the server-side user record.
- The local browser extension uses a `clientId` to route automation configuration, statistics, acknowledgements, and betting instructions in `bot.js`; it is not the website login identity.

The extension automation routes include `/stream`, `/ack`, `/config`, `/stats`, `/reset`, and `/backtest`. Keep the local worker private and on loopback. Public hosting mode allowlists website/account APIs and the signed prediction-ingest route, not extension execution routes.

## Website access and plans

Users create an account immediately with their name, email, and password; the server stores a salted scrypt password hash and establishes a login session. New accounts remain pending and do not receive an approved plan until the owner approves them as Trial, Premium, or Elite. Trial users choose one market on the Free Trial page; the pick is revealed during the final ten seconds. Premium access is limited to the markets selected for that account, while Elite includes all seven public markets. Owner preview is bound to the owner's authenticated browser session and does not change user accounts.

The public API checks the session and plan server-side before revealing paid-market live picks. `/public-history` serves settled public history and `/public-clock` serves the current clock; `/public-current-prediction` applies market access and reveal rules.

## Personal stake plans

Authenticated users can save stake plans at:

- `GET /account/stake-plans` — returns the signed-in user's plans and reconciles settled prediction results.
- `POST /account/stake-plan` — saves/locks or unlocks one market's base amount.

Each plan is stored in that user's SQLite-backed user record and is independent per market. A win resets its step to 1, a loss advances it, and a skip does not change it. Locking a changed base amount starts a new Step 1 sequence. The Predictions page displays the calculated next stake as guidance only; it does not place a bet and does not alter the extension's configured stakes or automation state.

## Operational security

- Never treat the extension `clientId` as a website account credential.
- Keep authorization decisions in the server; do not rely on hidden UI controls.
- Do not expose local automation routes to the public internet.
- Use HTTPS, persistent SQLite storage, an exact `SITE_ALLOWED_ORIGINS` allowlist, and the signed worker-to-site feed for public hosting.
- Keep the admin key, Telegram token, database, cookies, and runtime state out of source control.

For environment setup, approval steps, and deployment details, see `SITE_ACCESS_SETUP.md` and `DEPLOYMENT_GUIDE.md`.

## Free trial limit and assistant per prediction (26 December 2026)

- **Free trial:** a signed-in account gets 5 picks every 3 hours, one market per draw (`trial-market.js`, table `site_trial_picks`). The 3 hours start with the first pick. A pick is used only when the free trial page asks for it (`take=1`); a skipped market costs nothing. Plan holders are not limited in their own markets, and the owner never is.
- **Assistant:** the owner can turn it on for every prediction or only chosen ones (`markets` in `site_assistant_access`, empty = every prediction). The server keeps questions and tips to those games. Live picks still need a plan that includes the game.

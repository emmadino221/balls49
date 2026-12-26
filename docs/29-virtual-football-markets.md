# Virtual Football markets and results

## Result filters and streaks

Each result market shows worst and current losing streaks, won rounds and lost
rounds. Calculations use chronological rounds within the loaded feed history
(currently the latest 200 match records), filtered by local publication date
and week. They are not all-time statistics. Repeated week labels remain separate
rounds. Over 1.5 needs both picks to win; either losing makes the round a loss.
Incomplete pairs or missing scores break the streak rather than implying a win
or loss. Skipped rounds do not count. The round-result filter changes table
visibility only, so hiding wins cannot artificially extend losing streaks.

The public website reads signed snapshots from `GET /public-virtual-football`.
The feed receiver accepts the existing version 1 match fields and an optional
`goals15` market field:

- `pick`: `HOME`, `DRAW`, `AWAY`, or `null` for the Win market.
- `goals15`: `OVER`, `UNDER`, or `null` for the Over/Under 1.5 goals market.
- `btts`: `GG`, `NG`, or `null` for Both Teams to Score.
- `status`: `UPCOMING` or `REPORTED`; reported scores are displayed as results.

The `goals15` field is optional to keep existing publishers and saved snapshots
compatible. Published picks remain immutable: later snapshots may report a
score but cannot replace a saved market pick. Snapshots that omit `goals15`
continue to display the other available markets. If `goals15` is missing, the
website may display Over 1.5 when the existing BTTS pick is `GG`: predicting
both teams to score logically implies at least two total goals. A supplied
`goals15` value takes precedence. `NG` does not determine the total-goals market
and is never converted to Under 1.5.

The publisher that creates the virtual match snapshots lives in the separate
`virtual 2 mobile` repository (`new.py` and `publish_site_feed.py`).
The GG fallback is a transparent logical implication, not a separate goals
model or confidence estimate. Do not infer a future pick from a reported result.
The web receiver validates and stores the optional market but does not calculate
predictions.

`/virtual-football.html` shows available upcoming predictions grouped by Win,
Over 1.5, Under 1.5, NG, and GG. `/virtual-results.html` shows separate tables for those
markets, grouped by source and unique round ID, with the week label and publication time displayed. Each table grades the
saved pick against the reported score; matches without a usable score are
marked `NO SCORE`. Over 1.5 is graded from the explicit goals pick, or from the
existing GG-derived Over pick when the goals pick is absent.

The results page has separate Over 1.5, Under 1.5, GG, NG, and Win tabs. Only reported fixtures
with a saved round ID and explicit selection for the chosen market appear.
Over 1.5 is selected initially and excludes explicit Under 1.5 picks; the
GG-derived Over fallback is retained for selected picks. Each tab shows its own
match count and per-round result table, including
an empty state when there are no matching reported picks. Feed refreshes preserve
the selected tab. Keyboard users can switch tabs with Left/Right, Home, and End.

## Shortlisted predictions

New rounds freeze their website selections before results are available:

- Over 1.5: exactly two predictions from the dedicated total-goals model with
  model confidence of at least 60%, or no Over picks if fewer than two qualify.
  This model learns OVER (two or more goals) versus UNDER from reported settled
  scores and pre-match 1X2 odds. It does not use GG confidence.
- Under 1.5: one match every round, the lowest Over 1.5 model confidence of the
  round, whatever that confidence is. It never reuses an Over pick.
  There is no separate Under model; the published match carries `goals15: UNDER`
  and the market key `under`. Most matches finish with two or more goals, so
  this market is expected to lose more rounds than it wins; judge it from the
  results page before betting on it.
- GG: the highest-confidence GG prediction, at most one match.
- NG: the highest-confidence NG prediction, at most one match.
  Since 14 November 2026 GG/NG come from a model on the 1X2 odds alone
  (`gg_odds_model.py` in the virtual repository) when its trained file exists;
  on 90,620 settled matches it chose NG winners about 54% of the time against
  47.3% for the older team-and-form model. The feed format is unchanged.
- Win: the highest-confidence HOME or AWAY prediction whose selected team's
  odds are strictly greater than 1.70, at most one match. Draws do not qualify.

Failed model evaluations cannot qualify. Win/GG/NG also exclude unknown teams;
the Over model uses odds rather than team encodings. Missing qualifying
matches leave empty slots; Over 1.5 requires both slots or skips the round.
A match may qualify in more than one market. Previously saved results remain
unchanged; the two-or-skip rule applies to newly collected rounds.

The publisher includes `selectedMarkets`, `roundId`, `winOdds` and
`bttsConfidence`. All rows from new rounds are published, including those with
an empty selection list, so an empty new round cannot reuse an older shortlist.
The receiver validates requirements and per-round limits against saved picks.
The website displays only the newest upcoming round and uses the appropriate
market confidence. Results use the frozen selections; legacy records remain stored
but are excluded from the shortlist history because their original market
selections cannot be reconstructed reliably. Telegram messages and the auto-bet
extension use these same frozen selections; neither chooses picks of its own.

Deploy the website receiver and frontend first, then update both collector and
publisher in the virtual repository and restart their services. The collector
adds its new SQLite columns on startup. A fresh collected round is required for
the new prediction view; old feeds lack the required shortlist metadata.

## Under 1.5 rollout

Deploy the website first. A receiver without the `under` market rejects every
snapshot that contains it, which stops the whole feed until the site is updated.
Then update the collector in the virtual repository; it adds `result_un` to
`weekly_accumulators` on startup. Extension 3.0 adds the "Under 1.5 Single" mode.

Status on 13 November 2026: live. The website, collector and extension 3.1 are
deployed and Under 1.5 picks are published every round. The first version
only picked at 65% confidence or lower; the live model rarely goes below about
69%, so that limit was removed. The market's win rate is not yet established.
The collector must be restarted after an update for new code to take effect.

The overall project layout and the list of open work are in `README.md` of the
virtual repository.

## Over 2.5 (added 19 November 2026)

One match per round: the highest Over 2.5 model confidence, published only when
it is at least 50%; otherwise the round has no Over 2.5 pick. It wins on three
or more goals. Market key `over25`; the publisher adds `over25Confidence` and the
receiver rejects an `over25` selection without a confidence of at least 50%.
The predictions and results pages have an Over 2.5 tab, and Telegram has an
"OVER 2.5 SINGLE" section. Extension 3.3 adds an "Over 2.5 Single" mode that bets
the same pick on Bet9ja's `Over_Under_2_5` market (`/mode O25` in Telegram).

The model (`over25_model.py` in the virtual repository) uses the 1X2 odds, the
Over/Under 1.5 price where it was read, each team's last 10 finished matches
(average total goals, share with 3+ goals) and the two teams' last 5 meetings.
Missing inputs are left empty rather than guessed. Training builds each match's
history only from matches that finished before it, the same view the live
generator has. Run `python train_model_over25.py` on the VPS to create
`ai_brain_over25.pkl` (it needs 2,000 settled matches). Without that file no
Over 2.5 picks are published. The trainer prints the holdout rate of the top
pick of each round next to the plain Over 2.5 rate: judge the market by that
difference and by the results page, not by the confidence number.

Deploy the website first: an older receiver rejects every snapshot that
contains `over25`, which stops the whole feed.

## Dedicated Over 1.5 rollout

Deploy the receiver/frontend before the updated collector and publisher. From
the virtual repository, using the service's Python environment and environment
variables, run `python train_model_over15.py`. It reads the database without
modifying it and atomically writes `ai_brain_over15.pkl`.
`VIRTUAL_DB_PATH` and `VIRTUAL_AI_OVER15_MODEL_PATH` override the default paths.
Restart collector and publisher after updating. The collector adds `goals15`
and `confidence_over15` columns on startup and reloads the model during its loop.

Training requires 200 settled matches with valid scores and odds. It reports
chronological holdout accuracy and an always-Over baseline, then fits the saved
model on all valid history. These scores do not establish profitability or
calibrated probabilities. The source scores are reported by the collector,
not independently verified final results. The existing auto-trainer runs the
new trainer on its scheduled cycle if that process is running.

Without a readable trained model, no Over picks qualify. The publisher sends
`goals15` and `over15Confidence`; the receiver validates them and keeps picks
immutable. Historical GG-derived picks remain readable. No GG fallback is used
for new Over predictions.

## Win and Over 1.5 chosen from the prices (25 December 2026)

`price_backtest.py` (virtual repository, read-only) compared the live picks with picks made from the
bookmaker's prices on the newest 5,388 rounds, which nothing was chosen on:

| Market | Live picks won | Price picks won | Back per 100, live / price |
| --- | --- | --- | --- |
| Win | 48.4% | 52.3% | 97.7 / 97.6 |
| Over 1.5 (both) | 61.8% | 64.0% | 90.4 / 91.0 |

Over 2.5, Under 1.5, GG and NG showed no clear gain and keep their models. No market made a profit:
likelier picks pay less. `price_picks.py` now chooses Win (the likeliest team with odds above 1.70, by the
1X2 odds without the margin) and Over 1.5 (the two likeliest matches by the Over/Under 1.5 price). When any
match of a round has no Over/Under price, that round's Over 1.5 picks come from the model as before.

The feed carries `winRule: "odds"` on Win picks made this way. Their PLAY cut-off is 52% (54% for older
model picks), the same as `TIP_PLAY_FROM` in `new.py`. Once such rounds have settled, the PLAY / WAIT figures
and the public record count only them. Deploy the website first: an older website ignores `winRule`.

### Starting the results again

`scripts/reset-virtual-history.py --database <site database> --from-price-picks` clears the website's virtual
football results from before the first round chosen this way. Add `--dry-run` to see the numbers first. It
saves and checks a full backup beside the database, keeps accounts and the generator's own `matches.db`
(training data), and stops cleared rounds from coming back with the next snapshot. No restart is needed.

## Virtual automation dashboard (added 19 November 2026)

`/virtual-automation.html` lets each signed-in member link their virtual football licence
key and see their own extension session: running or stopped, online, mode, profit, loss
and win streaks, losses to recover, a bet awaiting its result, this round's pick for their
mode and recent results. It sends Start, Stop, mode, base stake, take profit, stop loss and
reset; the extension applies them on its next check. Start clears the extension's current
loss streak, as it always has from Telegram. Reset is disabled while a bet awaits its result.

Website: `virtual-automation.js` (encrypted key links, table
`site_virtual_automation_links`), routes `/account/virtual-automation[/link|/command|/unlink]`.
It calls the virtual service at `VIRTUAL_API_URL` (default `http://127.0.0.1:5000`) with
`VIRTUAL_FEED_SECRET`. Virtual repository: `ext_sessions.py` and the `/dashboard/*` routes in
`new.py`. Extension 3.4 reports the extra fields; 3.3 still works with fewer details shown.

### Licence keys from the owner section

Owner workspace → Virtual football issues a licence key to a registered account for 1 to 12
months of 30 days, starting today. Renewing keeps the same key; revoking stops the extension on
its next check. The key is stored encrypted in `site_virtual_licences`, linked to the member's
virtual dashboard automatically, and shown to the member on `virtual-automation.html`
("Your licence"). The virtual service stores only its hash and enforces the expiry. Deleting a
website account revokes its licence first.

## Odds and daily losing streaks (26 December 2026)

The feed carries `prices` (`over`, `under`, `over25`, `gg`, `ng`); the Win price stays in `winOdds`. The
collector reads Over/Under 2.5 from the `tab_id_Over_Under_2_5` panel into `over_25_odds`. The website keeps
the first prices it gets for a match and leaves out missing ones. Deploy the website first, then the collector
and publisher. Results from before this have odds for Win only, apart from the latest 200 matches.

`/public-streak-averages` adds `virtual`: each market's longest losing streak on every finished Nigerian day,
averaged over up to 13 days. Days with under 540 rounds (a full day has about 720) are left out.

## Win rate beside the odds (26 December 2026)

`price_rates.py` in the virtual repository counts how often each price band has won, over every finished match
since 14 November 2026 (Over 2.5 since its prices started on 26 December), and the publisher sends it as `rates`.
The page shows it from 200 matches a band; the green "Wins often" tag needs 55% or more. It says how often a
price wins, not that it pays: every market has returned about 95 for each 100 staked.

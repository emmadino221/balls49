# Own statistics (Streak 1 v4, colour and High/Low)

> **Update, 24 December 2026: missed draws no longer stop the predictions.** On 24 December 126
> draws were missed (5975268-5975393) and every market then skipped, because one missing draw made
> the statistics unavailable until midnight. Now counting starts again at the first draw after the
> gap, as it does after midnight; after 100 draws the window is full again. Missing draws are still
> never guessed, and the draw just before the prediction is still required.

> **Update, 15 December 2026 (later): the BetZero Lab is removed.** The worker now makes every
> live pick itself (`own-picks.js`) from our own statistics (`own-draw-statistics.js`), with the
> same rules as Streak 1 v4, Smallest +10 and MIN/MAX v2. It no longer requests any Bet9ja
> statistics, so the "Check against Bet9ja" comparison below has ended. The owner-only
> **Statistics Analysis** page (`statistics-analysis.html`) shows every market's results since
> the switch; per-draw results are now kept 90 days (`time-history.js`). The Lab sections below
> are history.

> **Update, 15 December 2026 (afternoon): new rules for every market** (`own-picks.js`). From the
> last 100 draws since Nigeria midnight: BetZero = the 4 numbers that came out least; BetZero
> Single = the one that came out least; Bet49 = the one that came out most (ties: longest/shortest
> unseen, then lowest); Rainbow and Winning Color = the colour with the fewest wins; Total Color
> 3-way = the two with the fewest wins plus No Winning Color; High/Low = the side seen more often.
> Unbreakable ties and unavailable statistics skip. Tested on about 1,900 past draws (first 60% to
> choose, last 40% to check): no candidate, old or new, beat luck on both parts. The statistics
> now also carry `numberCounts`, `numberGaps` and `highLowCounts`.

Local implementation, 15 December 2026. Not yet deployed; see "Deployment" below.

## What changed

The BetZero Lab's Streak 1 strategies no longer use statistics requested from Bet9ja. Version
**4.0.0** of `statistics_streak_drop_betzero` and `statistics_streak_drop_bet49` uses the same
picking rule as v3 (numbers whose streak is exactly 1; first four ascending; Bet49 one seeded
random choice) on statistics we calculate ourselves (`own-number-statistics.js`) from the Lab's
permanent draw archive (`betzero_lab_minmax_draws`). Main BetZero copies v4.

v1, v2 and v3 are retired. On first start after the update the Lab copies v3's on/off setting and
configuration to v4 once (`own_statistics_v4_cutover_at`) and switches v3 off.

## The streak rule

Bet9ja does not document its `strk` value. It was matched against 60,144 saved Bet9ja snapshots
(source draws 5898968-5960132, exported with `scripts/export-streak-samples.js`):

> `strk(n)` = the longest run of consecutive draws in which `n` was drawn, over the last 100 draws
> up to and including the source draw, counting only draws whose result arrived at or after the
> start of the current Nigeria day (00:00 WAT = 23:00 UTC).

After midnight the window starts with one draw and grows back to 100. On every one of 20 nights,
the first counted draw was the first whose result arrived after 23:00:00 UTC.

Every snapshot whose window had known result times matched exactly, except three where Bet9ja
was still serving the previous draw's values. The remaining differences in the export came from
draws next to midnight whose times had to be estimated; the Lab uses real result times.

## Inputs and failure handling

- Result time: the worker's `settledAt` where known (`betzero_lab_draw_times`), otherwise the time
  the Lab archived the draw. The window boundary is the newest draw that arrived before midnight,
  so one late-archived older draw cannot widen it.
- A missing or disputed (`conflicted`) draw anywhere in the window gives no statistics; the
  prediction is a SKIP with `OWN_STATISTICS_UNAVAILABLE`. Missing draws are not guessed.
- Only draws up to the source draw are used, so backtests can use v4 over any archived history.

## Colour and High/Low statistics (all markets)

The worker no longer requests Bet9ja's colour (btc 11120), High/Low (btc 11050) or 24-hour number
statistics. `own-draw-statistics.js` calculates the replacements from the collector's draws for
each prediction:

- **Colour totals** (used by Rainbow, Total Color 3-way, Winning Color and the colour confidence
  score): the winning colour of each of the last 100 draws up to the source draw, counting only
  draws since Nigeria midnight. Ball 49 has no colour; a tie counts as black.
- **High/Low opposite streak** (recorded with High/Low predictions): the longest run of HIGH
  (sum over 151) or LOW (148 or less) draws since Nigeria midnight. A MID draw ends both runs.

Checked against the values Bet9ja gave with 4,334 saved predictions: every value we could
calculate matched (1,880 colour totals, 1,353 High/Low streaks). If a draw is missing, results
disagree, or today's history does not reach back to midnight, the values are unavailable: colour
totals and the streak are then 0, as they were when a Bet9ja request failed, and
`brainData.statistics` records the reason.

Before this change the worker discarded Bet9ja's colour and High/Low statistics after every daily
reset, so the colour totals were always 0. Now they have values, which changes the colour
confidence score and lets the colour markets predict during the first 20 draws after midnight.

The collector keeps up to 2,000 draws (was 1,000) so a whole day is available. If the collector
was down at midnight, today's history is incomplete until the next midnight. On the rare night a
draw finishes in the seconds between midnight and the collector's first check, that draw is not
in our count for the day.

BetZero and Bet49 come from the Lab (above). BetZero Single and High/Low use only draw results.

## Bet9ja statistics now

The worker still requests Bet9ja's number statistics (btc 11090, last 100 draws) only so the Lab can compare them; nothing uses them. Each one is
compared with our values for the same draw, and the totals appear on the Lab page as "Check against
Bet9ja" (`statistics_agreement`). This can be removed from the worker once the check has run
long enough.

## Clearing the Lab history

`scripts/reset-betzero-lab-history.js` backs up the website database (`VACUUM INTO`, integrity- and
row-checked), then clears settled predictions, archived predictions, backtests, finished jobs,
streak events, alerts, revisions, reconciliations and stored Bet9ja statistics. Strategy settings,
MIN/MAX state, the draw archive, protocols and still-pending predictions are kept so live BetZero
and High/Low continue. Without `--confirm` it only reports. It refuses to run before the update.

## Deployment

1. Update the collector, then restart it (larger history). Update both the website (`/home/balls49/balls49-site`) and the worker. The worker accepts v3 and
   v4 Lab records, so either order works. Rebuild the website so the Lab page shows v4.
2. Restart the website; confirm the Lab shows the v4 cards and "Our statistics".
3. Dry run, then run with `--confirm`:
   `node scripts/reset-betzero-lab-history.js --site-db /var/lib/balls49-site/site_users.sqlite --backup-dir /var/lib/balls49-site/backups`

## Tests

`test_own_draw_statistics.js` (colour and High/Low rules, plus a check against saved Bet9ja values when `predictions.json` exists), `test_total_color.js` (predictions use our values), `test_own_number_statistics.js` (rule, midnight window, missing and disputed draws, and a check
against the local Bet9ja export when `output/streak-samples.json.gz` exists),
`test_betzero_lab_recovery.js` (v4 live predictions, skips, the one-time switch, the Bet9ja check).

## Loss review (added 15 December 2026)

`loss-review.js` runs on the website. For every settled draw it saves, per market, the outcome and the
situations known before the draw (for example "our number was in the last draw"); for a loss it also
saves what the draw did and a one-sentence story. The data sits in the site database table
`loss_review` for 31 days and is served at `/public-loss-review?days=&since=`. The Statistics Analysis
page shows it as "Why we lost". A situation is called "We lose more often" only with 100 picks on each
side and a gap of 3 standard errors. On the saved October–November draws no situation passed that test.

## Rules that change after a long losing run (added 15 December 2026)

`adaptive-rules.js` gives each market a few rules (for example BetZero: coldest, hottest or the last
draw's numbers; Rainbow: fewest wins, most wins or last winner; High/Low: majority, minority or last
side). A market keeps its rule until it loses more times in a row than its longest losing run that
ended in the last 100 draws (at least 2 in a row). Then the worker replays the other rules on the 100
draws before the next draw, with our statistics as they were before each draw, and switches to the
one with the lowest loss rate (30+ replayed results; otherwise the next rule in the list, as happens
soon after midnight when our statistics restart). The run that caused the switch becomes the new
longest until it is more than 100 draws old. The worker keeps each market's rule and losing runs in
`adaptive_rules.json` (worker folder, not in git), so restarts and midnight do not reset them; on the
first start it counts today's runs without switching. Each prediction record keeps `adaptive`
(rules, losing run and the run to beat, switches); the loss review on the Statistics Analysis page
shows them.

To stop switching without a code change, set `ADAPTIVE_RULES=off` in the worker's environment and
restart it: every market then uses its default rule. The Statistics Analysis page counts from the first
draw saved with rules (`rulesFromDraw` and its hour `rulesSince` from `/public-loss-review`; it filters
by draw number because draw times are whole hours), so its
numbers cover rule switching only; before that it counts from the fixed rules (15 December, 14:35).

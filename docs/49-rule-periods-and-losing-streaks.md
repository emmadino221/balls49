# Rule periods and losing streaks (Statistics Analysis, owner only)

Added 17 December 2026. Nothing about how picks are made or when rules switch changed.

## What a rule period is

Each market keeps one rule until it loses more times in a row than its longest losing run in the
last 100 draws, then switches (`adaptive-rules.js`). The 100 draws are how far back it looks, not a
fixed block. A rule period runs from the draw a rule started on to the draw before the next switch,
so periods can be any length.

## Current predictions

Under each market's pick for the next draw, the owner sees:

- the rule that made the pick;
- which draw of that rule this is, counted by draw number from the draw it started on
  (`draw 47 of this rule, since draw 5961010`);
- the losing run now and how many losses in a row would make it switch;
- after a switch, `new`, with the rule it replaced and the losing run that ended it.

`GET /public-current-prediction` adds this as `prediction.rule` for owner sessions only.

## Losing streaks by rule

The section near the top of the page reads `GET /admin/rule-periods` (owner session required),
built by `rulePeriods()` in `loss-review.js` from the loss review rows the site already keeps.
Per market:

- each rule over all its periods: periods, picks, losses, longest losing streak, and how many
  times it lost 2, 3, 4 and 5 or more in a row;
- each period, newest first: rule, first and last draw, draws, picks, every losing streak in the
  order it happened, the longest, the 2/3/4/5+ counts, and the streak that made it switch. The
  period in use now shows its running losing streak.

Above those, "Which rule gave the longest losing streak" shows one card per market: its longest
losing streak since rule switching started, the rule that made it (every rule, on a tie), and the
draws it ran from and to. Clicking a card opens that market below. The per-rule table is ranked
worst first (longest streak, then loss rate; unused rules last) and marks the worst rule. On equal
lengths the most recent streak is the one shown.

Skipped draws do not end a streak, the same as the switching rule. A switch recorded on a draw the
market skipped still starts the new period on that draw.

## Limits

The loss review keeps 31 days, so older periods drop off. A market's first period, if no switch
began it, shows `first draw kept`: it may have started earlier.

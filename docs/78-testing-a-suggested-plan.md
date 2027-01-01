# Testing a suggested plan (extension 4.8)

**Problem:** the website showed a plan that had failed its check as an example, while the extension refused the same
plan with "no eligible suggestion yet". It did not say why, and the member could not decide.

**Now** "Test this plan" in the extension, and "Test latest plans" on the Automation page, show the same plan as the
website with a verdict for each game:

- **Newest draws:** the check the website already makes, on the newest 30% of the chosen draws.
- **Older draws:** up to seven days of draws from before the last seven days, the same ones for every plan, played with the plan's
  stakes and step limit (`plan-test.js`). The plan's own draws are not used for this: its step limit comes from their
  worst run, so on them it can hardly fail. Running out of steps keeps the loss and starts again after a win.
- **Good** needs both: it passed the check, and it ended up on the older draws. Anything else is **Not good**, with the
  reason. If the older draws cannot be read, the plan counts as not tested and not good.

A plan that is not good can be saved after ticking "I have seen the test. Use this plan anyway." The server checks
this too. A tested plan can be saved for 30 draws after its test. The worker reads the older draws from the website's
`/public-time-history` and keeps them for ten minutes.

"Update the rules after a recovery win" only changes to a plan that passes the check. If none does, a plan saved this
way continues. Extensions before 4.8 still get only plans that pass the check, now with a clear reason when refused.

**All draws today and Last 7 days (4.9).** The extension and the Automation page offer the same longer choices as
Strategy suggestions. Today is the bot's own log, which starts again at midnight. Seven days are that log joined to
the draws the website keeps; the bot reads 15 days so the plan can still be tested on the week before. If they cannot
be read, a seven-day plan is refused and the other choices still work.

**Safest first (4.9).** "Show safest plans first" tests every game and draw choice with the member's stake and lists
them by safety: the furthest the money fell from its best point, plus the biggest bet on one draw, smallest first.
Pressing a plan puts it in the form and tests it. A plan that is not good still needs the tick box.
The same list is on the website's Strategy suggestions page (`/public-safest-plans`, `safest-plans.js`) for five stakes,
worked out once per draw. Pressing a plan there opens it in the Game plan.

Tests: `test_plan_test.js`, `test_plan_eligibility.js`, `test_extension_plan.js`.

# Testing a suggested plan (extension 4.8)

**Problem:** the website showed a plan that had failed its check as an example, while the extension refused the same
plan with "no eligible suggestion yet". It did not say why, and the member could not decide.

**Now** "Test this plan" in the extension, and "Test latest plans" on the Automation page, show the same plan as the
website with a verdict for each game:

- **Newest draws:** the check the website already makes, on the newest 30% of the chosen draws.
- **Older draws:** up to seven days of draws from before the ones the plan was made from, played with the plan's
  stakes and step limit (`plan-test.js`). The plan's own draws are not used for this: its step limit comes from their
  worst run, so on them it can hardly fail. Running out of steps keeps the loss and starts again after a win.
- **Good** needs both: it passed the check, and it ended up on the older draws. Anything else is **Not good**, with the
  reason. If the older draws cannot be read, the plan counts as not tested and not good.

A plan that is not good can be saved after ticking "I have seen the test. Use this plan anyway." The server checks
this too. A tested plan can be saved for 30 draws after its test. The worker reads the older draws from the website's
`/public-time-history` and keeps them for ten minutes.

"Update the rules after a recovery win" only changes to a plan that passes the check. If none does, a plan saved this
way continues. Extensions before 4.8 still get only plans that pass the check, now with a clear reason when refused.

Tests: `test_plan_test.js`, `test_plan_eligibility.js`, `test_extension_plan.js`.

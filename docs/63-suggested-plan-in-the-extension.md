# Suggested plan in the extension (4.0)

**Problem:** a plan saved in the extension was stored, but the bot only followed plans under website control. It
bet with the ordinary rules instead. Save settings, pressed after saving a plan, also deleted the plan.

**Now:**

- A saved plan runs under extension control as well. Each game follows its own rules: base stake, losses to
  wait for, played losses before a pause, steps and recovery.
- While a plan is in use it alone decides when to bet and the stake. Follow wins, Follow losses, the auto tip,
  Pause at the usual losses, AI Optimize entry, ticked logics and chosen logics are left out, under website
  control too. They are kept and apply again once the plan is replaced.
- Stop loss, take profit, the daily loss limit, the circuit breaker and shadow mode still apply. A plan with
  "Only warn at the risk amount" ignores stop loss, take profit and the step limit, as before.
- Old steps left from manual bets no longer stop a plan. It counts its own.
- Opening the betting page sends the extension's stored settings. They no longer change a plan in use.
- The first press of Save settings only warns that it removes the plan. The second press removes it.

**Plans saved before this version** do not start by themselves. The bot had counted the losses of ordinary bets
against them, so the first stake could have been far too large. Start asks for the plan to be saved again.

Tests: `test_extension_plan.js`.

# Rainbow's Last win skips after 49 (extension 4.7)

When ball 49 comes out in a draw, Rainbow's **Last win** logic makes no pick for the next draw. It skips whether or not
that draw had a winning colour. Other Rainbow logics and Winning Color's own Last win are not changed.

- The rule is in `adaptive-rules.js` (`skips49`), so the live prediction, the logic records, the daily streaks and
  a member playing Last win in the extension all follow it. Draws already recorded keep their old picks.
- A skipped draw is not a win or a loss. It does not end a losing streak or move the stake to another step.
- "Skipped because of 49" shows on the predictions page, the free trial, the live draws, the owner's logic board,
  the AI assistant, the Telegram message and the extension's overlay.

Draws are random: skipping changes how many draws are played, not the chance of winning.

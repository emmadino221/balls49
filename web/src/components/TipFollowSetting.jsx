import React, { useEffect, useState } from 'react';
import { apiRequest } from '../auth.js';

// Follow the auto tip: Off, Chosen games, All games (best one), WAIT draws only, or PLAY and WAIT draws. With it on, each enabled game
// shows how long a bad losing run gets, and warns when its max steps would stop before that.
const GAMES = [['betzero', 'BetZero'], ['bet49', 'Bet49'], ['rainbow', 'Rainbow'], ['hilo', 'High / Low'], ['totalColor', 'Total Color 3-way'], ['totalColor1', 'Winning Color']];
const MODES = [
  ['off', 'Off', 'Bet the way your other settings say.'],
  ['chosen', 'Chosen games', 'Each game you tick bets only when its own tip says PLAY.'],
  ['all', 'All games (best one)', 'Each draw, only the ticked game with the strongest PLAY bets. One bet at most.'],
  ['wait', 'WAIT draws only', 'Each game you tick bets only when its own tip says WAIT.'],
  ['both', 'PLAY and WAIT draws', 'Each game you tick bets whether its own tip says PLAY or WAIT, so on every draw that has a tip.']
];
const naira = n => `₦${Math.round(n).toLocaleString('en-NG')}`;

export default function TipFollowSetting({ draft, onChange, onPause }) {
  const mode = draft.tipFollow || 'off';
  const [runs, setRuns] = useState(null);
  useEffect(() => {
    if (mode === 'off' || runs) return;
    apiRequest('/account/loss-runs').then(result => setRuns(result.markets || {})).catch(() => setRuns({}));
  }, [mode, runs]);

  const notes = mode === 'off' || !runs ? [] : GAMES.filter(([id]) => draft.enabledGames?.[id] && runs[id]).map(([id, label]) => {
    const run = runs[id], steps = Number(draft.gameSteps?.[id]) || 0, base = Number(draft.stakes?.[id]) || 0;
    const short = steps > 0 && steps < run.bad;
    const money = run.cost100 === null ? ' At that length the stakes go past the ₦50,000 limit.'
      : base > 0 ? ` That run costs about ${naira(run.cost100 * base / 100)} at your ${naira(base)} stake.` : '';
    return { id, short, text: `${label}: be ready for up to ${run.bad} losses in a row (worst seen ${run.worst}).${short ? ` Your max steps is ${steps}, so it may stop before a normal bad run ends.` : ''}${money}` };
  });
  const usual = !runs ? [] : GAMES.filter(([id]) => draft.enabledGames?.[id] && runs[id]?.usual && !draft.logicPlay?.[id]).map(([id, label]) => `${label} ${runs[id].usual} ${runs[id].usual === 1 ? 'loss' : 'losses'}`);
  const clash = mode !== 'off' && (Object.values(draft.optimizerGate || {}).some(v => v === true) || Object.values(draft.gapEntry || {}).some(v => v?.enabled));

  return <section className="content-card automation-tip-follow">
    <fieldset>
      <legend><span aria-hidden="true">🤖</span> Follow the auto tip</legend>
      {MODES.map(([id, label, help]) => <label key={id} className="automation-check">
        <input type="radio" name="tip-follow" value={id} checked={mode === id} onChange={() => onChange(id)} />
        <span><strong>{label}</strong> – {help}</span>
      </label>)}
    </fieldset>
    {mode !== 'off' && <>
      <label className="automation-check"><input type="checkbox" checked={draft.tipPause === true} onChange={event => onPause(event.target.checked)} />
        <span><strong>Pause at the usual losses</strong> – when a game's prediction loses its usual number in a row, that game stops betting until the prediction wins. It then carries on from the same step.</span></label>
      {draft.tipPause === true && usual.length > 0 && <p className="automation-help">Pauses after: <strong>{usual.join(' · ')}</strong> in a row. These follow the results, so they can change.</p>}
      {draft.tipPause === true && <p className="automation-help">The winning draw it waits for is not bet, so the money already lost is still to be won back. Pausing means fewer bets, not a better win rate.</p>}
      <p className="automation-help">The tip is the same one the chat shows each draw. On a {mode === 'both' ? 'draw without a tip' : mode === 'wait' ? 'PLAY draw' : 'WAIT draw'} the game places no bet and its step stays where it is. Stop-loss, max steps, the daily loss limit and the owner pause still apply.</p>
      <p className="automation-help">The BetZero Single Number Rollover follows its own BetZero Single tip ({mode === 'both' ? 'PLAY and WAIT' : mode === 'wait' ? 'WAIT' : 'PLAY'} draws). It starts a run only on such a draw. Inside a run, a skipped draw places no bet, keeps the stake and still counts toward the run.</p>
      <p className="automation-warning">{mode === 'both' ? 'This bets almost every draw' : 'This bets less often'}, not with better odds: on 1,497 past draws, PLAY draws won about as often as all draws, so WAIT draws do too. See how both sides are doing on <a href="record.html">Our Record</a>. Try it on a Demo account first.</p>
    </>}
    {clash && <p className="automation-warning" role="alert">Untick AI Optimize entry and turn off gap playing windows on every game. They also decide when to bet, so they can't be used with this.</p>}
    {notes.map(note => <p key={note.id} className={note.short ? 'automation-warning' : 'automation-help'}>📉 {note.text}</p>)}
  </section>;
}

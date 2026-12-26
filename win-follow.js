'use strict';
// Follow wins (extension 3.5): a game starts betting only after its prediction has won a chosen number
// of draws in a row, and stops again once it has lost a chosen number in a row (1 unless changed).
// Saved as config.winFollow = { u4: { on, wins, losses }, ... } with the worker's automation keys.
// While it waits nothing is bet and the step is kept, so recovery carries on after the next wins.
// Follow losses (extension 3.6) is the same the other way round: config.lossFollow = { u4: { on, losses,
// wins }, ... } starts after that many losses in a row and stops after that many wins in a row.
// Draws are random: wins or losses in a row do not make the next one likelier. This bets less often, not with
// better odds.
const { KEY_MARKET } = require('./tip-follow');
const MAX = 50;
const whole = (value, otherwise) => { const n = Number(value); return Number.isSafeInteger(n) && n >= 1 ? Math.min(MAX, n) : otherwise; };

function normalize(input) {
    return Object.fromEntries(Object.keys(KEY_MARKET).map(key => {
        const v = input?.[key];
        return [key, { on: v?.on === true, wins: whole(v?.wins, 1), losses: whole(v?.losses, 1) }];
    }));
}

// Settled 'WIN' / 'LOSS' results before this draw, newest first, whether or not they were bet.
function* fromLog(log, market, drawId) {
    for (const record of log || []) if (Number(record?.drawId) < Number(drawId)) yield record.result?.[market];
}
// The same for a game playing one chosen logic: that logic's own results (logic-tracker.js state).
function* fromLogic(state, market, rule, drawId) {
    const at = (state?.keys || []).indexOf(`${market}:${rule}`), rows = state?.draws || [];
    for (let i = rows.length - 1; at >= 0 && i >= 0; i--) if (rows[i][0] < Number(drawId) && rows[i][2] !== null) yield { W: 'WIN', L: 'LOSS' }[rows[i][2][at]];
}

// Null while the game may bet, else { won, wins }: its wins in a row so far and the number it waits for.
// Going back from the newest result, whichever full run comes first decides: the wins that start
// betting, or the losses that stop it. Draws without a result neither count nor end a run.
function waiting(setting, results) {
    if (setting?.on !== true) return null;
    const { wins, losses } = setting;
    let last = null, run = 0, won = null;
    for (const outcome of results) {
        if (outcome !== 'WIN' && outcome !== 'LOSS') continue;
        if (outcome === last) run++;
        else { if (last) won ??= last === 'WIN' ? run : 0; last = outcome; run = 1; }
        if (outcome === 'WIN' && run >= wins) return null;
        if (outcome === 'LOSS' && run >= losses) break;
    }
    return { won: won ?? (last === 'WIN' ? run : 0), wins };
}

// Follow losses: null while the game may bet, else { lost, losses }.
function* swapped(results) { for (const x of results) yield x === 'WIN' ? 'LOSS' : x === 'LOSS' ? 'WIN' : x; }
function waitingLosses(setting, results) {
    const wait = setting?.on === true ? waiting({ on: true, wins: setting.losses, losses: setting.wins }, swapped(results)) : null;
    return wait && { lost: wait.won, losses: wait.wins };
}
// A game uses one of the two; saving both on the same game is refused.
const wait = (wins, losses, results) => wins?.on === true ? waiting(wins, results) : waitingLosses(losses, results);
const both = (winFollow, lossFollow) => Object.keys(KEY_MARKET).some(key => winFollow?.[key]?.on === true && lossFollow?.[key]?.on === true);
const anyOn = follow => Object.values(follow || {}).some(v => v?.on === true);

// A Sniper that starts at a later step than Follow wins ever plays: the game would never bet.
function neverBets(winFollow, sniperSettings) {
    const all = normalize(winFollow);
    return Object.keys(all).some(key => {
        const sniper = sniperSettings?.[KEY_MARKET[key]];
        return all[key].on && sniper?.enabled === true && Number(sniper.resetLosses) >= 1 && Number(sniper.step) > all[key].losses;
    });
}

module.exports = { MAX, normalize, fromLog, fromLogic, waiting, waitingLosses, wait, both, anyOn, neverBets };

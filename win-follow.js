'use strict';
// Follow wins (extension 3.5): a game starts betting only after its prediction has won a chosen number
// of draws in a row, and stops again once it has lost a chosen number in a row (1 unless changed).
// Saved as config.winFollow = { u4: { on, wins, losses }, ... } with the worker's automation keys.
// While it waits nothing is bet and the step is kept, so recovery carries on after the next wins.
// Follow losses (extension 3.6) is the same the other way round: config.lossFollow = { u4: { on, losses,
// wins, stop }, ... } starts after that many losses in a row and stops after that many wins in a row. With stop
// above 0 it also stops once it has lost that many more in a row. It then stays stopped until the prediction
// wins, however long that losing run gets, and only after that win counts new losses from zero.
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
// Follow losses also has stop: the losses it plays before it waits again, 0 = it plays until it wins.
function normalizeLosses(input) {
    const out = normalize(input);
    for (const key of Object.keys(out)) out[key].stop = whole(input?.[key]?.stop, 0);
    return out;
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

// Follow losses: null while the game may bet, else { lost, losses }, with stopped: true while it waits for
// the win that ends the losing run it stopped in.
// The wins that end its betting always leave it waiting with no losses counted, so the results since
// then, played through in order, give where it stands now. Nothing has to be saved.
function waitingLosses(setting, results) {
    if (setting?.on !== true) return null;
    const { losses, wins, stop = 0 } = setting, since = [];
    let won = 0;
    for (const outcome of results) {
        if (outcome !== 'WIN' && outcome !== 'LOSS') continue;
        since.push(outcome);
        won = outcome === 'WIN' ? won + 1 : 0;
        if (won >= wins) break;
    }
    let betting = false, stopped = false, lost = 0; won = 0;                 // lost and won: in a row, since it last started or stopped
    for (const outcome of since.reverse()) {
        if (stopped) { stopped = outcome === 'LOSS'; continue; }   // the losing run it stopped in: only a win ends it
        if (outcome === 'LOSS') { lost++; won = 0; } else { won++; lost = 0; }
        const enough = betting && stop > 0 && lost >= stop;
        if (betting ? enough || won >= wins : lost >= losses) { betting = !betting; stopped = enough; lost = won = 0; }
    }
    return betting ? null : { lost, losses, ...(stopped && { stopped }) };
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

module.exports = { MAX, normalize, normalizeLosses, fromLog, fromLogic, waiting, waitingLosses, wait, both, anyOn, neverBets };

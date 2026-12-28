'use strict';
// Pause on a losing streak warning (extension 4.1): while a game's losing streak warning is on, that game
// places no bet. It keeps its step and carries on once the warning goes off, which takes a win.
// Saved as config.warningPause. Unlike the other entry rules it also holds a suggested plan.
// The warning rests on the losses in a row alone (streak-warning.js), so the worker counts them itself.
const { warnFrom } = require('./streak-warning');
const { KEY_MARKET } = require('./tip-follow');
const { fromLogic } = require('./win-follow');
const NAMES = { u4: 'BetZero', bet49: 'Bet49', color: 'Rainbow', sum: 'High / Low', totalColor: 'Total Color 3-Way', totalColor1: 'Winning Color' };
const FROM = Object.fromEntries(Object.values(KEY_MARKET).map(market => [market, warnFrom(market)]));

// Settled results of the live prediction before this draw, newest first. As on the website, a losing
// streak never runs across missing draws.
function* live(log, market, drawId) {
    let before = null;
    for (const record of log || []) {
        const id = Number(record?.drawId);
        if (!(id < Number(drawId))) continue;
        if (before !== null && before - id > 3) return;
        before = id;
        yield record.result?.[market];
    }
}
// { lost, from } while the game is held, else null. rule: the one logic this game plays, if any.
function resting(market, { rule = null, logicState = null, log = [], drawId }) {
    const from = warnFrom(market, rule);
    let lost = 0;
    for (const outcome of rule ? fromLogic(logicState, market, rule, drawId) : live(log, market, drawId)) {
        if (outcome === 'WIN') break;
        if (outcome === 'LOSS') lost++;
    }
    return lost >= from ? { lost, from } : null;
}
// Settings that start a game only where the warning already holds it, so it could never bet.
function neverBets({ plans = null, lossFollow = {}, sniperSettings = {} }) {
    if (plans) {
        const plan = plans.find(p => p.waitLosses >= FROM[p.key]);
        return plan ? `The suggested plan starts ${plan.name} after ${plan.waitLosses} losses in a row, but its losing streak warning stops betting from ${FROM[plan.key]}, so it could never bet. Turn off the stop for the warning, leave ${plan.name} out of the plan, or preview the plan with another look back.` : null;
    }
    for (const [key, market] of Object.entries(KEY_MARKET)) {
        const follow = lossFollow?.[key], sniper = sniperSettings?.[market], from = FROM[market];
        if (follow?.on === true && Number(follow.losses) >= from) return `Follow losses starts ${NAMES[key]} after ${follow.losses} losses in a row, but its losing streak warning stops betting from ${from}, so it could never bet. Use a smaller number of losses, or turn one of them off.`;
        if (sniper?.enabled === true && Number(sniper.step) > from) return `Sniper starts ${NAMES[key]} at step ${sniper.step}, but its losing streak warning stops betting from ${from} losses in a row, so it could never bet. Turn one of them off.`;
    }
    return null;
}
module.exports = { FROM, resting, neverBets };

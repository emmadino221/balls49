'use strict';
// Follow the auto tip: the automation bets a game only on draws the auto tip calls PLAY.
//  - 'off'    : bet the way the other settings say (default).
//  - 'chosen' : each enabled game bets only when its own tip says PLAY.
//  - 'all'    : each draw, only the enabled game with the strongest PLAY bets (one bet at most).
//  - 'wait'   : each enabled game bets only when its own tip says WAIT (the member's choice).
//  - 'both'   : each enabled game bets when its own tip says PLAY or WAIT, so on every draw that has a tip.
//               Unlike 'off', Pause at the usual losses works with it.
// The tip is worked out once, when the draw's prediction is made, from earlier draws only, and
// kept with the draw's record. The chat's auto tip and the automation read that same saved call.
// Pause at the usual losses (config.tipPause): a game whose prediction has lost its usual number in a
// row places no bet until that prediction wins. Its step is kept, and the count then starts again.
// A check on 1,497 past draws found no better win rate on PLAY draws: this bets less often, not
// with better odds.
const { usualLosses } = require('./assistant-insights');
const MODES = ['off', 'chosen', 'all', 'wait', 'both'];
const KEY_MARKET = { u4: 'betzero', bet49: 'bet49', color: 'rainbow', sum: 'hilo', totalColor: 'totalColor', totalColor1: 'totalColor1' };
// The automation's own games, plus BetZero Single, which the BetZero Single Number Rollover bets.
const GAME_MARKETS = Object.values(KEY_MARKET);
const MARKETS = [...GAME_MARKETS, 'betzeroSingle'];

const normalizeMode = value => MODES.includes(value) ? value : 'off';
const count = (value, least) => Number.isSafeInteger(value) && value >= least;
const isOn = value => normalizeMode(value) !== 'off';

// The call for each market from the assistant's figures (assistant-insights ownCall).
function callsFor(insights) {
    const out = {};
    for (const market of MARKETS) {
        const own = insights?.markets?.[market]?.ownCall;
        if (!own) continue;
        const play = own.call === 'PLAY', m = insights.markets[market], usual = usualLosses(m);
        out[market] = { call: play ? 'PLAY' : 'WAIT', score: Number(own.score) || 0,
            why: (play ? own.reasons : own.against || []).slice(0, 2).map(text => String(text).slice(0, 160)),
            ...(usual && count(m.currentLosses, 0) ? { lost: m.currentLosses, usual } : {}) };
    }
    return out;
}

// Only well-formed calls leave the worker or are read back from a saved log.
function clean(tips) {
    if (!tips || typeof tips !== 'object' || Array.isArray(tips)) return null;
    const out = {};
    for (const market of MARKETS) {
        const tip = tips[market];
        if (!tip || !['PLAY', 'WAIT'].includes(tip.call)) continue;
        out[market] = { call: tip.call, score: Number.isFinite(Number(tip.score)) ? Number(tip.score) : 0,
            why: Array.isArray(tip.why) ? tip.why.slice(0, 2).map(text => String(text).slice(0, 160)) : [],
            ...(count(tip.lost, 0) && count(tip.usual, 1) ? { lost: tip.lost, usual: tip.usual } : {}) };
    }
    return Object.keys(out).length ? out : null;
}

// The game's losses in a row when they have reached its usual, or null while it may bet. A game
// playing one chosen logic goes by that logic's own losing run; its usual is what its record gives
// (results per win), from 50 results on. board: logicTracker.summary for this draw.
const RULE_MIN = 50;
function resting(market, tips, rule = null, board = null) {
    let lost, usual;
    if (rule) {
        const l = board?.markets?.[market]?.find(item => item.rule === rule);
        if (!l || l.bets < RULE_MIN || l.losses >= l.bets) return null;
        lost = l.run; usual = Math.max(1, Math.round(l.bets / (l.bets - l.losses)));
    } else ({ lost, usual } = tips?.[market] || {});
    return count(lost, 1) && count(usual, 1) && lost >= usual ? { lost, usual } : null;
}

// The games that bet this draw. `active` lists the enabled games that have a pick this draw.
// null means no filter (mode off). With no saved tips nothing bets.
function plays(mode, tips, active) {
    mode = normalizeMode(mode);
    if (mode === 'off') return null;
    if (mode === 'both') return MARKETS.filter(market => active.includes(market) && ['PLAY', 'WAIT'].includes(tips?.[market]?.call));
    if (mode === 'wait') return MARKETS.filter(market => active.includes(market) && tips?.[market]?.call === 'WAIT');
    const playing = MARKETS.filter(market => active.includes(market) && tips?.[market]?.call === 'PLAY');
    if (mode === 'chosen') return playing;
    // All games: the strongest PLAY; a tie goes to the game listed first.
    let best = null;
    for (const market of playing) if (!best || tips[market].score > tips[best].score) best = market;
    return best ? [best] : [];
}

// BetZero Single Number Rollover: a run of its own, so it follows its own tip whatever the mode:
// PLAY draws for Chosen games and All games, WAIT draws for WAIT draws only, either for PLAY and WAIT draws.
function rolloverAllows(mode, tips) {
    mode = normalizeMode(mode);
    if (mode === 'off') return true;
    if (mode === 'both') return ['PLAY', 'WAIT'].includes(tips?.betzeroSingle?.call);
    return tips?.betzeroSingle?.call === (mode === 'wait' ? 'WAIT' : 'PLAY');
}

// Automation keys (u4, color, sum…) in place of market names.
function allows(mode, key, tips, activeKeys) {
    const chosen = plays(mode, tips, activeKeys.map(k => KEY_MARKET[k]));
    return chosen === null || chosen.includes(KEY_MARKET[key]);
}

module.exports = { MODES, KEY_MARKET, GAME_MARKETS, MARKETS, normalizeMode, isOn, callsFor, clean, resting, plays, allows, rolloverAllows };

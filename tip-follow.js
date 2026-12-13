'use strict';
// Follow the auto tip: the automation bets a game only on draws the auto tip calls PLAY.
//  - 'off'    : bet the way the other settings say (default).
//  - 'chosen' : each enabled game bets only when its own tip says PLAY.
//  - 'all'    : each draw, only the enabled game with the strongest PLAY bets (one bet at most).
//  - 'wait'   : each enabled game bets only when its own tip says WAIT (the member's choice).
// The tip is worked out once, when the draw's prediction is made, from earlier draws only, and
// kept with the draw's record. The chat's auto tip and the automation read that same saved call.
// A check on 1,497 past draws found no better win rate on PLAY draws: this bets less often, not
// with better odds.
const MODES = ['off', 'chosen', 'all', 'wait'];
const KEY_MARKET = { u4: 'betzero', bet49: 'bet49', color: 'rainbow', sum: 'hilo', totalColor: 'totalColor', totalColor1: 'totalColor1' };
const MARKETS = Object.values(KEY_MARKET);

const normalizeMode = value => MODES.includes(value) ? value : 'off';
const isOn = value => normalizeMode(value) !== 'off';

// The call for each market from the assistant's figures (assistant-insights ownCall).
function callsFor(insights) {
    const out = {};
    for (const market of MARKETS) {
        const own = insights?.markets?.[market]?.ownCall;
        if (!own) continue;
        const play = own.call === 'PLAY';
        out[market] = { call: play ? 'PLAY' : 'WAIT', score: Number(own.score) || 0,
            why: (play ? own.reasons : own.against || []).slice(0, 2).map(text => String(text).slice(0, 160)) };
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
            why: Array.isArray(tip.why) ? tip.why.slice(0, 2).map(text => String(text).slice(0, 160)) : [] };
    }
    return Object.keys(out).length ? out : null;
}

// The games that bet this draw. `active` lists the enabled games that have a pick this draw.
// null means no filter (mode off). With no saved tips nothing bets.
function plays(mode, tips, active) {
    mode = normalizeMode(mode);
    if (mode === 'off') return null;
    if (mode === 'wait') return MARKETS.filter(market => active.includes(market) && tips?.[market]?.call === 'WAIT');
    const playing = MARKETS.filter(market => active.includes(market) && tips?.[market]?.call === 'PLAY');
    if (mode === 'chosen') return playing;
    // All games: the strongest PLAY; a tie goes to the game listed first.
    let best = null;
    for (const market of playing) if (!best || tips[market].score > tips[best].score) best = market;
    return best ? [best] : [];
}

// Automation keys (u4, color, sum…) in place of market names.
function allows(mode, key, tips, activeKeys) {
    const chosen = plays(mode, tips, activeKeys.map(k => KEY_MARKET[k]));
    return chosen === null || chosen.includes(KEY_MARKET[key]);
}

module.exports = { MODES, KEY_MARKET, MARKETS, normalizeMode, isOn, callsFor, clean, plays, allows };

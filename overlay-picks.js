'use strict';
// The extension's overlay (3.8) shows each game's pick for the draw, and whether it is really bet.
// One row per game this session has on: { market, name, pick, betting }.
//  pick    : { numbers }, { colours, not } or { side } as the assistant shows it, null = no pick this draw.
//  skip    : '49' when Rainbow's Last win skips because ball 49 came out in the last draw.
//  betting : a bet on this draw is queued or placed; false while a rule holds the game or it is stopped.
const { KEY_MARKET } = require('./tip-follow');
const { pickParts } = require('./ai-assistant');
const NAMES = { u4: 'BetZero', bet49: 'Bet49', color: 'Rainbow', sum: 'High / Low', totalColor: 'Total Color 3-Way', totalColor1: 'Winning Color' };
const STAKES = { u4: 'stake', bet49: 'bet49Stake', color: 'colorStake', sum: 'sumStake', totalColor: 'tcStake', totalColor1: 'tc1Stake' };

// picks: the draw's picks as this session plays them (bot.js publicLivePicks).
function overlayPicks(session, drawId, picks, rolloverOn = false) {
    if (drawId === undefined || drawId === null || !picks) return null;
    const id = String(drawId), queued = String(session.pendingBetPayload?.drawId) === id ? session.pendingBetPayload : null;
    const placed = String(session.lastBetDrawId) === id ? session.lastBetDetails : null;
    const games = Object.entries(KEY_MARKET).filter(([key]) => session.config.enabledGames?.[key]).map(([key, market]) => ({
        market, name: NAMES[key], pick: pickParts(market, picks[market]), ...(market === 'rainbow' && picks.rainbowSkip && { skip: picks.rainbowSkip }),
        betting: Number(queued?.[STAKES[key]]) > 0 || placed?.games?.includes(key) === true
    }));
    if (rolloverOn) games.push({ market: 'betzeroSingle', name: 'BetZero Single', pick: pickParts('betzeroSingle', picks.betzeroSingle),
        betting: Number(queued?.rolloverStake) > 0 || Boolean(placed?.rollover) });
    return games.length ? { drawId: id, games } : null;
}

module.exports = { overlayPicks };

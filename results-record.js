'use strict';
// The public "Our record" page for 49ja: how the auto tip's PLAY and WAIT calls did on settled draws.
// Each draw's call was worked out before the draw from earlier draws only and saved with it, so
// this is a forward record, not a backtest. Every win rate is set against luck: what random picks
// of the same kind would win on the same draws (luck-baseline). Losing results are counted the
// same as winning ones; nothing is left out.
const { luckChances } = require('./luck-baseline');
const { zScore } = require('./prediction-optimizer');
const tipFollow = require('./tip-follow');

const NAMES = { betzero: 'BetZero', bet49: 'Bet49', betzeroSingle: 'BetZero Single', rainbow: 'Rainbow', hilo: 'High / Low', totalColor: 'Total Color 3-way', totalColor1: 'Winning Color' };
const DAY = 86400000;
const MIN_DRAWS = 30;   // fewer PLAY draws than this are too few to judge
const Z_LIMIT = 1.96;   // about 1 chance in 20 of happening by luck

const round = (value, places = 3) => value === null || !Number.isFinite(value) ? null : Number(value.toFixed(places));
const recordTime = record => Date.parse(record?.timestamp || record?.drawDate || '');

// Losses in a row, in draw order: the longest run and the one still going at the newest result.
function losingRuns(rows) {
    let worst = 0, now = 0;
    for (const row of [...rows].sort((a, b) => a.time - b.time)) { now = row.win ? 0 : now + 1; worst = Math.max(worst, now); }
    return { worstLosingRun: worst, losingRunNow: now };
}

function side(rows) {
    const s = zScore(rows);
    return { ...losingRuns(rows), draws: s.n, wins: s.wins, winRate: s.n ? round(s.wins / s.n) : null,
        luckRate: s.n ? round(s.expected / s.n) : null, z: s.n ? round(s.z, 2) : null };
}

function verdict(play) {
    if (play.draws < MIN_DRAWS) return { key: 'few', text: 'Too few PLAY draws to judge yet' };
    if (play.z >= Z_LIMIT) return { key: 'above', text: 'PLAY draws beat luck' };
    if (play.z <= -Z_LIMIT) return { key: 'below', text: 'PLAY draws did worse than luck' };
    return { key: 'same', text: 'PLAY draws are about the same as luck' };
}

// history: prediction records, any order. One window of `days` days ending at `now`.
function tipRecord(history, now = Date.now(), days = 30) {
    const since = now - days * DAY;
    const rows = Object.fromEntries(tipFollow.MARKETS.map(m => [m, { PLAY: [], WAIT: [] }]));
    const seen = new Set();
    let first = null, last = null, draws = 0;
    for (const record of history || []) {
        const time = recordTime(record), id = String(record?.drawId);
        if (!(time >= since) || time > now || seen.has(id) || !record.result || typeof record.result !== 'object') continue;
        const tips = tipFollow.clean(record.tip);
        if (!tips) continue;
        seen.add(id);
        let chances = null, counted = false;
        for (const market of tipFollow.MARKETS) {
            const call = tips[market]?.call, outcome = record.result[market];
            if (!call || (outcome !== 'WIN' && outcome !== 'LOSS')) continue;
            chances = chances || luckChances(record);
            if (!(chances[market] > 0 && chances[market] < 1)) continue;
            rows[market][call].push({ win: outcome === 'WIN', chance: chances[market], time });
            counted = true;
        }
        if (counted) { draws += 1; first = first === null ? time : Math.min(first, time); last = last === null ? time : Math.max(last, time); }
    }
    const markets = tipFollow.MARKETS.map(market => {
        const play = side(rows[market].PLAY), wait = side(rows[market].WAIT);
        return { market, name: NAMES[market], play, wait, verdict: verdict(play) };
    });
    return { days, draws, from: first ? new Date(first).toISOString() : null, to: last ? new Date(last).toISOString() : null, markets };
}

module.exports = { tipRecord, NAMES, MIN_DRAWS, Z_LIMIT };

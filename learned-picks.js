'use strict';
// The learning predictions (color-memory.js) as a logic: every game can play what the record of past draws picks. The bot makes the picks, so the live prediction, the extension, the owner page and the
// practice record on the website all have the same ones. It is only ever chosen: automatic never switches to it.
// Highest is BetZero's second practice prediction: the four highest percentages of the last draw's six numbers.
const LEARNED = 'LEARNED', HIGHEST = 'LEARNED_HIGHEST', MARKETS = ['betzero', 'rainbow', 'totalColor', 'betzeroSingle', 'bet49', 'totalColor1', 'hilo'];
const SIZE = { betzero: 4, betzeroSingle: 1, bet49: 1 };   // the games that pick numbers
// Each logic with its game in color-memory.js, where its picks are made and recorded.
const LOGICS = [...MARKETS.map(market => ({ market, rule: LEARNED, game: market })), { market: 'betzero', rule: HIGHEST, game: 'betzeroRepeat' }];
const isLearned = rule => rule === LEARNED || rule === HIGHEST;
const gameOf = (market, rule) => LOGICS.find(l => l.market === market && l.rule === rule)?.game;
const COLOURS = ['red', 'blue', 'green'];
const nigeriaDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', day: '2-digit', month: 'short', year: 'numeric' });
// '29-DEC-2026', as the game writes it.
function dayOf(timestamp) {
    const time = Date.parse(timestamp ?? '');
    if (!Number.isFinite(time)) return null;
    const p = Object.fromEntries(nigeriaDay.formatToParts(time).map(x => [x.type, x.value]));
    return `${p.day}-${p.month.slice(0, 3).toUpperCase()}-${p.year}`;
}
// The bot's finished draws the memory does not have yet. archive: [[drawId, balls]]; draws: the collector's, with their time.
function newRecords(archive, draws, lastId) {
    const at = new Map((draws || []).map(d => [Number(d?.id), d.timestamp]));
    return (archive || []).filter(([id]) => id > lastId).map(([id, balls]) => ({ drawId: id, drawDate: dayOf(at.get(id)), result: { balls } }));
}

// A practice pick is saved as text; a logic's pick is a list of numbers, a colour, a side, or the colours it plays.
// Total Color saves the result it leaves out: two colours also play "no winning colour", three do not.
function toPick(market, saved) {
    if (SIZE[market]) return saved.split(',').map(Number);
    return market === 'totalColor' ? COLOURS.filter(c => c !== saved) : saved;
}
function fromPick(market, pick) {
    if (SIZE[market]) return Array.isArray(pick) && pick.length === SIZE[market] && new Set(pick).size === pick.length && pick.every(n => Number.isInteger(n) && n >= 1 && n <= 49)
        ? [...pick].sort((a, b) => a - b).join(',') : null;
    if (market === 'hilo') return ['HIGH', 'LOW'].includes(pick) ? pick : null;
    if (market === 'rainbow' || market === 'totalColor1') return COLOURS.includes(pick) ? pick : null;
    if (!Array.isArray(pick) || new Set(pick).size !== pick.length || !pick.every(c => COLOURS.includes(c))) return null;
    return pick.length === 3 ? 'black' : pick.length === 2 ? COLOURS.find(c => !pick.includes(c)) : null;
}

// The bot's picks for a draw: { drawId, betzero, rainbow, ... } by game in color-memory.js, null where there is none.
function picksFor(memory, drawId) {
    const out = { drawId: Number(drawId) };
    for (const { market, game } of LOGICS) { const next = memory.practice(game).next; out[game] = next && Number(next.drawId) === out.drawId ? toPick(market, next.color) : null; }
    return out;
}
// The website takes over the bot's picks for the next draw from the logic board it is sent.
function adopt(memory, board) {
    for (const { market, rule, game } of LOGICS) {
        const logic = board?.markets?.[market]?.find?.(l => l?.rule === rule), saved = logic && fromPick(market, logic.pick);
        if (saved) memory.adopt(game, Number(board.drawId), saved);
    }
}
module.exports = { LEARNED, HIGHEST, MARKETS, LOGICS, isLearned, gameOf, dayOf, newRecords, toPick, fromPick, picksFor, adopt };

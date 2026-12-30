'use strict';
// Play only the logics you tick: for each game the member ticks the prediction logics (the rules in
// adaptive-rules.js, such as Cold or Hot) they want to bet on. On a draw whose pick came from a logic
// that is not ticked, the game places no bet and its step is held, as with the other entry filters.
// Saved as { market: [rules] }. A market that is missing plays every logic (the default, and what
// older extensions send). An empty list plays none.
// This chooses which picks to bet on. It does not make a pick more likely to win.
const { RULES, DEFAULT, tag } = require('./adaptive-rules');
const { LEARNED, HIGHEST } = require('./learned-picks');
const KEY_MARKET = { u4: 'betzero', bet49: 'bet49', color: 'rainbow', sum: 'hilo', totalColor: 'totalColor', totalColor1: 'totalColor1' };
const MARKETS = Object.values(KEY_MARKET);

// Only known rules of known markets are kept. A market with every rule ticked is left out.
function normalize(value) {
    const out = {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
    for (const market of MARKETS) {
        if (!Array.isArray(value[market])) continue;
        const ticked = RULES[market].filter(rule => value[market].includes(rule));
        if (ticked.length < RULES[market].length) out[market] = ticked;
    }
    return out;
}

// An older extension does not know the logics added since: Learning came with version 2 (4.2; before it none was sent),
// Highest with version 3 (4.3), and Learning for Bet49, Winning Color and High / Low with version 4 (4.4). A game with all the logics it knows ticked plays every logic.
const LATE = ['bet49', 'totalColor1', 'hilo'];
const addedIn = (market, rule) => rule === HIGHEST ? 3 : rule !== LEARNED ? 1 : LATE.includes(market) ? 4 : 2;
function fromExtension(value, version) {
    const known = Number(version) || 1;
    if (known >= 4 || !value || typeof value !== 'object' || Array.isArray(value)) return normalize(value);
    const full = market => Array.isArray(value[market]) && RULES[market].every(r => addedIn(market, r) > known || value[market].includes(r));
    return normalize(Object.fromEntries(Object.entries(value).filter(([market]) => !(MARKETS.includes(market) && full(market)))));
}

// The logic behind a market's pick. With no rules saved on the prediction the picks used the defaults.
const ruleOf = (pred, key) => pred?.adaptive?.rules?.[KEY_MARKET[key]] || DEFAULT[KEY_MARKET[key]];

function allows(filter, key, pred) {
    const ticked = normalize(filter)[KEY_MARKET[key]];
    return !ticked || ticked.includes(ruleOf(pred, key));
}

// "now Hot, you ticked Cold or Repeat"
function describe(filter, key, pred) {
    const ticked = normalize(filter)[KEY_MARKET[key]] || RULES[KEY_MARKET[key]];
    const name = rule => tag(rule)?.short || rule;
    return `now ${name(ruleOf(pred, key))}, ${ticked.length ? `you ticked ${ticked.map(name).join(' or ')}` : 'you ticked none'}`;
}

module.exports = { KEY_MARKET, MARKETS, normalize, fromExtension, allows, describe };

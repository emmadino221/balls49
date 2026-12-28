'use strict';
// The owner can lock a market's live prediction to one logic (rule). It then keeps that logic, whatever its
// losing run, until the owner chooses another one or puts it back to automatic (adaptive-rules.js switches it).
// The worker saves live_logic.json: { market: { rule, at } }. A market left out is automatic.
const { RULES, MARKETS, tag } = require('./adaptive-rules');

function clean(value) {
    const out = {};
    for (const market of MARKETS) {
        const lock = value?.[market];
        if (RULES[market].includes(lock?.rule)) out[market] = { rule: lock.rule, at: Number.isSafeInteger(lock.at) ? lock.at : null };
    }
    return out;
}
// The locks after one change. rule null: back to automatic. Throws on an unknown market or logic.
function set(locks, market, rule, now = Date.now()) {
    if (!MARKETS.includes(market) || (rule !== null && !RULES[market].includes(rule))) throw new Error('Choose a prediction and one of its logics.');
    const next = clean(locks);
    if (rule === null) delete next[market];
    else if (next[market]?.rule !== rule) next[market] = { rule, at: now };
    return next;
}
const rulesOf = locks => Object.fromEntries(Object.entries(clean(locks)).map(([market, lock]) => [market, lock.rule]));
// For the owner page. using: { market: rule } behind the current prediction.
function view(locks, using = {}) {
    const now = clean(locks);
    return { markets: Object.fromEntries(MARKETS.map(market => [market, {
        locked: now[market]?.rule || null, at: now[market]?.at || null, using: tag(using?.[market]) ? using[market] : null,
        logics: RULES[market].map(rule => { const t = tag(rule); return { rule, short: t.short, long: t.long }; }) }])) };
}
module.exports = { clean, set, rulesOf, view };

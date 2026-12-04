'use strict';
// Free trial: one market per account per draw. The first market an account asks for inside the
// reveal window is the one it keeps for that draw; guests must sign in. Kept in memory for the
// last few draws only (a restart forgets the current draw's choice, which is harmless).
function createTrialMarkets(keepDraws = 20) {
    const draws = new Map();             // drawId -> Map(email -> market)
    // null when the pick may be shown, otherwise why not: { signIn: true } or { market: held }.
    function claim(email, drawId, market) {
        if (!email) return { signIn: true };
        const id = String(drawId);
        let held = draws.get(id);
        if (!held) {
            held = new Map();
            draws.set(id, held);
            while (draws.size > keepDraws) draws.delete(draws.keys().next().value);
        }
        const key = String(email).toLowerCase();
        if (!held.has(key)) held.set(key, market);
        return held.get(key) === market ? null : { market: held.get(key) };
    }
    return { claim };
}

module.exports = { createTrialMarkets };

'use strict';
// The safest-first list of plans for the public Strategy suggestions page. Ranking tests every plan on a week of
// draws, so it is worked out once per draw for each of a few stakes, and one stake at a time.
const STAKES = [50, 100, 200, 500, 1000];

function createSafestPlans({ rank, records, older, revision }) {
    const kept = new Map();
    let queue = Promise.resolve();
    return { read(wanted) {
        const base = STAKES.includes(Number(wanted)) ? Number(wanted) : 100, now = revision();
        const saved = kept.get(base);
        if (saved?.revision === now) return saved.answer;
        const answer = queue.then(async () => ({ base, ...await rank({ games: [], capitalMode: false, base, riskLevel: 'off', bet49ProfitMode: 'fixed' }, records(), older()) }));
        const entry = { revision: now, answer };
        kept.set(base, entry);
        // A failed answer is not kept, so the next visitor tries again.
        queue = answer.catch(() => { if (kept.get(base) === entry) kept.delete(base); });
        return answer;
    } };
}

module.exports = { createSafestPlans, STAKES };

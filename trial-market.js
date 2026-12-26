'use strict';
// 49ja free trial: signed-in accounts only, one market per draw, and LIMIT picks every HOURS hours.
// The time starts with the first pick; all of them come back together when it ends. Saved in the
// site database, so neither a page refresh nor a restart gives the picks back.
const LIMIT = 5, HOURS = 3, WINDOW_MS = HOURS * 3600000;

function createTrialMarkets(db, clock = Date.now) {
    // picks: [{ d: drawId, m: market, n: 1 when it counts, 0 while that market had no pick }]
    db.exec(`CREATE TABLE IF NOT EXISTS site_trial_picks (
        email TEXT PRIMARY KEY, started_at INTEGER NOT NULL, picks TEXT NOT NULL
    )`);
    const read = db.prepare('SELECT started_at, picks FROM site_trial_picks WHERE email = ?');
    const save = db.prepare(`INSERT INTO site_trial_picks VALUES (?, ?, ?)
        ON CONFLICT(email) DO UPDATE SET started_at = excluded.started_at, picks = excluded.picks`);
    const prune = db.prepare('DELETE FROM site_trial_picks WHERE started_at <= ?');
    const keyOf = email => String(email).toLowerCase();

    function load(key) {
        const row = read.get(key);
        return row && row.started_at > clock() - WINDOW_MS ? { startedAt: row.started_at, picks: JSON.parse(row.picks) } : { startedAt: null, picks: [] };
    }
    function view({ startedAt, picks }) {
        const used = picks.filter(p => p.n).length;
        return { limit: LIMIT, hours: HOURS, left: Math.max(0, LIMIT - used), resetsAt: used ? startedAt + WINDOW_MS : null };
    }
    // What the page shows before a pick is asked for: { signIn: true } for guests, else the picks left.
    const status = email => email ? view(load(keyOf(email))) : { signIn: true };

    // Asks for this draw's pick. `active` is false when the market has no pick this draw, which costs nothing.
    // The answer has show: true when the pick may be shown, or market: the one already chosen for this draw.
    function claim(email, drawId, market, active) {
        if (!email) return { signIn: true };
        const key = keyOf(email), id = String(drawId), state = load(key);
        const held = state.picks.find(p => p.d === id);
        if (held && held.m !== market) return { ...view(state), show: false, market: held.m };
        if (held && (held.n || !active)) return { ...view(state), show: true };
        if (view(state).left === 0) return { ...view(state), show: false };
        // The time runs from the first pick that counts.
        if (active && !state.picks.some(p => p.n)) state.startedAt = clock();
        state.startedAt ??= clock();
        if (held) held.n = 1;
        else state.picks.push({ d: id, m: market, n: active ? 1 : 0 });
        prune.run(clock() - WINDOW_MS);
        // Draws without a pick only need remembering while they are played.
        const uncounted = state.picks.filter(p => !p.n).slice(-3);
        state.picks = state.picks.filter(p => p.n || uncounted.includes(p));
        save.run(key, state.startedAt, JSON.stringify(state.picks));
        return { ...view(state), show: true };
    }
    return { status, claim };
}

// Whether a market really has a pick in the public live picks (bot.js publicLivePicks).
function hasPick(predicted, market) {
    const pick = predicted?.[market];
    if (Array.isArray(pick)) return pick.length > 0;
    if (pick && typeof pick === 'object') return pick.status === 'ACTIVE';
    return pick !== null && pick !== undefined && pick !== '' && pick !== 'SKIP';
}

module.exports = { createTrialMarkets, hasPick, LIMIT, HOURS };

'use strict';
// Per-draw market outcomes kept for 90 days for the Time Analysis and Statistics Analysis pages. The public prediction
// history is cleared every Nigeria midnight, so on its own it could never show the last 7 or 30
// days; this table is not cleared by that reset.
const MARKETS = ['betzero', 'betzeroSingle', 'bet49', 'rainbow', 'hilo', 'totalColor', 'totalColor1'];
const KEEP_DAYS = 91;
const DAY = 86400000;
const CODE = { WIN: 'W', LOSS: 'L', SKIP: 'S' };   // anything else is stored as P (unresolved)

function createTimeHistory(db, now = () => Date.now()) {
    db.exec(`CREATE TABLE IF NOT EXISTS time_analysis_history (
        draw_id INTEGER PRIMARY KEY, draw_date TEXT NOT NULL, outcomes TEXT NOT NULL, saved_at INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS time_analysis_history_saved_idx ON time_analysis_history(saved_at);`);
    // Added later: each pick's chance of winning on random draws, one value per market ('' when skipped).
    if (!db.prepare('PRAGMA table_info(time_analysis_history)').all().some(c => c.name === 'chances'))
        db.exec('ALTER TABLE time_analysis_history ADD COLUMN chances TEXT');
    const upsert = db.prepare(`INSERT INTO time_analysis_history(draw_id, draw_date, outcomes, saved_at, chances) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(draw_id) DO UPDATE SET draw_date = excluded.draw_date, outcomes = excluded.outcomes,
        chances = COALESCE(excluded.chances, time_analysis_history.chances)`);
    const prune = db.prepare('DELETE FROM time_analysis_history WHERE saved_at < ?');
    let prunedAt = 0;

    // record: a settled history record; outcomes: { market: 'WIN' | 'LOSS' | 'SKIP' | ... };
    // chances: { market: chance the pick wins on random draws } (optional)
    function remember(record, outcomes, chances = null) {
        const id = Number(record?.drawId), date = record?.drawDate || record?.timestamp;
        if (!Number.isSafeInteger(id) || id < 1 || typeof date !== 'string' || !record?.result) return false;
        const luck = chances ? MARKETS.map(m => Number.isFinite(chances[m]) ? chances[m].toFixed(4) : '').join(',') : null;
        upsert.run(id, date, MARKETS.map(m => CODE[outcomes?.[m]] || 'P').join(''), now(), luck);
        if (now() - prunedAt > 3600000) { prunedAt = now(); prune.run(now() - KEEP_DAYS * DAY); }
        return true;
    }

    // Draws saved in the last `days` days (the page filters by draw time), newer than afterDrawId.
    function read({ days = 30, afterDrawId = 0 } = {}) {
        const span = Math.min(KEEP_DAYS, Math.max(1, Number(days) || 30));
        const rows = db.prepare(`SELECT draw_id, draw_date, outcomes, chances FROM time_analysis_history
            WHERE saved_at >= ? AND draw_id > ? ORDER BY draw_id`).all(now() - (span + 1) * DAY, Math.max(0, Number(afterDrawId) || 0));
        return { markets: MARKETS, keepDays: KEEP_DAYS - 1, rows: rows.map(r => r.chances ? [r.draw_id, r.draw_date, r.outcomes, r.chances] : [r.draw_id, r.draw_date, r.outcomes]) };
    }

    return { remember, read, MARKETS };
}

module.exports = { createTimeHistory, MARKETS };

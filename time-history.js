'use strict';
// Per-draw market outcomes kept for 30 days for the Time Analysis page. The public prediction
// history is cleared every Nigeria midnight, so on its own it could never show the last 7 or 30
// days; this table is not cleared by that reset.
const MARKETS = ['betzero', 'betzeroSingle', 'bet49', 'rainbow', 'hilo', 'totalColor', 'totalColor1'];
const KEEP_DAYS = 31;
const DAY = 86400000;
const CODE = { WIN: 'W', LOSS: 'L', SKIP: 'S' };   // anything else is stored as P (unresolved)

function createTimeHistory(db, now = () => Date.now()) {
    db.exec(`CREATE TABLE IF NOT EXISTS time_analysis_history (
        draw_id INTEGER PRIMARY KEY, draw_date TEXT NOT NULL, outcomes TEXT NOT NULL, saved_at INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS time_analysis_history_saved_idx ON time_analysis_history(saved_at);`);
    const upsert = db.prepare(`INSERT INTO time_analysis_history(draw_id, draw_date, outcomes, saved_at) VALUES (?, ?, ?, ?)
        ON CONFLICT(draw_id) DO UPDATE SET draw_date = excluded.draw_date, outcomes = excluded.outcomes`);
    const prune = db.prepare('DELETE FROM time_analysis_history WHERE saved_at < ?');
    let prunedAt = 0;

    // record: a settled history record; outcomes: { market: 'WIN' | 'LOSS' | 'SKIP' | ... }
    function remember(record, outcomes) {
        const id = Number(record?.drawId), date = record?.drawDate || record?.timestamp;
        if (!Number.isSafeInteger(id) || id < 1 || typeof date !== 'string' || !record?.result) return false;
        upsert.run(id, date, MARKETS.map(m => CODE[outcomes?.[m]] || 'P').join(''), now());
        if (now() - prunedAt > 3600000) { prunedAt = now(); prune.run(now() - KEEP_DAYS * DAY); }
        return true;
    }

    // Draws saved in the last `days` days (the page filters by draw time), newer than afterDrawId.
    function read({ days = 30, afterDrawId = 0 } = {}) {
        const span = Math.min(KEEP_DAYS, Math.max(1, Number(days) || 30));
        const rows = db.prepare(`SELECT draw_id, draw_date, outcomes FROM time_analysis_history
            WHERE saved_at >= ? AND draw_id > ? ORDER BY draw_id`).all(now() - (span + 1) * DAY, Math.max(0, Number(afterDrawId) || 0));
        return { markets: MARKETS, keepDays: KEEP_DAYS - 1, rows: rows.map(r => [r.draw_id, r.draw_date, r.outcomes]) };
    }

    return { remember, read, MARKETS };
}

module.exports = { createTimeHistory, MARKETS };

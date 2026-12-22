'use strict';
const { pickWon } = require('./football-model');

function legResult(leg, pick) {
    if (!pick) return 'PENDING';
    if (pick.outcome === 'VOID') return 'VOID';
    if (!['WIN', 'LOSS'].includes(pick.outcome) || !/^\d+ - \d+$/.test(pick.score || '')) return 'PENDING';
    const [home, away] = pick.score.split(' - ').map(Number);
    const won = pickWon(leg.outcome, home, away);
    return won === null ? 'PENDING' : won ? 'WIN' : 'LOSS';
}

function createFootballTickets(db, allPicks) {
    db.exec(`CREATE TABLE IF NOT EXISTS football_tickets (
        id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, selections_json TEXT NOT NULL, size INTEGER NOT NULL
    )`);
    // Deleted combinations are only hidden, so the same list is not published again.
    if (!db.prepare('PRAGMA table_info(football_tickets)').all().some(column => column.name === 'hidden_at')) {
        db.exec('ALTER TABLE football_tickets ADD COLUMN hidden_at INTEGER');
    }
    const view = (row, picks) => {
        const selections = JSON.parse(row.selections_json).map(leg => {
            const pick = picks.get(leg.id);
            return { ...leg, result: legResult(leg, pick), score: pick?.score || null };
        });
        const results = selections.map(s => s.result);
        const result = results.includes('LOSS') ? 'LOSS' : results.includes('PENDING') ? 'PENDING'
            : results.every(r => r === 'VOID') ? 'VOID' : 'WIN';
        return { id: row.id, createdAt: row.created_at, size: row.size, selections, result };
    };
    const pickMap = () => new Map(allPicks().map(p => [p.id, p]));
    return {
        // The newest combination of this size with a match still to start, deleted ones included.
        open(size, now) {
            return db.prepare('SELECT * FROM football_tickets WHERE size=? AND created_at>? ORDER BY created_at DESC, id').all(size, now - 8 * 86400000)
                .find(row => JSON.parse(row.selections_json).some(leg => Date.parse(leg.kickoff) > now)) || null;
        },
        latest(size, now) {
            const row = this.open(size, now);
            return row && !row.hidden_at ? view(row, pickMap()) : null;
        },
        hide(id) { return db.prepare('UPDATE football_tickets SET hidden_at=? WHERE id=? AND hidden_at IS NULL').run(Date.now(), id).changes > 0; },
        save(list) {
            db.prepare('INSERT OR IGNORE INTO football_tickets (id, created_at, selections_json, size) VALUES (?, ?, ?, ?)')
                .run(list.fingerprint, Date.now(), JSON.stringify(list.selections), list.size);
            return list.fingerprint;
        },
        history(offset = 0) {
            const picks = pickMap();
            const total = db.prepare('SELECT COUNT(*) AS n FROM football_tickets WHERE hidden_at IS NULL').get().n;
            const tickets = db.prepare('SELECT * FROM football_tickets WHERE hidden_at IS NULL ORDER BY created_at DESC, id LIMIT 20 OFFSET ?').all(offset).map(row => view(row, picks));
            return { total, tickets, offset };
        }
    };
}
module.exports = { createFootballTickets };

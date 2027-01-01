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

// Also used by basketball-service.js, with its own table and its own way to settle a pick.
// sizes: the only sizes shown in the history. Older sizes stay saved but are not shown.
function createFootballTickets(db, allPicks, { table = 'football_tickets', result: resultOf = legResult, sizes: shown = null } = {}) {
    db.exec(`CREATE TABLE IF NOT EXISTS ${table} (
        id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, selections_json TEXT NOT NULL, size INTEGER NOT NULL
    )`);
    // Deleted combinations are only hidden, so the same list is not published again.
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some(column => column.name === 'hidden_at')) {
        db.exec(`ALTER TABLE ${table} ADD COLUMN hidden_at INTEGER`);
    }
    const view = (row, picks) => {
        const selections = JSON.parse(row.selections_json).map(leg => {
            const pick = picks.get(leg.id);
            return { ...leg, result: resultOf(leg, pick), score: pick?.score || null };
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
            return db.prepare(`SELECT * FROM ${table} WHERE size=? AND created_at>? ORDER BY created_at DESC, id`).all(size, now - 8 * 86400000)
                .find(row => JSON.parse(row.selections_json).some(leg => Date.parse(leg.kickoff) > now)) || null;
        },
        latest(size, now) {
            const row = this.open(size, now);
            return row && !row.hidden_at ? view(row, pickMap()) : null;
        },
        hide(id) { return db.prepare(`UPDATE ${table} SET hidden_at=? WHERE id=? AND hidden_at IS NULL`).run(Date.now(), id).changes > 0; },
        save(list) {
            db.prepare(`INSERT OR IGNORE INTO ${table} (id, created_at, selections_json, size) VALUES (?, ?, ?, ?)`)
                .run(list.fingerprint, Date.now(), JSON.stringify(list.selections), list.size);
            return list.fingerprint;
        },
        // Finished combinations first, then the running ones. result: only those with this result. summary counts them all, by size.
        history(offset = 0, result = null) {
            const picks = pickMap(), sizes = new Map();
            const all = db.prepare(`SELECT * FROM ${table} WHERE hidden_at IS NULL ORDER BY created_at DESC, id`).all()
                .filter(row => !shown || shown.includes(row.size)).map(row => view(row, picks));
            for (const t of all) {
                if (!sizes.has(t.size)) sizes.set(t.size, { size: t.size, won: 0, lost: 0, pending: 0, void: 0 });
                sizes.get(t.size)[{ WIN: 'won', LOSS: 'lost', PENDING: 'pending', VOID: 'void' }[t.result]]++;
            }
            const list = result ? all.filter(t => t.result === result) : [...all.filter(t => t.result !== 'PENDING'), ...all.filter(t => t.result === 'PENDING')];
            return { total: list.length, tickets: list.slice(offset, offset + 20), offset, summary: [...sizes.values()].sort((a, b) => a.size - b.size) };
        }
    };
}
module.exports = { createFootballTickets };

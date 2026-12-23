'use strict';
// Messages sent from the website's Contact page. They are kept in the website database and read by the
// owner in Owner Tools; the sender's details never leave the server.
const crypto = require('crypto');
const LIMIT = 2000;   // open and answered together, so a flood cannot fill the disk
const failure = (message, status = 400) => Object.assign(new Error(message), { status });

function createSupportMessages(db) {
    db.exec(`CREATE TABLE IF NOT EXISTS site_support_messages (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, message TEXT NOT NULL,
        created_at INTEGER NOT NULL, answered_at INTEGER
    )`);
    const count = where => db.prepare(`SELECT COUNT(*) AS n FROM site_support_messages ${where}`).get().n;
    return {
        add(input, now = Date.now()) {
            const name = String(input?.name || '').trim(), message = String(input?.message || '').trim();
            const email = String(input?.email || '').trim().toLowerCase();
            if (!name || name.length > 100) throw failure('Enter your name, up to 100 characters.');
            if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) throw failure('Enter a valid email address so we can reply.');
            if (!message) throw failure('Write your message first.');
            if (message.length > 4000) throw failure('Keep your message under 4,000 characters.');
            // Pressing Send twice keeps one message.
            const same = db.prepare('SELECT id FROM site_support_messages WHERE email=? AND message=? AND created_at>?').get(email, message, now - 3600000);
            if (same) return { id: same.id, repeated: true };
            if (count('') >= LIMIT) throw failure('We cannot take new messages right now. Please try again later.', 503);
            const id = crypto.randomUUID();
            db.prepare('INSERT INTO site_support_messages VALUES (?, ?, ?, ?, ?, NULL)').run(id, name, email, message, now);
            return { id, repeated: false };
        },
        // Waiting messages first, then the newest.
        list() {
            const messages = db.prepare(`SELECT id, name, email, message, created_at AS createdAt, answered_at AS answeredAt
                FROM site_support_messages ORDER BY answered_at IS NOT NULL, created_at DESC LIMIT 200`).all();
            return { messages, waiting: count('WHERE answered_at IS NULL'), total: count('') };
        },
        change(id, action, now = Date.now()) {
            const run = { answered: () => db.prepare('UPDATE site_support_messages SET answered_at=? WHERE id=?').run(now, id),
                waiting: () => db.prepare('UPDATE site_support_messages SET answered_at=NULL WHERE id=?').run(id),
                delete: () => db.prepare('DELETE FROM site_support_messages WHERE id=?').run(id) };
            if (!Object.hasOwn(run, action)) throw failure('Choose answered, waiting or delete.');
            if (!run[action]().changes) throw failure('This message no longer exists. Refresh the list.', 404);
        },
        forget(email) { db.prepare('DELETE FROM site_support_messages WHERE email=?').run(email); }
    };
}
module.exports = { createSupportMessages, LIMIT };

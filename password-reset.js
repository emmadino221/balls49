'use strict';
// "Forgot password?" links. The secret is only ever in the email, only its hash is stored, it works
// once, and a new link replaces the previous one.
const crypto = require('crypto');
const MINUTES = 30;
const hash = text => crypto.createHash('sha256').update(text).digest('hex');

function createPasswordReset(db) {
    db.exec(`CREATE TABLE IF NOT EXISTS site_password_resets (
        email TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, expires_at INTEGER NOT NULL
    )`);
    return {
        issue(email, now = Date.now()) {
            db.prepare('DELETE FROM site_password_resets WHERE expires_at<=?').run(now);
            const token = crypto.randomBytes(32).toString('hex');
            db.prepare(`INSERT INTO site_password_resets VALUES (?, ?, ?)
                ON CONFLICT(email) DO UPDATE SET token_hash=excluded.token_hash, expires_at=excluded.expires_at`)
                .run(email, hash(token), now + MINUTES * 60000);
            return token;
        },
        // The account email this link belongs to, or null when it is wrong, used, replaced or too old.
        email(token, now = Date.now()) {
            if (!/^[a-f0-9]{64}$/.test(String(token))) return null;
            return db.prepare('SELECT email FROM site_password_resets WHERE token_hash=? AND expires_at>?').get(hash(token), now)?.email || null;
        },
        forget(email) { db.prepare('DELETE FROM site_password_resets WHERE email=?').run(email); }
    };
}
module.exports = { createPasswordReset, MINUTES };

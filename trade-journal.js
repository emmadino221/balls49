'use strict';
// Betting journal: each signed-in member keeps their own sessions (capital, base stake, highest
// martingale step, result, notes). Stored in the site database, keyed by account email, and only
// ever read or changed by that account. Members can delete one entry or their whole history.
const crypto = require('crypto');

const MARKETS = ['betzero', 'bet49', 'betzeroSingle', 'rainbow', 'totalColor', 'totalColor1', 'hilo', 'mixed', 'other'];
const MOODS = ['calm', 'confident', 'tired', 'frustrated', 'chasing'];
// Normal martingale, or accumulating profit (adds one base stake of profit per loss).
const STAKING = ['martingale', 'accumulating'];
const MAX_ENTRIES = 2000;
const MAX_AMOUNT = 1_000_000_000;
const MAX_NOTE = 1000;

const money = value => Math.round(value * 100) / 100;

// Returns { entry } or { error } with a message a member can act on.
function normalizeEntry(input, now = Date.now()) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'The journal entry is missing.' };
    const playedAt = Number(input.playedAt);
    if (!Number.isFinite(playedAt) || playedAt < Date.UTC(2020, 0, 1) || playedAt > now + 86400000) {
        return { error: 'Choose when you played (not more than a day ahead).' };
    }
    const market = String(input.market || '');
    if (!MARKETS.includes(market)) return { error: 'Choose the market you played.' };
    const amount = (key, label, { min = 0, required = true } = {}) => {
        if (!required && (input[key] === '' || input[key] === null || input[key] === undefined)) return null;
        const value = Number(input[key]);
        if (!Number.isFinite(value) || value < min || value > MAX_AMOUNT) throw new Error(`Enter ${label} between ₦${min} and ₦1,000,000,000.`);
        return money(value);
    };
    const count = (key, label, max) => {
        if (input[key] === '' || input[key] === null || input[key] === undefined) return null;
        const value = Number(input[key]);
        if (!Number.isInteger(value) || value < 0 || value > max) throw new Error(`Enter ${label} as a whole number from 0 to ${max}.`);
        return value;
    };
    try {
        const startCapital = amount('startCapital', 'your starting capital', { min: 1 });
        const endCapital = amount('endCapital', 'your ending capital');
        const baseStake = amount('baseStake', 'your base stake', { min: 1 });
        if (baseStake > startCapital) return { error: 'The base stake cannot be more than your starting capital.' };
        const maxStep = Number(input.maxStep);
        if (!Number.isInteger(maxStep) || maxStep < 1 || maxStep > 30) return { error: 'Choose the highest martingale step you reached (1 to 30).' };
        const bets = count('bets', 'the bets placed', 10000);
        const wins = count('wins', 'the winning bets', 10000);
        if (bets !== null && wins !== null && wins > bets) return { error: 'Winning bets cannot be more than bets placed.' };
        const mood = MOODS.includes(input.mood) ? input.mood : null;
        const staking = input.staking === 'accumulating' ? 'accumulating' : 'martingale';
        const followedPlan = input.followedPlan === true ? true : input.followedPlan === false ? false : null;
        const note = String(input.note || '').trim().slice(0, MAX_NOTE);
        return { entry: { playedAt: Math.round(playedAt), market, startCapital, endCapital, profit: money(endCapital - startCapital),
            baseStake, staking, maxStep, bets, wins, mood, followedPlan, note } };
    } catch (error) { return { error: error.message }; }
}

function createTradeJournal(db) {
    db.exec(`
        CREATE TABLE IF NOT EXISTS site_journal_entries (
            id TEXT PRIMARY KEY,
            account TEXT NOT NULL,
            played_at INTEGER NOT NULL,
            entry_json TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS site_journal_entries_account_idx ON site_journal_entries(account, played_at DESC);
    `);
    const listStatement = db.prepare('SELECT id, entry_json, created_at, updated_at FROM site_journal_entries WHERE account = ? ORDER BY played_at DESC, created_at DESC LIMIT ?');
    const countStatement = db.prepare('SELECT COUNT(*) AS n FROM site_journal_entries WHERE account = ?');
    const insertStatement = db.prepare('INSERT INTO site_journal_entries(id, account, played_at, entry_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)');
    const updateStatement = db.prepare('UPDATE site_journal_entries SET played_at = ?, entry_json = ?, updated_at = ? WHERE id = ? AND account = ?');
    const deleteStatement = db.prepare('DELETE FROM site_journal_entries WHERE id = ? AND account = ?');
    const clearStatement = db.prepare('DELETE FROM site_journal_entries WHERE account = ?');
    const toEntry = row => ({ id: row.id, ...JSON.parse(row.entry_json), createdAt: row.created_at, updatedAt: row.updated_at });

    return {
        list(account) { return listStatement.all(account, MAX_ENTRIES).map(toEntry); },
        // Adds a new entry, or updates one of this account's entries when input.id names it.
        save(account, input, now = Date.now()) {
            const { entry, error } = normalizeEntry(input, now);
            if (error) return { error };
            const id = typeof input.id === 'string' && /^[a-f0-9]{24}$/.test(input.id) ? input.id : null;
            if (id) {
                const changed = updateStatement.run(entry.playedAt, JSON.stringify(entry), now, id, account).changes;
                if (!changed) return { error: 'That journal entry no longer exists.', status: 404 };
                return { entry: { id, ...entry, updatedAt: now } };
            }
            if (countStatement.get(account).n >= MAX_ENTRIES) {
                return { error: `Your journal holds up to ${MAX_ENTRIES} sessions. Delete older sessions to add more.` };
            }
            const newId = crypto.randomBytes(12).toString('hex');
            insertStatement.run(newId, account, entry.playedAt, JSON.stringify(entry), now, now);
            return { entry: { id: newId, ...entry, createdAt: now, updatedAt: now } };
        },
        remove(account, id) { return typeof id === 'string' ? deleteStatement.run(id, account).changes : 0; },
        clear(account) { return clearStatement.run(account).changes; }
    };
}

module.exports = { MARKETS, MOODS, STAKING, MAX_ENTRIES, normalizeEntry, createTradeJournal };

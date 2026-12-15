#!/usr/bin/env node
'use strict';
// Backs up the website database, then clears the BetZero Lab's research history so the Lab starts
// fresh on our own statistics. Run it after the own-statistics update is deployed.
//
// Cleared: settled Lab predictions, archived (reset) predictions, backtests, finished jobs, streak
// events, alerts, result revisions, reconciliations and the stored Bet9ja statistics.
// Kept: strategy settings, MIN/MAX state, the draw archive and result times, protocols, and
// still-PENDING predictions, so live BetZero and High/Low carry on without a gap.
//
// Without --confirm it only reports what would be removed.
//   node scripts/reset-betzero-lab-history.js --site-db /var/lib/balls49-site/site_users.sqlite \
//     --backup-dir /var/lib/balls49-site/backups [--confirm]
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const CLEAR = [
    ['betzero_lab_forward_predictions', "status <> 'PENDING'"],
    ['betzero_lab_forward_predictions_archive', null],
    ['betzero_lab_backtest_predictions', null],
    ['betzero_lab_backtest_results', null],
    ['betzero_lab_backtest_runs', null],
    ['betzero_lab_jobs', "state NOT IN ('QUEUED','RUNNING')"],
    ['betzero_lab_streak_events', null],
    ['betzero_lab_alerts', null],
    ['betzero_lab_result_revisions', null],
    ['betzero_lab_reconciliations', null],
    ['betzero_lab_number_statistics', null],
];

function args(argv) {
    const out = { confirm: false };
    for (let i = 2; i < argv.length; i++) {
        if (argv[i] === '--confirm') { out.confirm = true; continue; }
        if (!argv[i].startsWith('--') || argv[i + 1] === undefined) throw new Error(`Unexpected argument: ${argv[i]}`);
        out[argv[i].slice(2)] = argv[++i];
    }
    return out;
}

function counts(db, tables) {
    return Object.fromEntries(CLEAR.filter(([table]) => tables.has(table)).map(([table, where]) => [table, {
        total: db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n,
        toClear: db.prepare(`SELECT COUNT(*) AS n FROM ${table}${where ? ` WHERE ${where}` : ''}`).get().n
    }]));
}

function main() {
    const options = args(process.argv);
    if (!options['site-db']) throw new Error('Give --site-db (the website database, e.g. /var/lib/balls49-site/site_users.sqlite).');
    const siteDb = path.resolve(options['site-db']);
    if (!fs.existsSync(siteDb)) throw new Error(`No database at ${siteDb}`);
    const db = new DatabaseSync(siteDb);
    db.exec('PRAGMA busy_timeout = 15000');
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name));
    if (!tables.has('betzero_lab_forward_predictions')) throw new Error('This database has no BetZero Lab tables.');
    const cutover = db.prepare("SELECT state_value FROM betzero_lab_state WHERE state_key='own_statistics_v4_cutover_at'").get();
    if (!cutover && !options['allow-before-update']) {
        throw new Error('The own-statistics update has not run on this database yet. Deploy it and restart the website first.');
    }

    const before = counts(db, tables);
    console.log('Lab history that will be cleared:');
    for (const [table, c] of Object.entries(before)) console.log(`  ${table}: ${c.toClear} of ${c.total} rows`);
    if (!options.confirm) {
        console.log('\nNothing was changed. Run again with --confirm (and --backup-dir) to back up and clear.');
        return;
    }

    // 1. Consistent full backup (safe while the website keeps running), verified before deleting.
    if (!options['backup-dir']) throw new Error('Give --backup-dir for the backup copy.');
    const backupDir = path.resolve(options['backup-dir']);
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backup = path.join(backupDir, `site_users-before-lab-reset-${stamp}.sqlite`);
    if (fs.existsSync(backup)) throw new Error(`Backup ${backup} already exists.`);
    console.log(`\nBacking up to ${backup} ...`);
    db.exec(`VACUUM INTO '${backup.replace(/'/g, "''")}'`);
    const copy = new DatabaseSync(backup, { readOnly: true });
    const integrity = copy.prepare('PRAGMA integrity_check').get();
    const copied = counts(copy, tables);
    copy.close();
    if (Object.values(integrity)[0] !== 'ok') throw new Error('The backup failed its integrity check; nothing was cleared.');
    for (const [table, c] of Object.entries(copied)) {
        // The website may add rows meanwhile; the backup must hold at least what was counted.
        if (c.total < before[table].total) throw new Error(`The backup is missing rows of ${table}; nothing was cleared.`);
    }
    console.log(`Backup verified (${fs.statSync(backup).size} bytes).`);

    // 2. Clear in one transaction.
    const resetAt = Date.now();
    db.exec('BEGIN IMMEDIATE');
    try {
        const removed = {};
        for (const [table, where] of CLEAR) {
            if (!tables.has(table)) continue;
            removed[table] = db.prepare(`DELETE FROM ${table}${where ? ` WHERE ${where}` : ''}`).run().changes;
        }
        // Each strategy's totals now start from this moment.
        for (const row of db.prepare('SELECT strategy_id, version FROM betzero_lab_strategy_configs').all()) {
            db.prepare(`INSERT INTO betzero_lab_state(state_key, state_value) VALUES (?, ?)
                ON CONFLICT(state_key) DO UPDATE SET state_value = excluded.state_value`)
                .run(`history_reset_at:${row.strategy_id}@${row.version}`, String(resetAt));
        }
        db.prepare(`INSERT INTO betzero_lab_state(state_key, state_value) VALUES ('lab_history_cleared', ?)
            ON CONFLICT(state_key) DO UPDATE SET state_value = excluded.state_value`).run(JSON.stringify({ at: resetAt, backup, removed }));
        db.exec('COMMIT');
        console.log('\nCleared:');
        for (const [table, n] of Object.entries(removed)) console.log(`  ${table}: ${n} rows`);
        console.log(`\nDone. To undo: stop the website, delete ${siteDb}-wal and ${siteDb}-shm, copy the backup over ${siteDb}, then start the website.`);
    } catch (error) {
        db.exec('ROLLBACK');
        throw error;
    } finally {
        db.close();
    }
}

try { main(); } catch (error) { console.error(`Lab reset failed: ${error.message}`); process.exit(1); }

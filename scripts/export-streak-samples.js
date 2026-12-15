#!/usr/bin/env node
'use strict';
// Read-only export of Bet9ja's saved number statistics (btc 11090, period 100) and every draw
// result the server holds, so the meaning of Bet9ja's `strk` can be matched from real data.
// It never writes to the database or the worker files; it only creates the output file.
//
// Usage on the server:
//   node scripts/export-streak-samples.js \
//     --site-db /home/balls49/balls49-site/site_users.sqlite \
//     --worker-dir /home/balls49/balls49 \
//     --out /home/balls49/streak-samples.json.gz
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { DatabaseSync } = require('node:sqlite');

function args(argv) {
    const out = {};
    for (let i = 2; i < argv.length; i += 2) {
        if (!argv[i].startsWith('--') || argv[i + 1] === undefined) throw new Error(`Unexpected argument: ${argv[i]}`);
        out[argv[i].slice(2)] = argv[i + 1];
    }
    return out;
}

const validBalls = balls => Array.isArray(balls) && balls.length === 6
    && balls.every(n => Number.isInteger(n) && n >= 1 && n <= 49) && new Set(balls).size === 6;

function main() {
    const options = args(process.argv);
    const siteDb = path.resolve(options['site-db'] || 'site_users.sqlite');
    const workerDir = options['worker-dir'] ? path.resolve(options['worker-dir']) : null;
    const outFile = path.resolve(options.out || 'streak-samples.json.gz');
    if (fs.existsSync(outFile)) throw new Error(`Refusing to overwrite ${outFile}`);

    const db = new DatabaseSync(siteDb, { readOnly: true });
    const tables = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name));
    if (!tables.has('betzero_lab_number_statistics')) throw new Error('This database has no betzero_lab_number_statistics table.');

    const snapshots = db.prepare('SELECT source_draw_id, sample_json, recorded_at, conflicted FROM betzero_lab_number_statistics ORDER BY source_draw_id').all()
        .map(row => {
            const sample = JSON.parse(row.sample_json);
            return { sourceDrawId: row.source_draw_id, targetDrawId: sample.targetDrawId, values: sample.values,
                requestedAt: sample.requestedAt, receivedAt: sample.receivedAt, recordedAt: row.recorded_at, conflicted: !!row.conflicted };
        });

    // Draw results from every source; a conflict between sources is kept, not resolved.
    const draws = new Map();
    const conflicts = [];
    const add = (id, balls, source) => {
        id = Number(id);
        if (!Number.isSafeInteger(id) || !validBalls(balls)) return;
        const key = [...balls].sort((a, b) => a - b).join(',');
        const known = draws.get(id);
        if (!known) draws.set(id, { balls, key, sources: [source] });
        else if (known.key !== key) conflicts.push({ drawId: id, first: known.balls, firstSources: known.sources, other: balls, source });
        else if (!known.sources.includes(source)) known.sources.push(source);
    };
    if (tables.has('betzero_lab_minmax_draws')) {
        for (const row of db.prepare('SELECT draw_id, balls_json FROM betzero_lab_minmax_draws WHERE conflicted = 0').all()) {
            try { add(row.draw_id, JSON.parse(row.balls_json), 'lab_minmax_draws'); } catch { /* skip malformed */ }
        }
    }
    if (tables.has('betzero_lab_forward_predictions')) {
        for (const row of db.prepare('SELECT DISTINCT target_draw_id, actual_balls_json FROM betzero_lab_forward_predictions WHERE actual_balls_json IS NOT NULL').all()) {
            try { add(row.target_draw_id, JSON.parse(row.actual_balls_json), 'lab_forward_predictions'); } catch { /* skip malformed */ }
        }
    }
    db.close();

    if (workerDir) {
        const read = name => { try { return JSON.parse(fs.readFileSync(path.join(workerDir, name), 'utf8')); } catch { return null; } };
        for (const draw of read('draws.json') || []) {
            add(draw.id, String(draw.dr || '').split(',').map(Number), 'worker_draws');
        }
        const history = read('predictions.json');
        for (const record of Array.isArray(history) ? history : []) {
            add(record.drawId, record.result?.balls, 'worker_predictions');
        }
    }

    const ordered = [...draws.entries()].sort((a, b) => a[0] - b[0]).map(([id, draw]) => ({ id, balls: draw.balls, sources: draw.sources }));
    const report = {
        exportedAt: new Date().toISOString(),
        snapshotCount: snapshots.length,
        drawCount: ordered.length,
        drawRange: ordered.length ? [ordered[0].id, ordered.at(-1).id] : null,
        snapshotRange: snapshots.length ? [snapshots[0].sourceDrawId, snapshots.at(-1).sourceDrawId] : null,
        drawConflicts: conflicts.length
    };
    fs.writeFileSync(outFile, zlib.gzipSync(JSON.stringify({ report, snapshots, draws: ordered, conflicts })), { flag: 'wx' });
    console.log(JSON.stringify(report, null, 2));
    console.log(`Written: ${outFile} (${fs.statSync(outFile).size} bytes)`);
}

try { main(); } catch (error) { console.error(`Export failed: ${error.message}`); process.exit(1); }

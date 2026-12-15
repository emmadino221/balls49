'use strict';
// Our own number statistics must reproduce Bet9ja's strk rule (see own-number-statistics.js).
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const { DatabaseSync } = require('node:sqlite');
const { createOwnStatistics, compute, longestRuns, nigeriaDayStart } = require('./own-number-statistics');

const MIDNIGHT = Date.UTC(2026, 11, 15, 23, 0, 0);           // 00:00 WAT on 16 December
const value = (values, n) => values[n - 1];

test('the Nigeria day starts at 23:00 UTC', () => {
    assert.equal(nigeriaDayStart(MIDNIGHT), MIDNIGHT);
    assert.equal(nigeriaDayStart(MIDNIGHT + 1000), MIDNIGHT);
    assert.equal(nigeriaDayStart(MIDNIGHT - 1000), MIDNIGHT - 86400000);
});

test('a streak is the longest run of consecutive draws a number came out in', () => {
    const values = longestRuns([[1, 2, 3, 4, 5, 6], [1, 2, 7, 8, 9, 10], [1, 11, 12, 13, 14, 15], [2, 16, 17, 18, 19, 20], [2, 21, 22, 23, 24, 25]]
        .map(balls => ({ balls })));
    assert.equal(value(values, 1), 3);                   // draws 1-3
    assert.equal(value(values, 2), 2);                   // two runs of two
    assert.equal(value(values, 3), 1);
    assert.equal(value(values, 49), 0);                  // never drawn
});

test('the window is the last 100 draws, cut at Nigeria midnight', () => {
    const rows = new Map();
    // 150 draws all after midnight: only the last 100 count.
    for (let id = 1; id <= 150; id++) rows.set(id, { balls: id <= 50 ? [1, 2, 3, 4, 5, 6] : [7 + (id % 3), 20, 21, 22, 23, 24], time: MIDNIGHT + id * 50000 });
    let result = compute(rows, 150);
    assert.equal(result.windowSize, 100); assert.equal(result.windowFirstDrawId, 51);
    assert.equal(value(result.values, 1), 0); assert.equal(value(result.values, 20), 100);
    // Draw 120 arrived before midnight: the window restarts at 121.
    for (let id = 1; id <= 120; id++) rows.get(id).time = MIDNIGHT - (121 - id) * 50000;
    result = compute(rows, 150);
    assert.equal(result.windowFirstDrawId, 121); assert.equal(result.windowSize, 30);
    assert.equal(value(result.values, 20), 30);
    // Right after midnight the window holds just the source draw.
    assert.equal(compute(rows, 121).windowSize, 1);
});

test('a late-recorded older draw cannot widen the window', () => {
    const rows = new Map();
    for (let id = 1; id <= 100; id++) rows.set(id, { balls: [1, 2, 3, 4, 5, 6], time: id <= 90 ? MIDNIGHT - (91 - id) * 50000 : MIDNIGHT + (id - 90) * 50000 });
    rows.get(10).time = MIDNIGHT + 999999;               // archived after midnight by a recovery feed
    const result = compute(rows, 100);
    assert.equal(result.windowFirstDrawId, 91); assert.equal(result.windowSize, 10);
});

test('missing draws, missing times and disputed results give no statistics', t => {
    const rows = new Map();
    for (let id = 1; id <= 100; id++) if (id !== 50) rows.set(id, { balls: [1, 2, 3, 4, 5, 6], time: MIDNIGHT + id * 1000 });
    assert.equal(compute(rows, 100).reason, 'MISSING_DRAWS_IN_WINDOW');
    assert.equal(compute(rows, 101).reason, 'SOURCE_DRAW_MISSING');
    rows.set(101, { balls: [1, 2, 3, 4, 5, 6], time: NaN });
    assert.equal(compute(rows, 101).reason, 'SOURCE_RESULT_TIME_MISSING');

    const db = new DatabaseSync(':memory:'); t.after(() => db.close());
    db.exec(`CREATE TABLE betzero_lab_minmax_draws (draw_id INTEGER PRIMARY KEY, balls_json TEXT NOT NULL, observed_at INTEGER NOT NULL, conflicted INTEGER NOT NULL DEFAULT 0)`);
    const own = createOwnStatistics(db);
    for (let id = 1; id <= 3; id++) db.prepare('INSERT INTO betzero_lab_minmax_draws VALUES (?,?,?,0)').run(id, JSON.stringify([id, 10, 11, 12, 13, 14]), MIDNIGHT + id * 1000);
    db.prepare('INSERT INTO betzero_lab_minmax_draws VALUES (0,?,?,0)').run('[40,41,42,43,44,45]', MIDNIGHT - 5000);
    assert.equal(own.read(3).windowSize, 3);
    assert.deepEqual(own.read(3).values.flatMap((v, i) => v === 3 ? [i + 1] : []), [10, 11, 12, 13, 14]);
    // The worker's earlier result time wins over the archive time.
    own.noteResultTime(1, MIDNIGHT - 1000); own.noteResultTime(1, MIDNIGHT + 9000);
    assert.equal(own.read(3).windowFirstDrawId, 2);
    db.prepare('UPDATE betzero_lab_minmax_draws SET conflicted=1 WHERE draw_id=2').run();
    assert.equal(own.readDetailed(3).reason, 'MISSING_DRAWS_IN_WINDOW');
});

// Local check against the real Bet9ja export made by scripts/export-streak-samples.js (not committed).
const EXPORT = path.join(__dirname, 'output', 'streak-samples.json.gz');
test('matches the saved Bet9ja snapshots', { skip: !fs.existsSync(EXPORT) && 'no local Bet9ja export' }, () => {
    const data = JSON.parse(zlib.gunzipSync(fs.readFileSync(EXPORT)));
    // The export has no draw times; a snapshot was requested just after its source result, so its
    // request time stands in. Draws next to midnight without one cannot be placed and are left out.
    const requested = new Map(data.snapshots.map(s => [s.sourceDrawId, s.requestedAt]));
    const rows = new Map(data.draws.map(d => [d.id, { balls: d.balls, time: requested.get(d.id) ?? NaN }]));
    let checked = 0, stale = 0;
    for (const snapshot of data.snapshots.filter((_, i) => i % 25 === 0)) {
        const window = [];
        for (let id = snapshot.sourceDrawId - 100; id <= snapshot.sourceDrawId; id++) window.push(requested.has(id));
        if (window.includes(false)) continue;             // a neighbour time is unknown; cannot place midnight
        const ours = compute(rows, snapshot.sourceDrawId);
        if (!ours.values) continue;
        checked++;
        if (ours.values.every((v, i) => v === snapshot.values[i])) continue;
        // Bet9ja occasionally still served the previous draw's statistics.
        const previous = compute(rows, snapshot.sourceDrawId - 1);
        assert.ok(previous.values?.every((v, i) => v === snapshot.values[i]), `draw ${snapshot.sourceDrawId} differs`);
        stale++;
    }
    assert.ok(checked > 1000, `only ${checked} snapshots could be checked`);
    assert.ok(stale <= 3);
});

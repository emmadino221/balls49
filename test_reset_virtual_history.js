'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { createVirtualFootball } = require('./virtual-football');

test('clearing virtual history from the new picks keeps those rounds, the accounts and a full backup', t => {
    const previousSecret = process.env.VIRTUAL_FEED_SECRET;
    const secret = process.env.VIRTUAL_FEED_SECRET = 'test-secret-with-more-than-thirty-two-characters';
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'balls49-reset-'));
    const file = path.join(directory, 'site.sqlite');
    const db = new DatabaseSync(file);
    t.after(() => {
        db.close();
        fs.rmSync(directory, { recursive: true, force: true });
        if (previousSecret === undefined) delete process.env.VIRTUAL_FEED_SECRET;
        else process.env.VIRTUAL_FEED_SECRET = previousSecret;
    });
    db.exec("PRAGMA journal_mode=WAL; CREATE TABLE site_users (name TEXT); INSERT INTO site_users VALUES ('member')");
    const site = createVirtualFootball(db);
    const now = Date.now();
    const match = (id, round, minutes, markets, winRule) => ({ id, home: `H${id}`, away: 'A', week: `Wk ${round}`, createdAt: now - minutes * 60000, roundId: String(round).padStart(32, '0'),
        pick: 'HOME', goals15: null, btts: 'GG', confidence: 53, bttsConfidence: 60, winOdds: 1.8, winRule, selectedMarkets: markets, status: 'REPORTED', score: '2-1' });
    // Rounds 1 and 2 are the old picks. Round 3 is the first new one; its GG match was saved a moment before the Win match.
    const matches = [match(1, 1, 30, ['win']), match(2, 2, 28, ['win']), match(3, 3, 26.01, ['gg']), match(4, 3, 26, ['win'], 'odds'), match(5, 4, 24, ['win'], 'odds')];
    let sent = now - 1000;
    const send = () => {
        const timestamp = String(++sent), body = JSON.stringify({ version: 1, sourceId: 'virtual-tests', sourceAt: now, matches });
        site.ingest(body, { 'x-virtual-timestamp': timestamp, 'x-virtual-signature': crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex') });
    };
    send();
    const python = ['python3', 'python'].find(name => spawnSync(name, ['--version']).status === 0);
    if (!python) return t.skip('Python is not installed');
    const run = (...options) => spawnSync(python, [path.join(__dirname, 'scripts/reset-virtual-history.py'), '--database', file, '--from-price-picks', ...options], { encoding: 'utf8' });
    const count = () => db.prepare('SELECT count(*) n FROM site_virtual_matches').get().n;

    const dry = run('--dry-run');
    assert.equal(dry.status, 0, dry.stderr);
    assert.match(dry.stdout, /To clear: 2\. To keep: 3\./);
    assert.equal(count(), 5);
    assert.equal(fs.readdirSync(directory).filter(name => name.includes('before-virtual-reset')).length, 0);

    const real = run();
    assert.equal(real.status, 0, real.stderr);
    assert.match(real.stdout, /Cleared 2 website virtual match records/);
    assert.equal(count(), 3);
    assert.equal(db.prepare('SELECT count(*) n FROM site_users').get().n, 1);
    const backup = new DatabaseSync(path.join(directory, fs.readdirSync(directory).find(name => /before-virtual-reset-\d+$/.test(name))), { readOnly: true });
    assert.equal(backup.prepare('SELECT count(*) n FROM site_virtual_matches').get().n, 5);
    backup.close();

    // The generator still sends its latest 200 matches: the cleared rounds must not come back.
    send();
    assert.equal(count(), 3);
    const history = site.history();
    assert.deepEqual([history.markets.win.rounds, history.markets.gg.rounds, history.oldest], [2, 1, matches[2].createdAt]);
    const record = site.callRecord();
    assert.ok(record.markets.every(m => Date.parse(m.rulesFrom) >= matches[2].createdAt), 'the record counts from the fresh start');
});

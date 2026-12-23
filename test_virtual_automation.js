'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createSiteVault } = require('./site-vault');
const { createVirtualAutomation } = require('./virtual-automation');

const SECRET = 'dashboard-secret-with-more-than-thirty-two-characters';
const KEY_A = 'licence-key-member-a', KEY_B = 'licence-key-member-b';

function setup(t) {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'virtual-automation-'));
    const db = new DatabaseSync(path.join(directory, 'site.sqlite'));
    const vault = createSiteVault(path.join(directory, 'vault.key'));
    const calls = [];
    const granted = new Map();   // key -> expiresAt, as the virtual service's licence store
    // A stand-in for the virtual service's dashboard routes.
    const fakeFetch = async (url, init) => {
        const body = JSON.parse(init.body);
        calls.push({ url, body, secret: init.headers['X-Dashboard-Secret'] });
        const reply = (status, json) => ({ status, json: async () => json });
        if (init.headers['X-Dashboard-Secret'] !== SECRET) return reply(403, { error: 'Forbidden' });
        if (url.endsWith('/dashboard/licence')) {
            if (body.action === 'grant') granted.set(body.key, body.expiresAt);
            else granted.delete(body.key);
            return reply(200, { ok: true });
        }
        if (![KEY_A, KEY_B].includes(body.key) && !(granted.get(body.key) > Date.now())) return reply(404, { valid: false });
        if (url.endsWith('/dashboard/status')) return reply(200, { valid: true, session: { state: { botEnabled: true }, online: true }, results: [] });
        if (body.type === 'STAKE' && !(body.value >= 1)) return reply(400, { error: 'Enter an amount from 1 to 1,000,000.' });
        return reply(200, { ok: true, command: { type: body.type, value: body.value } });
    };
    const automation = createVirtualAutomation(db, vault, { secret: SECRET, fetch: fakeFetch, baseUrl: 'http://127.0.0.1:5000' });
    t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
    return { db, automation, calls };
}

test('link, read status and send commands for the account\'s own key', async t => {
    const { db, automation, calls } = setup(t);
    assert.deepEqual(await automation.status('a@example.test'), { linked: false });
    await assert.rejects(automation.link('a@example.test', 'not-a-real-key'), /not recognised/);
    assert.deepEqual(await automation.link('a@example.test', KEY_A), { linked: true });
    const stored = db.prepare('SELECT encrypted_key FROM site_virtual_automation_links').get().encrypted_key;
    assert.ok(!stored.includes(KEY_A), 'key is stored encrypted');
    const status = await automation.status('a@example.test');
    assert.equal(status.keyValid, true);
    assert.equal(status.keyHint, KEY_A.slice(-4));
    assert.equal(status.session.online, true);
    assert.equal((await automation.command('a@example.test', { type: 'stake', value: 250 })).ok, true);
    assert.deepEqual(calls.at(-1).body, { key: KEY_A, type: 'STAKE', value: 250 });
    assert.ok(calls.every(call => call.secret === SECRET));
});

test('a key cannot be linked to two accounts, and commands need a link', async t => {
    const { automation } = setup(t);
    await automation.link('a@example.test', KEY_A);
    await assert.rejects(automation.link('b@example.test', KEY_A), /already linked/);
    await assert.rejects(automation.command('b@example.test', { type: 'STOP' }), /Link your virtual football licence key/);
    await automation.link('b@example.test', KEY_B);
    await automation.command('b@example.test', { type: 'STOP' });
    automation.unlink('a@example.test');
    assert.deepEqual(await automation.status('a@example.test'), { linked: false });
    await automation.link('b@example.test', KEY_B);               // relinking the same key is fine
});

test('bad commands and a wrong secret are reported clearly', async t => {
    const { automation } = setup(t);
    await automation.link('a@example.test', KEY_A);
    await assert.rejects(automation.command('a@example.test', { type: 'DELETE' }), /Unknown command/);
    await assert.rejects(automation.command('a@example.test', { type: 'STAKE', value: 0 }), /Enter an amount/);
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'virtual-automation-'));
    const db = new DatabaseSync(path.join(directory, 'site.sqlite'));
    t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
    const unconfigured = createVirtualAutomation(db, createSiteVault(path.join(directory, 'vault.key')), { secret: '' });
    await assert.rejects(unconfigured.link('a@example.test', KEY_A), { status: 503 });
});

test('the owner issues, renews and revokes licences; members see only their own key', async t => {
    const { db, automation, calls } = setup(t);
    await assert.rejects(automation.issueLicence('m@example.test', 0), /1 to 12 months/);
    const first = await automation.issueLicence('m@example.test', 1);
    assert.match(first.key, /^vf_[A-Za-z0-9_-]{32}$/);
    assert.ok(Math.abs(first.expiresAt - (Date.now() + 30 * 86400000)) < 5000);
    assert.equal(calls.at(-1).body.action, 'grant');
    assert.ok(!db.prepare('SELECT encrypted_key FROM site_virtual_licences').get().encrypted_key.includes(first.key), 'stored encrypted');

    // Linked automatically: the member's dashboard works without pasting the key.
    const status = await automation.status('m@example.test');
    assert.equal(status.keyValid, true);
    assert.equal(automation.memberKey('m@example.test').key, first.key);
    assert.equal(automation.memberKey('other@example.test'), null);

    // Renewal keeps the same key and moves the expiry.
    const renewed = await automation.issueLicence('m@example.test', 3);
    assert.equal(renewed.key, first.key);
    assert.ok(renewed.expiresAt > first.expiresAt);
    const daysLeft = Math.round((renewed.expiresAt - Date.now()) / 86400000);
    assert.equal(daysLeft, 120, 'the 30 days left are kept');
    await assert.rejects(automation.issueLicence('m@example.test', 12), /year ahead/);
    assert.equal(Math.round(((await automation.issueLicence('m@example.test', 1, false)).expiresAt - Date.now()) / 86400000), 30, 'the owner can start it today');
    assert.deepEqual(automation.licences().map(l => [l.email, l.status, l.keyHint]), [['m@example.test', 'active', first.key.slice(-4)]]);

    // Revocation reaches the service, unlinks the dashboard and hides the key.
    assert.deepEqual(await automation.revokeLicence('m@example.test'), { revoked: true });
    assert.equal(calls.at(-1).body.action, 'revoke');
    assert.equal(automation.memberKey('m@example.test'), null);
    assert.deepEqual(await automation.status('m@example.test'), { linked: false });
    assert.equal(automation.licences()[0].status, 'revoked');
    assert.equal(automation.licenceSummary('m@example.test').status, 'revoked');

    // Issuing again after a revocation creates a new key.
    const fresh = await automation.issueLicence('m@example.test', 1);
    assert.notEqual(fresh.key, first.key);
    assert.deepEqual(await automation.revokeLicence('nobody@example.test'), { revoked: false });
});

test('a licence is not saved when the virtual service is unreachable', async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'virtual-automation-'));
    const db = new DatabaseSync(path.join(directory, 'site.sqlite'));
    t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
    const down = createVirtualAutomation(db, createSiteVault(path.join(directory, 'vault.key')),
        { secret: SECRET, fetch: async () => { throw new TypeError('connect ECONNREFUSED'); } });
    await assert.rejects(down.issueLicence('m@example.test', 1), { status: 503 });
    assert.deepEqual(down.licences(), []);
});

test('owner monitor lists every member by status and can start or stop one', async t => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'virtual-monitor-'));
    const db = new DatabaseSync(path.join(directory, 'site.sqlite'));
    const vault = createSiteVault(path.join(directory, 'vault.key'));
    t.after(() => { db.close(); fs.rmSync(directory, { recursive: true, force: true }); });
    const now = Date.now() / 1000;
    const sessions = {
        'key-running-member': { session: { online: true, lastSeen: now - 2, pending: [], state: { botEnabled: true, bettingMode: '1X2', followTip: true, baseStake: 100, totalProfit: 450, localLossStreak: 2, streakLoss: 200,
            pendingBet: { stake: 300, mode: '1X2', week: 'Week 4', picks: [{ home: 'ARS', away: 'CHE', pick: 'HOME' }] },
            betHistory: [{ stake: 100, outcome: 'LOSS', profit: -100 }, { stake: 100, outcome: 'WIN', profit: 110 }, { stake: 100, outcome: 'UNKNOWN' }], extensionVersion: '3.7' } },
            round: { week: 'Week 4' }, lossStreaks: { '1X2': 2 } },
        'key-stopped-member': { session: { online: true, lastSeen: now - 1, pending: [{ type: 'START' }], state: { botEnabled: false, bettingMode: 'OU', totalProfit: -300 } } },
        'key-offline-member': { session: { online: false, lastSeen: now - 3600, pending: [], state: { botEnabled: true, totalProfit: 0 } } },
        'key-never-member-xx': { session: { online: false, lastSeen: null, pending: [], state: {} } }
    };
    const commands = [];
    const fakeFetch = async (url, init) => {
        const body = JSON.parse(init.body);
        const reply = (status, json) => ({ status, json: async () => json });
        if (url.endsWith('/dashboard/licence')) return reply(200, { ok: true });
        if (url.endsWith('/dashboard/command')) { commands.push(body); return reply(200, { ok: true }); }
        return sessions[body.key] ? reply(200, { valid: true, ...sessions[body.key] }) : reply(404, { valid: false });
    };
    const automation = createVirtualAutomation(db, vault, { secret: SECRET, fetch: fakeFetch });
    for (const [account, key] of [['run@example.test', 'key-running-member'], ['stop@example.test', 'key-stopped-member'], ['off@example.test', 'key-offline-member'], ['new@example.test', 'key-never-member-xx'], ['bad@example.test', 'key-not-known-anymore']]) {
        db.prepare('INSERT INTO site_virtual_automation_links VALUES (?,?,?,?)').run(account, `hash-${account}`, vault.seal(key), Date.now());
    }
    // A revoked licence with no link is not watched.
    db.prepare('INSERT INTO site_virtual_licences VALUES (?,?,?,?,?,?)').run('gone@example.test', 'hash-gone', vault.seal('key-gone'), Date.now() + 1e9, Date.now(), Date.now());
    const view = await automation.overview();
    assert.deepEqual(view.rows.map(row => [row.member, row.status]), [
        ['run@example.test', 'running'], ['stop@example.test', 'connected'], ['off@example.test', 'offline'], ['new@example.test', 'never'], ['bad@example.test', 'invalid']]);
    const run = view.rows[0];
    assert.equal(run.modeName, 'Win Single');
    assert.equal(run.followTip, true);
    assert.equal(run.tipApplies, true);
    assert.equal(run.tipSide, 'PLAY', 'no side reported: an older extension follows PLAY');
    assert.equal(view.rows[1].tipSide, null, 'not following');
    assert.equal(view.rows[1].followTip, null, 'older extension: not reported');
    assert.equal(view.rows[1].tipApplies, false, 'Over 1.5 follows the tip only from extension 3.9');
    assert.equal(run.profit, 450);
    assert.equal(run.lossStreak, 2);
    assert.equal(run.lostToRecover, 200);
    assert.equal(run.wins, 1);
    assert.equal(run.losses, 1);
    assert.equal(run.pendingBet.stake, 300);
    assert.equal(run.keyHint, 'mber');
    assert.ok(!JSON.stringify(view).includes('key-running-member'), 'keys never leave the server');
    assert.deepEqual(view.rows[1].waitingCommands, ['START']);
    assert.deepEqual(view.totals, { members: 5, running: 1, connected: 2, profit: 150, inProfit: 1, inLoss: 1, waitingToSettle: 1 });
    assert.equal(view.round.week, 'Week 4');

    await automation.ownerCommand(run.id, 'stop');
    assert.deepEqual(commands, [{ key: 'key-running-member', type: 'STOP' }]);
    await assert.rejects(automation.ownerCommand(run.id, 'RESET'), /Start or Stop/);
    await assert.rejects(automation.ownerCommand('nope', 'STOP'), /no longer on the monitor/);
});

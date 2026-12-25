'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { createPlanReminders, endingSoon, when } = require('./plan-reminders');
const HOUR = 3600000, DAY = 24 * HOUR, NOON = Date.parse('2026-12-25T11:00:00Z');   // 12:00 in Nigeria

function setup(list, { on = true, licences = [] } = {}) {
    const people = new Map(list.map(user => [user.email, { name: 'Ada', emailVerified: true, ...user }])), mails = [], saved = { plan_reminders: on ? 'on' : 'off' };
    const email = { configured: true, fail: false, async planEnding(to, name, items, id) { if (this.fail) throw new Error('down'); mails.push({ to, name, items, id }); } };
    const reminders = createPlanReminders(new DatabaseSync(':memory:'), { users: () => [...people.values()], getUser: key => people.get(key), licences: () => licences, email, wait: 0,
        settings: { get: key => saved[key], set: (key, value) => { saved[key] = value; } } });
    return { people, mails, email, reminders };
}
const member = (email, left, more) => ({ email, plan: { tier: 'premium', games: ['hilo'], period: 'month' }, expiresAt: NOON + left, ...more });

test('one email, three days before a plan ends, and never twice', async () => {
    const { mails, reminders } = setup([member('a@t.test', 3 * DAY), member('far@t.test', 3 * DAY + HOUR), member('ended@t.test', -HOUR), member('late@t.test', HOUR),
        member('unverified@t.test', DAY, { emailVerified: false }), member('no@t.test', DAY, { planReminders: false }), member('trial@t.test', DAY, { plan: { tier: 'trial' } }), { email: 'new@t.test' }]);
    assert.equal(reminders.view(NOON).waiting, 1);
    await reminders.tick(NOON); await reminders.tick(NOON + 10 * 60000);
    assert.deepEqual(mails.map(mail => mail.to), ['a@t.test']);
    assert.deepEqual(mails[0].items, [{ name: 'Premium plan', when: 'in 3 days', date: 'Monday 28 December at 12:00 (Nigeria time)' }]);
    await reminders.tick(NOON + 2 * HOUR);
    assert.deepEqual(mails.map(mail => mail.to), ['a@t.test', 'far@t.test']);
    assert.equal(reminders.view(NOON + 2 * HOUR).sent, 2);
});

test('nothing is sent while switched off or at night', async () => {
    const off = setup([member('a@t.test', DAY)], { on: false });
    await off.reminders.tick(NOON);
    assert.equal(off.mails.length, 0); assert.equal(off.reminders.view(NOON).waiting, 1);
    off.reminders.set(true);
    for (const hour of [20, 23, 3, 7]) await off.reminders.tick(NOON + (hour - 12) * HOUR);
    assert.equal(off.mails.length, 0, 'night in Nigeria');
    await off.reminders.tick(NOON); assert.equal(off.mails.length, 1);
});

test('a weekly plan is reminded the day before; a renewal gets its own reminder later', async () => {
    const { mails, people, reminders } = setup([member('w@t.test', 2 * DAY, { plan: { tier: 'premium', games: ['hilo'], period: 'week' } })]);
    await reminders.tick(NOON); assert.equal(mails.length, 0);
    await reminders.tick(NOON + DAY); assert.equal(mails[0].items[0].when, 'tomorrow');
    people.get('w@t.test').expiresAt += 7 * DAY;
    await reminders.tick(NOON + DAY + HOUR); assert.equal(mails.length, 1, 'renewed, so nothing now');
    await reminders.tick(NOON + 8 * DAY); assert.equal(mails.length, 2);
});

test('things that end together share one email', async () => {
    const licences = [{ email: 'a@t.test', status: 'active', expiresAt: NOON + DAY }, { email: 'b@t.test', status: 'revoked', expiresAt: NOON + DAY }];
    const { mails, reminders } = setup([member('a@t.test', 2 * DAY, { plan: { tier: 'elite' }, extensionExpiresAt: NOON + 2 * DAY }), { email: 'b@t.test' }], { licences });
    await reminders.tick(NOON);
    assert.equal(mails.length, 1);
    assert.deepEqual(mails[0].items.map(item => item.name), ['virtual football extension licence', 'Elite plan', '49ja extension access']);
});

test('a failed email is tried again after an hour, five times at most', async () => {
    const { mails, email, reminders } = setup([member('a@t.test', 3 * DAY)]);
    email.fail = true;
    const log = console.error; console.error = () => {};
    try { await reminders.tick(NOON); assert.equal(reminders.view(NOON).failed, 1); } finally { console.error = log; }
    email.fail = false;
    await reminders.tick(NOON + HOUR / 2); assert.equal(mails.length, 0);
    await reminders.tick(NOON + HOUR); assert.equal(mails.length, 1);
    assert.equal(reminders.view(NOON + HOUR).failed, 0);
    const down = setup([member('a@t.test', 3 * DAY)]); let tries = 0;
    down.email.planEnding = async () => { tries++; throw new Error('down'); };
    console.error = () => {};
    try { for (let i = 0; i < 8; i++) await down.reminders.tick(NOON + i * HOUR); } finally { console.error = log; }
    assert.equal(tries, 5);
});

test('days are counted by the calendar in Nigeria', () => {
    const late = Date.parse('2026-12-25T22:30:00Z');   // 23:30 in Nigeria
    assert.equal(when(late + 20 * 60000, late), 'today'); assert.equal(when(late + HOUR, late), 'tomorrow');
    assert.equal(when(late + 3 * DAY, late), 'in 3 days');
    assert.deepEqual(endingSoon(null, null, late), []);
});

test('the owner switch, the member switch and the email, on the real server', { timeout: 60000 }, async t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'balls49-remind-')), outbox = path.join(dir, 'mail.txt'), stub = path.join(dir, 'stub.js');
    const ORIGIN = 'https://site.test', KEY = 'owner-test-key-0123456789abcdef0123456789', email = 'member@site.test';
    fs.writeFileSync(outbox, '');
    // Noon in Nigeria, whatever the time is now, so the daytime rule never decides this test.
    fs.writeFileSync(stub, `const real = Date.now, shift = Math.floor(real() / 864e5) * 864e5 + 11 * 36e5 - real(); Date.now = () => real() + shift;
globalThis.fetch = async (url, o) => { require('fs').appendFileSync(${JSON.stringify(outbox)}, o.body + '\\n'); return { ok: true, status: 200, json: async () => ({}) }; };`);
    const port = await new Promise(done => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => done(p)); }); });
    const child = spawn(process.execPath, ['--require', stub, path.join(__dirname, 'bot.js')], { stdio: ['ignore', 'pipe', 'pipe'], env: {
        PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: os.tmpdir(), TMPDIR: os.tmpdir(),
        SITE_PUBLIC_MODE: 'true', HOST: '127.0.0.1', PORT: String(port), SITE_DB_PATH: path.join(dir, 'site.sqlite'), SITE_ADMIN_KEY: KEY,
        SITE_PUBLIC_URL: ORIGIN, SITE_ALLOWED_ORIGINS: ORIGIN, PREDICTION_INGEST_SECRET: 'x'.repeat(40), VIRTUAL_FEED_SECRET: 'y'.repeat(40),
        RESEND_API_KEY: 'test', SITE_EMAIL_FROM: 'test@site.test' } });
    let log = ''; child.stdout.on('data', d => { log += d; }); child.stderr.on('data', d => { log += d; });
    t.after(async () => { const gone = new Promise(r => child.once('exit', r)); child.kill(); await gone; fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); });
    const until = async check => { for (let i = 0; i < 200; i++) { if (check()) return; await new Promise(r => setTimeout(r, 100)); } throw new Error('Timed out. ' + log); };
    await until(() => /Core active/.test(log));
    const call = async (route, body, cookie = '') => {
        const r = await fetch(`http://127.0.0.1:${port}${route}`, { method: body ? 'POST' : 'GET', headers: { Origin: ORIGIN, 'Content-Type': 'application/json', Cookie: cookie }, body: body && JSON.stringify(body) });
        return { status: r.status, body: await r.json(), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
    };
    const mails = () => fs.readFileSync(outbox, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
    const signup = await call('/auth/signup', { name: '<b>Ada</b>', email });
    const { cookie } = await call('/auth/verify-email', { challenge: signup.body.challenge, code: /code is (\d{6})/.exec(mails()[0].text)[1], password: 'a-password-1' });
    const owner = (await call('/admin/session', { key: KEY })).cookie;
    assert.equal((await call('/admin/approve', { email, tier: 'premium', games: ['hilo'], months: 1 }, owner)).status, 200);
    assert.deepEqual((await call('/auth/me', null, cookie)).body.account.endingSoon, []);
    assert.deepEqual((await call('/auth/me', null, cookie)).body.account.tools, { betting: false, virtual: false }, 'no links to tools the member does not have');
    // Two days left: move the saved end date.
    const db = new DatabaseSync(path.join(dir, 'site.sqlite'));
    const noon = Math.floor(Date.now() / DAY) * DAY + 11 * HOUR;
    const saved = JSON.parse(db.prepare('SELECT user_json FROM site_users WHERE email=?').get(email).user_json);
    saved.expiresAt = saved.plan.expiresAt = noon + 2 * DAY;
    db.prepare('INSERT INTO site_automation_links VALUES (?,?,?)').run(email, 'c1', 'x');
    db.prepare('INSERT INTO site_virtual_automation_links VALUES (?,?,?,?)').run(email, 'h1', 'x', Date.now());
    db.prepare('UPDATE site_users SET user_json=? WHERE email=?').run(JSON.stringify(saved), email); db.close();

    const me = (await call('/auth/me', null, cookie)).body.account;
    assert.deepEqual(me.endingSoon.map(item => [item.kind, item.name, item.when]), [['plan', 'Premium plan', 'in 2 days']]); assert.equal(me.planReminders, true); assert.deepEqual(me.tools, { betting: true, virtual: true });
    for (const who of ['', cookie]) { assert.equal((await call('/admin/plan-reminders', null, who)).status, 401); assert.equal((await call('/admin/plan-reminders', { on: true }, who)).status, 401); }
    for (const who of ['', owner]) assert.equal((await call('/account/plan-reminders', { on: false }, who)).status, 401);
    assert.equal((await call('/admin/plan-reminders', { on: 'yes' }, owner)).status, 400);
    assert.deepEqual((await call('/admin/plan-reminders', null, owner)).body, { on: false, configured: true, waiting: 1, sent: 0, failed: 0 });
    // The member's own switch.
    assert.equal((await call('/account/plan-reminders', { on: false }, cookie)).body.planReminders, false);
    assert.equal((await call('/admin/plan-reminders', null, owner)).body.waiting, 0);
    assert.equal((await call('/auth/me', null, cookie)).body.account.plan.tier, 'premium', 'the plan is untouched');
    await call('/account/plan-reminders', { on: true }, cookie);

    const before = mails().length;
    assert.equal((await call('/admin/plan-reminders', { on: true }, owner)).body.on, true);
    await until(() => mails().length > before);
    await call('/admin/plan-reminders', { on: true }, owner); await new Promise(r => setTimeout(r, 900));
    assert.equal(mails().length, before + 1, 'one email only');
    const mail = mails().at(-1);
    assert.equal(mail.subject, 'Your Emmy-Bet Premium plan ends in 2 days'); assert.deepEqual(mail.to, [email]);
    assert.match(mail.text, /never take money automatically/); assert.match(mail.text, /https:\/\/site\.test\/contact\.html/);
    assert.ok(!mail.html.includes('<b>Ada') && mail.html.includes('&lt;b&gt;Ada'), 'names are escaped');
    if (process.env.SAVE_MAIL) fs.writeFileSync(process.env.SAVE_MAIL, mail.html);
    assert.equal((await call('/admin/plan-reminders', null, owner)).body.sent, 1);
    assert.equal((await call('/admin/plan-reminders', { on: false }, owner)).body.on, false);
});

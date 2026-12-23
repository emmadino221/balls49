'use strict';
// Runs the real website server on a private port and temporary database, with email replaced by a file.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), net = require('node:net');
const { spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { createPasswordReset } = require('./password-reset');
const ORIGIN = 'https://site.test', KEY = 'owner-test-key-0123456789abcdef0123456789';

test('a reset link works once, runs out after 30 minutes and is replaced by a newer one', () => {
    const reset = createPasswordReset(new DatabaseSync(':memory:'));
    const first = reset.issue('a@b.test', 0);
    assert.equal(reset.email(first, 29 * 60000), 'a@b.test');
    assert.equal(reset.email(first, 30 * 60000), null);
    const second = reset.issue('a@b.test', 1000);
    assert.equal(reset.email(first, 2000), null); assert.equal(reset.email(second, 2000), 'a@b.test');
    reset.forget('a@b.test'); assert.equal(reset.email(second, 2000), null);
    assert.equal(reset.email("' OR 1=1", 0), null);
});

test('forgot password and contact messages, end to end', { timeout: 60000 }, async t => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'balls49-reset-')), outbox = path.join(dir, 'mail.txt');
    const stub = path.join(dir, 'stub.js');
    fs.writeFileSync(outbox, '');
    fs.writeFileSync(stub, `globalThis.fetch = async (url, o) => { require('fs').appendFileSync(${JSON.stringify(outbox)}, o.body + '\\n'); return { ok: true, status: 200, json: async () => ({}) }; };`);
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
    const email = 'member@site.test';

    // A real account, made the normal way.
    const signup = await call('/auth/signup', { name: 'Member', email });
    const code = /code is (\d{6})/.exec(mails()[0].text)[1];
    const account = await call('/auth/verify-email', { challenge: signup.body.challenge, code, password: 'old-password-1' });
    assert.equal(account.status, 200);
    assert.equal((await call('/auth/me', null, account.cookie)).status, 200);

    // Unknown and known emails get the same answer; only the real account gets an email.
    const unknown = await call('/auth/forgot-password', { email: 'nobody@site.test' });
    const known = await call('/auth/forgot-password', { email });
    assert.deepEqual(unknown, known);
    const links = () => mails().filter(m => /new Emmy-Bet password/.test(m.subject));
    await until(() => links().length);
    assert.equal(links().length, 1); assert.deepEqual(links()[0].to, [email]);
    const token = /reset-password\.html#([a-f0-9]{64})/.exec(links()[0].text)[1];

    // Locked out by wrong guesses: the reset clears that too.
    for (let i = 0; i < 10; i++) await call('/auth/login', { email, password: 'wrong-password' });
    assert.equal((await call('/auth/login', { email, password: 'old-password-1' })).status, 429);
    assert.equal((await call('/auth/reset-password', { token, password: 'short' })).status, 400);
    assert.equal((await call('/auth/reset-password', { token: 'f'.repeat(64), password: 'new-password-1' })).status, 400);
    assert.equal((await call('/auth/reset-password', { token, password: 'new-password-1' })).status, 200);
    assert.equal((await call('/auth/reset-password', { token, password: 'new-password-2' })).status, 400, 'the link works once');
    assert.equal((await call('/auth/me', null, account.cookie)).status, 401, 'old sign-ins are ended');
    assert.equal((await call('/auth/login', { email, password: 'old-password-1' })).status, 401);
    const login = await call('/auth/login', { email, password: 'new-password-1' });
    assert.equal(login.status, 200); assert.equal(login.body.account.name, 'Member');

    // Contact page: saved, readable only by the owner.
    assert.equal((await call('/public-contact', { name: 'A', email: 'bad', message: 'Hi' })).status, 400);
    const message = { name: 'Ada', email: 'ada@site.test', message: '<b>Hello</b>' };
    assert.equal((await call('/public-contact', message)).status, 201);
    assert.equal((await call('/public-contact', message)).status, 201);
    assert.equal((await call('/admin/messages', null, login.cookie)).status, 401);
    assert.equal((await call('/admin/messages', { id: 'x', action: 'delete' }, login.cookie)).status, 401);
    const owner = (await call('/admin/session', { key: KEY })).cookie;
    const inbox = (await call('/admin/messages', null, owner)).body;
    assert.equal(inbox.total, 1, 'sending twice keeps one'); assert.equal(inbox.messages[0].message, message.message);
    const id = inbox.messages[0].id;
    assert.equal((await call('/admin/messages', { id, action: 'answered' }, owner)).body.waiting, 0);
    assert.equal((await call('/admin/messages', { id, action: 'constructor' }, owner)).status, 400);
    assert.equal((await call('/admin/messages', { id, action: 'delete' }, owner)).body.total, 0);
    assert.equal((await call('/admin/messages', { id, action: 'delete' }, owner)).status, 404);

    // Renewing the same plan early adds to the days left; another plan, or an unticked box, starts today.
    const approve = async extra => (await call('/admin/approve', { email, access: 'predictions', tier: 'premium', games: ['betzero', 'hilo'], months: 1, ...extra }, owner));
    const days = result => Math.round((result.body.user.plan.expiresAt - Date.now()) / 86400000);
    assert.equal(days(await approve()), 30);
    assert.equal(days(await approve({ games: ['hilo', 'betzero'], durationUnit: 'week' })), 37);
    assert.equal(days(await approve({ keepDays: false })), 30);
    assert.equal(days(await approve({ tier: 'elite' })), 30);
    assert.equal(days(await approve({ tier: 'elite', months: 2 })), 90);
    const tooLong = await approve({ tier: 'elite', months: 12 });
    assert.equal(tooLong.status, 400); assert.match(tooLong.body.error, /year ahead/);
    assert.equal(days(await approve({ tier: 'elite' })), 120, 'a refused renewal changes nothing');
});

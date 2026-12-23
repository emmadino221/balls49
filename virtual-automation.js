'use strict';
// Website side of the virtual football automation dashboard. Each account links its own
// virtual licence key once; it is stored encrypted with the site vault and sent only to the
// virtual service on this machine, together with the secret the two services already share.
const crypto = require('crypto');

const KEY_PATTERN = /^[\x21-\x7e]{8,200}$/;
const COMMANDS = ['START', 'STOP', 'STAKE', 'TP', 'SL', 'MODE', 'RESET'];

// '3.10' >= [3, 9]: compares version numbers part by part; anything unreadable is too old.
function versionAtLeast(version, wanted) {
    const parts = String(version || '').split('.').map(Number);
    if (!parts.length || parts.some(n => !Number.isInteger(n) || n < 0)) return false;
    for (let i = 0; i < wanted.length; i++) if ((parts[i] || 0) !== wanted[i]) return (parts[i] || 0) > wanted[i];
    return true;
}

function createVirtualAutomation(db, vault, options = {}) {
    db.exec(`CREATE TABLE IF NOT EXISTS site_virtual_automation_links (
        account TEXT PRIMARY KEY, key_hash TEXT NOT NULL UNIQUE, encrypted_key TEXT NOT NULL, linked_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS site_virtual_licences (
        account TEXT PRIMARY KEY, key_hash TEXT NOT NULL UNIQUE, encrypted_key TEXT NOT NULL,
        expires_at INTEGER NOT NULL, issued_at INTEGER NOT NULL, revoked_at INTEGER
    )`);
    const DAY_MS = 86400000;
    const baseUrl = options.baseUrl || process.env.VIRTUAL_API_URL || 'http://127.0.0.1:5000';
    const secret = () => options.secret ?? process.env.VIRTUAL_DASHBOARD_SECRET ?? process.env.VIRTUAL_FEED_SECRET ?? '';
    const doFetch = options.fetch || fetch;
    const failure = (message, status = 400) => Object.assign(new Error(message), { status });
    const hashKey = key => crypto.createHash('sha256').update(`virtual-licence-v1:${key}`).digest('hex');
    const linkOf = account => db.prepare('SELECT * FROM site_virtual_automation_links WHERE account = ?').get(account);

    async function call(route, body) {
        if (secret().length < 32) throw failure('Virtual automation is not configured on this server.', 503);
        let response;
        try {
            response = await doFetch(`${baseUrl}/dashboard/${route}`, {
                method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
                headers: { 'Content-Type': 'application/json', 'X-Dashboard-Secret': secret() },
                body: JSON.stringify(body)
            });
        } catch { throw failure('The virtual football service is unavailable. Try again shortly.', 503); }
        const result = await response.json().catch(() => ({}));
        if (response.status === 403) throw failure('The virtual football service rejected this website. Check that both services share the same secret.', 503);
        return { status: response.status, result };
    }
    function keyFor(account) {
        const link = linkOf(account);
        if (!link) return null;
        try { return vault.open(link.encrypted_key); }
        catch { throw failure('Your saved licence key cannot be read. Unlink and link it again.', 409); }
    }

    const licenceOf = account => db.prepare('SELECT * FROM site_virtual_licences WHERE account = ?').get(account);
    const activeLicence = account => {
        const row = licenceOf(account);
        return row && !row.revoked_at && row.expires_at > Date.now() ? row : null;
    };
    function linkKey(account, key) {
        db.prepare('DELETE FROM site_virtual_automation_links WHERE key_hash = ? AND account <> ?').run(hashKey(key), account);
        db.prepare(`INSERT INTO site_virtual_automation_links VALUES (?,?,?,?)
            ON CONFLICT(account) DO UPDATE SET key_hash=excluded.key_hash, encrypted_key=excluded.encrypted_key, linked_at=excluded.linked_at`)
            .run(account, hashKey(key), vault.seal(key), Date.now());
    }

    // Owner monitor: every member with a virtual licence or a linked key. The key used is the one
    // their dashboard uses (the linked key), else the issued licence. Rows carry an opaque id (the
    // key's hash) for owner actions; the key itself never leaves this server.
    function memberKeys() {
        const byAccount = new Map();
        for (const row of db.prepare('SELECT account, key_hash, encrypted_key, expires_at, revoked_at FROM site_virtual_licences').all()) {
            byAccount.set(row.account, { account: row.account, licence: { status: row.revoked_at ? 'revoked' : row.expires_at > Date.now() ? 'active' : 'expired', expiresAt: row.expires_at }, licenceRow: row });
        }
        for (const row of db.prepare('SELECT account, key_hash, encrypted_key FROM site_virtual_automation_links').all()) {
            const entry = byAccount.get(row.account) || { account: row.account, licence: null };
            entry.link = row;
            byAccount.set(row.account, entry);
        }
        const members = [];
        for (const entry of byAccount.values()) {
            const source = entry.link || (entry.licenceRow && !entry.licenceRow.revoked_at ? entry.licenceRow : null);
            if (!source) continue;            // revoked and not linked: nothing to watch
            let key = null;
            try { key = vault.open(source.encrypted_key); } catch { /* unreadable: shown as such */ }
            members.push({ id: source.key_hash, account: entry.account, licence: entry.licence, linked: !!entry.link, key });
        }
        return members;
    }
    const MODE_NAMES = { OU: 'Over 1.5 Double', O25: 'Over 2.5 Single', UN: 'Under 1.5 Single', '1X2': 'Win Single', GG: 'GG Single', NG: 'NG Single' };
    const num = value => Number.isFinite(Number(value)) ? Number(value) : null;
    function monitorRow(member, reply, now) {
        const base = { id: member.id, member: member.account, licence: member.licence, linked: member.linked, keyHint: member.key ? member.key.slice(-4) : '' };
        if (!member.key) return { ...base, status: 'unreadable' };
        if (reply.error) return { ...base, status: 'unavailable' };
        if (reply.status === 404) return { ...base, status: 'invalid' };
        const session = reply.result.session || {}, state = session.state || {};
        const lastSeen = num(session.lastSeen) === null ? null : session.lastSeen * 1000;
        const history = Array.isArray(state.betHistory) ? state.betHistory : [];
        const settled = history.filter(bet => bet.outcome === 'WIN' || bet.outcome === 'LOSS');
        const running = !!session.online && state.botEnabled === true;
        return {
            ...base,
            status: !lastSeen ? 'never' : running ? 'running' : session.online ? 'connected' : 'offline',
            online: !!session.online, running, lastSeen,
            mode: state.bettingMode || null, modeName: MODE_NAMES[state.bettingMode] || null,
            // Follow the auto tip (extension 3.8+ reports it; null = an older extension that does not say).
            followTip: typeof state.followTip === 'boolean' ? state.followTip : null,
            // Which rounds it bets when following: PLAY, or WAIT (extension 3.10+). Older ones only follow PLAY.
            tipSide: state.followTip === true ? (state.tipSide === 'WAIT' ? 'WAIT' : 'PLAY') : null,
            // Over 1.5 and Under 1.5 follow the tip from extension 3.9; NG never has a PLAY / WAIT.
            tipApplies: ['1X2', 'O25', 'GG'].includes(state.bettingMode)
                || (['OU', 'UN'].includes(state.bettingMode) && versionAtLeast(state.extensionVersion, [3, 9])),
            baseStake: num(state.baseStake), takeProfit: num(state.takeProfit), stopLoss: num(state.stopLoss),
            maxLossStreak: num(state.maxLossStreak), maxStake: num(state.maxStake),
            profit: num(state.totalProfit), lossStreak: num(state.localLossStreak) || 0, lostToRecover: num(state.streakLoss) || 0,
            winStreak: num(state.winStreak) || 0, worstLossStreak: num(state.maxLossStreakRec) || 0,
            wins: settled.filter(bet => bet.outcome === 'WIN').length, losses: settled.filter(bet => bet.outcome === 'LOSS').length,
            pendingBet: state.pendingBet || null,
            bets: history.slice(0, 10),
            waitingCommands: Array.isArray(session.pending) ? session.pending.map(c => c.type) : [],
            extensionVersion: state.extensionVersion || null
        };
    }
    let overviewCache = null;
    async function overview(now = Date.now()) {
        if (overviewCache && now - overviewCache.at < 5000) return overviewCache.value;
        const members = memberKeys();
        const replies = new Array(members.length);
        // A few at a time: the football service answers each status from memory.
        for (let i = 0; i < members.length; i += 5) {
            await Promise.all(members.slice(i, i + 5).map(async (member, j) => {
                if (!member.key) { replies[i + j] = {}; return; }
                try { replies[i + j] = await call('status', { key: member.key }); }
                catch (error) { if (error.status === 503 && /secret|not configured/.test(error.message)) throw error; replies[i + j] = { error: error.message }; }
            }));
        }
        if (members.length && replies.every(reply => reply.error)) throw failure('The virtual football service did not answer. Check that it is running, then refresh.', 503);
        const rows = members.map((member, index) => monitorRow(member, replies[index], now));
        const order = { running: 0, connected: 1, offline: 2, never: 3, invalid: 4, unavailable: 5, unreadable: 6 };
        rows.sort((a, b) => order[a.status] - order[b.status] || (b.lastSeen || 0) - (a.lastSeen || 0) || a.member.localeCompare(b.member));
        const live = replies.find(reply => reply?.status === 200)?.result || {};
        const watched = rows.filter(row => row.profit !== null && row.profit !== undefined && row.status !== 'never');
        const value = {
            generatedAt: now,
            round: live.round ? { week: live.round.week || null } : null,
            marketLossStreaks: live.lossStreaks || null,
            totals: {
                members: rows.length,
                running: rows.filter(row => row.status === 'running').length,
                connected: rows.filter(row => row.online).length,
                profit: watched.reduce((sum, row) => sum + row.profit, 0),
                inProfit: watched.filter(row => row.profit > 0).length,
                inLoss: watched.filter(row => row.profit < 0).length,
                waitingToSettle: rows.filter(row => row.pendingBet).length
            },
            rows
        };
        overviewCache = { at: now, value };
        return value;
    }

    return {
        overview,
        // Owner: Start or Stop one member's extension from the monitor. id is the row's key hash.
        async ownerCommand(id, type) {
            type = String(type || '').toUpperCase();
            if (!['START', 'STOP'].includes(type)) throw failure('Choose Start or Stop.');
            const member = memberKeys().find(entry => entry.id === id);
            if (!member || !member.key) throw failure('That member is no longer on the monitor.', 404);
            const { status, result } = await call('command', { key: member.key, type });
            if (status !== 200) throw failure(result.error || 'The command was not accepted.', status === 404 ? 409 : 400);
            overviewCache = null;
            return { queued: true, type };
        },
        // Owner: issue (or renew) a licence key for an account, valid for `months` x 30 days. Renewing early
        // adds them after the current end date unless keepDays is false.
        // An account keeps the same key when renewed, so the member does not need to re-enter it.
        async issueLicence(account, months, keepDays = true) {
            months = Number.parseInt(months, 10);
            if (!Number.isInteger(months) || months < 1 || months > 12) throw failure('Choose 1 to 12 months.');
            const current = licenceOf(account);
            const key = current && !current.revoked_at ? vault.open(current.encrypted_key) : `vf_${crypto.randomBytes(24).toString('base64url')}`;
            const expiresAt = require('./plan-renewal').endsAt(current?.expires_at, months * 30, { keep: keepDays && !current?.revoked_at });
            const { status, result } = await call('licence', { action: 'grant', key, account, expiresAt });
            if (status !== 200) throw failure(result.error || 'The virtual football service did not accept the licence.', 503);
            db.exec('BEGIN IMMEDIATE');
            try {
                db.prepare(`INSERT INTO site_virtual_licences VALUES (?,?,?,?,?,NULL)
                    ON CONFLICT(account) DO UPDATE SET key_hash=excluded.key_hash, encrypted_key=excluded.encrypted_key,
                    expires_at=excluded.expires_at, issued_at=excluded.issued_at, revoked_at=NULL`)
                    .run(account, hashKey(key), vault.seal(key), expiresAt, Date.now());
                linkKey(account, key);       // the member's dashboard works without pasting the key
                db.exec('COMMIT');
            } catch (error) { db.exec('ROLLBACK'); throw error; }
            return { key, expiresAt };
        },
        // Owner: revoke an account's licence. Its extension stops on the next check.
        async revokeLicence(account) {
            const row = licenceOf(account);
            if (!row || row.revoked_at) return { revoked: false };
            const key = vault.open(row.encrypted_key);
            const { status, result } = await call('licence', { action: 'revoke', key });
            if (status !== 200) throw failure(result.error || 'The virtual football service did not confirm the revocation.', 503);
            db.prepare('UPDATE site_virtual_licences SET revoked_at = ? WHERE account = ?').run(Date.now(), account);
            db.prepare('DELETE FROM site_virtual_automation_links WHERE account = ? AND key_hash = ?').run(account, row.key_hash);
            return { revoked: true };
        },
        licences() {
            const now = Date.now();
            return db.prepare('SELECT account, encrypted_key, expires_at, issued_at, revoked_at FROM site_virtual_licences ORDER BY expires_at DESC').all()
                .map(row => {
                    let hint = '';
                    try { hint = vault.open(row.encrypted_key).slice(-4); } catch { /* unreadable key: no hint */ }
                    return { email: row.account, expiresAt: row.expires_at, issuedAt: row.issued_at, revokedAt: row.revoked_at || null,
                        status: row.revoked_at ? 'revoked' : row.expires_at > now ? 'active' : 'expired', keyHint: hint };
                });
        },
        // Member: their own active issued key, to paste into the extension.
        memberKey(account) {
            const row = activeLicence(account);
            return row ? { key: vault.open(row.encrypted_key), expiresAt: row.expires_at } : null;
        },
        licenceSummary(account) {
            const row = licenceOf(account);
            return row ? { expiresAt: row.expires_at, status: row.revoked_at ? 'revoked' : row.expires_at > Date.now() ? 'active' : 'expired' } : null;
        },
        async status(account) {
            const key = keyFor(account);
            if (!key) return { linked: false };
            const { status, result } = await call('status', { key });
            if (status === 404) return { linked: true, keyValid: false, keyHint: key.slice(-4) };
            if (status !== 200) throw failure(result.error || 'Virtual automation status is unavailable.', 503);
            return { linked: true, keyValid: true, keyHint: key.slice(-4), ...result };
        },
        async link(account, key) {
            key = String(key || '').trim();
            if (!KEY_PATTERN.test(key)) throw failure('Enter the licence key from your virtual football extension.');
            const existing = db.prepare('SELECT account FROM site_virtual_automation_links WHERE key_hash = ?').get(hashKey(key));
            if (existing && existing.account !== account) throw failure('This licence key is already linked to another account.', 409);
            const { status } = await call('status', { key });
            if (status !== 200) throw failure('That licence key is not recognised by the virtual football service.');
            db.prepare(`INSERT INTO site_virtual_automation_links VALUES (?,?,?,?)
                ON CONFLICT(account) DO UPDATE SET key_hash=excluded.key_hash, encrypted_key=excluded.encrypted_key, linked_at=excluded.linked_at`)
                .run(account, hashKey(key), vault.seal(key), Date.now());
            return { linked: true };
        },
        unlink(account) {
            db.prepare('DELETE FROM site_virtual_automation_links WHERE account = ?').run(account);
            return { linked: false };
        },
        async command(account, input = {}) {
            const type = String(input.type || '').toUpperCase();
            if (!COMMANDS.includes(type)) throw failure('Unknown command.');
            const key = keyFor(account);
            if (!key) throw failure('Link your virtual football licence key first.', 409);
            const { status, result } = await call('command', { key, type, value: input.value });
            if (status !== 200) throw failure(result.error || 'The command was not accepted.', status === 404 ? 409 : 400);
            return result;
        }
    };
}

module.exports = { createVirtualAutomation };

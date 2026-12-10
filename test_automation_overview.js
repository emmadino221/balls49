'use strict';
// Owner dashboard: read-only summary of every member's automation session.
const test = require('node:test'), assert = require('node:assert/strict');
const { buildOverview } = require('./automation-overview');

const NOW = Date.UTC(2026, 11, 9, 12);
const id = n => `user_ext_${String(n).repeat(32).slice(0, 32)}`;
const session = ({ halted = true, seen = 0, balance = null, profit = 0, games = {}, steps = {}, controller = 'extension' } = {}) => ({
    stats: { isHalted: halted, haltReason: halted ? 'Stopped by user' : '', liveAccountBalance: balance ?? 0, balanceAt: balance === null ? 0 : NOW - 60000,
        totalReturned: profit, wins: 3, losses: 2, currentLossStreak: 1 },
    config: { enabledGames: Object.fromEntries(Object.keys(games).map(k => [k, true])), initialStakes: games, maxSteps: { sum: 8 }, dailyLossLimit: false },
    martingaleState: Object.fromEntries(Object.entries(steps).map(([k, step]) => [k, { localStep: step }])),
    masterState: { step: 1 },
    automationControl: { controller, executorAt: seen }
});

test('each member gets one row with status, balance, profit and the markets they automate', () => {
    const storeUsers = [
        { clientId: id(1), accountEmail: 'run@x.com', revokedAt: null, expiresAt: NOW + 86400000 },
        { clientId: id(2), accountEmail: 'idle@x.com', revokedAt: null, expiresAt: NOW + 86400000 },
        { clientId: id(3), accountEmail: 'new@x.com', revokedAt: null, expiresAt: NOW + 86400000 },
        { clientId: id(4), accountEmail: 'gone@x.com', revokedAt: '2026-12-01', expiresAt: 0 },
        { clientId: id(5), accountEmail: 'away@x.com', revokedAt: null, expiresAt: NOW + 86400000 }
    ];
    const live = {
        [id(1)]: session({ halted: false, seen: NOW - 3000, balance: 52000, profit: 2000, games: { sum: 200, color: 100, u4: 0 }, steps: { sum: 3, color: 1 } }),
        [id(2)]: session({ seen: NOW - 5000, balance: 10000.5 }),
        [id(5)]: session({ halted: false, seen: NOW - 60000, balance: 7000, profit: -500 }),
        user_owner_main: session({ halted: false, seen: NOW - 1000, balance: 90000 })
    };
    const saved = { [id(4)]: session({ balance: 100 }) };
    const view = buildOverview({ storeUsers, live, saved, ownerClientId: 'user_owner_main', now: NOW });
    const byMember = Object.fromEntries(view.rows.map(r => [r.member, r]));

    assert.equal(byMember['run@x.com'].status, 'running');
    assert.deepEqual(byMember['run@x.com'].markets.map(m => [m.name, m.stake, m.step]), [['Rainbow', 100, 1], ['High / Low', 200, 3]]);
    assert.equal(byMember['run@x.com'].balance, 52000);
    assert.equal(byMember['idle@x.com'].status, 'connected');
    assert.equal(byMember['away@x.com'].status, 'running-offline');      // switched on, but Bet9ja tab not checking in
    assert.equal(byMember['new@x.com'].status, 'never');
    assert.equal(byMember['new@x.com'].balance, null);
    assert.equal(byMember['gone@x.com'].access, 'revoked');                // revoked but a saved session: still listed
    assert.equal(byMember['gone@x.com'].online, false);                    // saved sessions are never "online"
    assert.equal(byMember['You (owner)'].access, 'owner');

    // Running and connected first; never-connected last.
    assert.deepEqual(view.rows.map(r => r.status), ['running', 'running', 'running-offline', 'connected', 'offline', 'never']);
    // Totals leave out the owner's own session.
    assert.deepEqual(view.totals, { members: 4, connected: 2, running: 1, paused: 0, connectedBalance: 62000.5, inProfit: 1, inLoss: 1 });
});

test('revoked or expired members without a session are left out', () => {
    const view = buildOverview({ storeUsers: [
        { clientId: id(6), accountEmail: 'old@x.com', revokedAt: '2026-01-01', expiresAt: 0 },
        { clientId: id(7), accountEmail: 'lapsed@x.com', revokedAt: null, expiresAt: NOW - 1 }
    ], now: NOW });
    assert.equal(view.rows.length, 0);
});

test('building the overview never changes a session', () => {
    const s = session({ halted: false, seen: NOW - 999999, balance: 5 });
    const before = JSON.stringify(s);
    buildOverview({ storeUsers: [], live: { [id(8)]: s }, now: NOW });
    assert.equal(JSON.stringify(s), before);
});

test('the worker and website expose the overview only to the owner', () => {
    const source = require('fs').readFileSync(require('path').join(__dirname, 'bot.js'), 'utf8');
    assert.ok(source.includes("if (data.action === 'automation-overview') {"));
    assert.ok(source.includes("'GET /admin/automation-overview'"));
    const route = source.slice(source.indexOf("if (parsedUrl.pathname === '/admin/automation-overview'"));
    assert.ok(route.startsWith("if (parsedUrl.pathname === '/admin/automation-overview' && req.method === 'GET') {\n        if (!siteSession(req)?.admin) return sendJson(res, 401")
        || route.replace(/\r\n/g, '\n').startsWith("if (parsedUrl.pathname === '/admin/automation-overview' && req.method === 'GET') {\n        if (!siteSession(req)?.admin) return sendJson(res, 401"));
});

test('a member playing only the BZ Single Rollover shows it as a market with its bets won / lost', () => {
    const { buildOverview } = require('./automation-overview');
    const session = { stats: { isHalted: false, wins: 0, losses: 0 }, automationControl: { executorAt: Date.now() },
        config: { enabledGames: {}, initialStakes: {}, rollover: { enabled: true, baseStake: 100, lossSteps: 4 } },
        rollover: { phase: 'PLAYING', doublings: 1, run: { stakeStart: 166, stake: 182, played: 1, length: 10 }, betWins: 7, betLosses: 2, history: [] } };
    const before = JSON.stringify(session);
    const [row] = buildOverview({ storeUsers: [{ clientId: 'c1', accountEmail: 'roll@x.com', expiresAt: Date.now() + 1e6 }], live: { c1: session } }).rows;
    assert.deepEqual(row.markets.map(m => [m.key, m.name, m.stake, m.step, m.maxSteps, m.draw]), [['rollover', 'BZ Single Rollover', 182, 2, 4, { played: 1, length: 10 }]]);
    assert.deepEqual([row.wins, row.losses, row.rolloverWins, row.rolloverLosses], [7, 2, 7, 2]);
    assert.equal(JSON.stringify(session), before);              // read only
    session.config.rollover.enabled = false;
    assert.deepEqual(buildOverview({ live: { c1: session } }).rows[0].markets, []);
});

test('names and email addresses show only their first three letters', () => {
    const { maskName, maskEmail } = require('./automation-overview');
    assert.equal(maskEmail('chioma.eze@gmail.com'), 'chi******@gmail.com');
    assert.equal(maskEmail('ab@x.com'), 'a***@x.com');                  // very short: one letter
    assert.equal(maskEmail('Unlinked session'), 'Unlinked session');   // a label, not an address
    assert.equal(maskName('Tunde Bello'), 'Tun******');
    assert.equal(maskName(null), null);
});

test('each row carries the member\'s recent bet slips as plain picks, newest first', () => {
    const { buildOverview } = require('./automation-overview');
    const history = Array.from({ length: 30 }, (_, i) => ({ drawId: String(900 - i), at: 1000 - i,
        games: [{ game: 'rainbow', unitStake: 100, stake: 100, selections: { topColors: ['red'], probabilities: { red: .5 } }, result: i ? 'WIN' : 'PENDING' }] }));
    const session = { stats: { isHalted: true }, config: {}, automationHistory: history };
    const [row] = buildOverview({ live: { c1: session } }).rows;
    assert.equal(row.slips.length, 20);
    assert.deepEqual(row.slips[0], { drawId: '900', at: 1000, games: [{ game: 'rainbow', selections: ['red'], stake: 100, unitStake: 100, result: 'PENDING' }] });
    assert.deepEqual(buildOverview({ storeUsers: [{ clientId: 'n', accountEmail: 'a@b.c', expiresAt: Date.now() + 1e6 }] }).rows[0].slips, []);
});

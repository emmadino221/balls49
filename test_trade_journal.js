'use strict';
// Betting journal: each account sees and changes only its own sessions.
const test = require('node:test'), assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { createTradeJournal, normalizeEntry } = require('./trade-journal');

const NOW = Date.UTC(2026, 11, 7, 12);
const valid = (extra = {}) => ({ playedAt: NOW - 3600000, market: 'hilo', startCapital: 10000, endCapital: 12500.555,
    baseStake: 100, maxStep: 4, bets: 20, wins: 11, mood: 'calm', followedPlan: true, note: '  steady  ', ...extra });

test('a valid session is cleaned and its profit worked out', () => {
    const { entry, error } = normalizeEntry(valid(), NOW);
    assert.equal(error, undefined);
    assert.deepEqual(entry, { playedAt: NOW - 3600000, market: 'hilo', startCapital: 10000, endCapital: 12500.56, profit: 2500.56,
        baseStake: 100, staking: 'martingale', maxStep: 4, bets: 20, wins: 11, mood: 'calm', followedPlan: true, note: 'steady' });
    assert.equal(normalizeEntry(valid({ staking: 'accumulating' }), NOW).entry.staking, 'accumulating');
    assert.equal(normalizeEntry(valid({ staking: 'fibonacci' }), NOW).entry.staking, 'martingale');
    assert.equal(normalizeEntry(valid({ endCapital: 4000 }), NOW).entry.profit, -6000);
    const optional = normalizeEntry(valid({ bets: '', wins: undefined, mood: 'angry', followedPlan: 'yes' }), NOW).entry;
    assert.deepEqual([optional.bets, optional.wins, optional.mood, optional.followedPlan], [null, null, null, null]);
});

test('bad sessions are refused with a message the member can act on', () => {
    const error = extra => normalizeEntry(valid(extra), NOW).error;
    assert.match(error({ market: 'lotto' }), /market/);
    assert.match(error({ startCapital: 0 }), /starting capital/);
    assert.match(error({ baseStake: 20000 }), /base stake cannot be more/);
    assert.match(error({ maxStep: 0 }), /martingale step/);
    assert.match(error({ maxStep: 2.5 }), /martingale step/);
    assert.match(error({ wins: 30 }), /cannot be more than bets/);
    assert.match(error({ playedAt: NOW + 3 * 86400000 }), /when you played/);
    assert.match(error({ endCapital: -1 }), /ending capital/);
    assert.equal(normalizeEntry(null, NOW).error, 'The journal entry is missing.');
});

test('accounts are kept apart; edit, delete one and delete all work only on your own', () => {
    const journal = createTradeJournal(new DatabaseSync(':memory:'));
    const a = journal.save('a@x.com', valid(), NOW).entry;
    journal.save('a@x.com', valid({ playedAt: NOW - 60000, market: 'rainbow' }), NOW);
    journal.save('b@x.com', valid(), NOW);
    assert.deepEqual(journal.list('a@x.com').map(e => e.market), ['rainbow', 'hilo']);   // newest first
    assert.equal(journal.list('b@x.com').length, 1);

    // Another account cannot edit or delete it.
    assert.equal(journal.save('b@x.com', { ...valid({ endCapital: 1 }), id: a.id }, NOW).status, 404);
    assert.equal(journal.remove('b@x.com', a.id), 0);
    assert.equal(journal.list('a@x.com').find(e => e.id === a.id).profit, 2500.56);

    const edited = journal.save('a@x.com', { ...valid({ endCapital: 9000 }), id: a.id }, NOW + 1).entry;
    assert.equal(edited.profit, -1000);
    assert.equal(journal.list('a@x.com').length, 2);

    assert.equal(journal.remove('a@x.com', a.id), 1);
    assert.equal(journal.list('a@x.com').length, 1);
    assert.equal(journal.clear('a@x.com'), 1);
    assert.equal(journal.list('a@x.com').length, 0);
    assert.equal(journal.list('b@x.com').length, 1);
});

test('the worker exposes the journal routes and clears a deleted account', () => {
    const source = require('fs').readFileSync(require('path').join(__dirname, 'bot.js'), 'utf8');
    for (const route of ['GET /account/journal', 'POST /account/journal', 'POST /account/journal/delete', 'POST /account/journal/clear']) {
        assert.ok(source.includes(`'${route}'`), route);
    }
    assert.ok(source.includes("if (data?.confirm !== 'DELETE')"));
    assert.ok(source.includes('tradeJournal.clear(email);'));
});

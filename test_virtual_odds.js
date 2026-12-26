'use strict';
// Virtual football: the bookmaker's odds beside each pick, and each day's longest losing streak averaged.
const test = require('node:test'), assert = require('node:assert/strict'), crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { createVirtualFootball } = require('./virtual-football');
const secret = 'test-secret-with-more-than-thirty-two-characters';
process.env.VIRTUAL_FEED_SECRET = secret;
const DAY = 86400000;
const round = n => n.toString(16).padStart(32, '0');
const base = { week: 'Wk 1', pick: 'HOME', goals15: 'OVER', btts: 'GG', confidence: 60, bttsConfidence: 55, over15Confidence: 80, over25Confidence: 55, winOdds: 1.85, status: 'UPCOMING', score: null };
let stamp = Date.now() - 30000;
function feed(app, matches) {
    const body = JSON.stringify({ version: 1, sourceId: 'virtual-tests', sourceAt: Date.now(), matches }), timestamp = String(++stamp);
    return app.ingest(body, { 'x-virtual-timestamp': timestamp, 'x-virtual-signature': crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex') });
}
const create = () => { const db = new DatabaseSync(':memory:'); return { db, app: createVirtualFootball(db) }; };

test('every market carries its own odds into the results', () => {
    const { app } = create(), createdAt = Date.now() - 60000, prices = { over: 1.33, under: 3.33, over25: 2.08, gg: 1.92, ng: 1.88 };
    const rows = [{ id: 1, selectedMarkets: ['win', 'over', 'over25', 'gg'] }, { id: 2, selectedMarkets: ['over'] }, { id: 3, selectedMarkets: ['under', 'ng'], goals15: 'UNDER', btts: 'NG' }]
        .map(row => ({ ...base, ...row, home: `H${row.id}`, away: `A${row.id}`, createdAt, roundId: round(1), prices }));
    feed(app, rows);
    assert.deepEqual(app.view().matches.find(m => m.id.endsWith(':1')).prices, prices);
    feed(app, rows.map(row => ({ ...row, status: 'REPORTED', score: '2-1' })));
    const { markets } = app.history();
    const odds = market => markets[market].groups[0].rows.map(row => row.odds);
    assert.deepEqual([odds('win'), odds('over'), odds('over25'), odds('under'), odds('gg'), odds('ng')], [[1.85], [1.33, 1.33], [2.08], [3.33], [1.92], [1.88]]);
});

test('odds are frozen, a bad price never stops the feed, and older matches are filled in once', () => {
    const { app } = create(), createdAt = Date.now() - 60000;
    const match = { ...base, id: 1, home: 'H', away: 'A', createdAt, roundId: round(1), selectedMarkets: ['gg'] };
    const prices = () => app.view().matches[0].prices;
    feed(app, [match]);
    assert.equal(prices(), undefined);
    feed(app, [{ ...match, prices: { over: 0, under: null, over25: 'x', gg: 1 } }]);
    assert.equal(prices(), undefined, 'nothing usable');
    feed(app, [{ ...match, prices: { gg: 1.9, ng: null } }]);
    assert.deepEqual(prices(), { gg: 1.9 });
    feed(app, [{ ...match, prices: { gg: 2.5, ng: 1.5 } }]);
    assert.deepEqual(prices(), { gg: 1.9 }, 'the odds at the time of the pick stay');
});

test('the average is each finished day\'s longest losing streak, by Nigerian days', () => {
    const { db, app } = create();
    const midnight = Math.floor((Date.now() + 3600000) / DAY) * DAY - 3600000;   // today's start in Nigeria
    const add = db.prepare('INSERT INTO site_virtual_matches VALUES (?,?,?)');
    let id = 0;
    // One Win round a minute; `lost` says which rounds of the day lose.
    const day = (ago, rounds, lost) => { for (let i = 0; i < rounds; i++) {
        const createdAt = midnight - ago * DAY + i * 60000;
        add.run(`t:${++id}`, createdAt, JSON.stringify({ ...base, id: `t:${id}`, home: 'H', away: 'A', createdAt, roundId: round(id), selectedMarkets: ['win'], status: 'REPORTED', score: lost(i) ? '0-1' : '1-0' }));
    } };
    assert.deepEqual(create().app.dailyAverages(), { days: 0, from: null, to: null, markets: {} });
    day(3, 20, i => i >= 4 && i < 9);      // 5 in a row
    day(2, 20, i => i < 8);                // 8 in a row: the day before did not end with a loss
    day(1, 5, () => true);                 // cut short: left out
    day(0, 20, () => true);                // today: left out
    // Asked an hour later, unless that is already tomorrow.
    const later = Date.now() + 3600001;
    if (Math.floor((later + 3600000) / DAY) * DAY - 3600000 !== midnight) return;   // the last hour of the day
    const averages = app.dailyAverages({ now: later, leastRounds: 10 });
    const name = ago => new Date(midnight - ago * DAY + 3600000).toISOString().slice(0, 10);
    assert.deepEqual(averages, { days: 2, from: name(3), to: name(2), markets: { win: { average: 6.5, days: 2 } } });
    // A cleared history starts again.
    db.prepare('INSERT INTO site_virtual_history_epoch VALUES (1,?)').run(midnight);
    assert.equal(app.dailyAverages({ now: later, leastRounds: 10 }).days, 0);
});

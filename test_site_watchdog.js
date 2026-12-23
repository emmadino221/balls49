'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { createSiteWatchdog } = require('./site-watchdog');
const quiet = { warn() {}, error() {} }, minute = 60000;

test('one alert per outage, after five minutes, and one when it is back', async () => {
    let t = 0; const sent = [];
    const dog = createSiteWatchdog({ send: async x => { sent.push(x); return true; }, now: () => t, log: quiet });
    await dog.note(false); t = 4 * minute; await dog.note(false);
    assert.equal(sent.length, 0, 'a short restart is not reported');
    await dog.note(true); t = 6 * minute; await dog.note(false);
    assert.equal(sent.length, 0, 'the count starts again after an answer');
    t = 11 * minute; await dog.note(false); t = 40 * minute; await dog.note(false);
    assert.equal(sent.length, 1); assert.match(sent[0], /not answering/);
    t = 46 * minute; await dog.note(true); await dog.note(true);
    assert.equal(sent.length, 2); assert.match(sent[1], /back/); assert.match(sent[1], /40 minutes/);
});
test('an alert Telegram did not take is tried again a minute later', async () => {
    let t = 0, tries = 0;
    const dog = createSiteWatchdog({ send: async () => ++tries > 1, now: () => t, log: quiet });
    await dog.note(false); t = 5 * minute; await dog.note(false); await dog.note(false);
    assert.equal(tries, 1);
    t = 6 * minute; await dog.note(false); t = 9 * minute; await dog.note(false);
    assert.equal(tries, 2);
});

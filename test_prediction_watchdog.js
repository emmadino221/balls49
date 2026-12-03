'use strict';
// Prediction watchdog: one alert per stall, the right cause, and a recovery message.
const assert = require('assert');
const { createPredictionWatchdog } = require('./prediction-watchdog');

(async () => {
    let t = 0; const sent = [], quiet = { warn() {}, error() {} };
    const minute = 60000, flush = () => new Promise(r => setImmediate(r));
    const dog = createPredictionWatchdog({ send: async text => { sent.push(text); return true; }, minutes: 10, now: () => t, log: quiet });

    // New draws every 5 minutes: no alert.
    for (let id = 1; id <= 4; id++) { dog.noteSnapshot(id); t += 5 * minute; assert.equal(dog.check(), false); }
    // Worker keeps sending the same draw: stuck, alert once after 10 minutes.
    dog.noteSnapshot(4); t += 6 * minute; dog.noteSnapshot(4);
    assert.equal(dog.check(), true); await flush();
    assert.equal(sent.length, 1); assert.match(sent[0], /still sending updates/); assert.match(sent[0], /draw 4/);
    t += 30 * minute; dog.noteSnapshot(4); assert.equal(dog.check(), false); await flush();
    assert.equal(sent.length, 1, 'no repeat alerts during the same stall');
    // A new draw arrives: recovery message.
    dog.noteSnapshot(5); await flush();
    assert.equal(sent.length, 2); assert.match(sent[1], /back/); assert.match(sent[1], /draw 5/);
    // Worker goes completely silent: different cause.
    t += 11 * minute; assert.equal(dog.check(), true); await flush();
    assert.match(sent[2], /heard nothing from the prediction worker for 11 minutes/);

    // Website starts and never hears from the worker.
    let t2 = 0; const sent2 = [];
    const fresh = createPredictionWatchdog({ send: async x => sent2.push(x), now: () => t2, log: quiet });
    t2 = 9 * minute; assert.equal(fresh.check(), false);
    t2 = 10 * minute; assert.equal(fresh.check(), true); await flush();
    assert.match(sent2[0], /since the website started/);

    // A failing Telegram send does not throw.
    let t3 = 0;
    const broken = createPredictionWatchdog({ send: async () => { throw new Error('offline'); }, now: () => t3, log: quiet });
    t3 = 20 * minute; assert.equal(broken.check(), true); await flush();
    console.log('prediction watchdog tests passed');
})().catch(error => { console.error(error); process.exit(1); });

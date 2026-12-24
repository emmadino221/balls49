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

    // Predictions keep arriving but every game skips: one alert after 5 draws, one message when picks return.
    const sent4 = [];
    const skips = createPredictionWatchdog({ send: async x => sent4.push(x), now: () => 0, log: quiet });
    skips.noteSnapshot(1, true);
    for (let id = 2; id <= 5; id++) { skips.noteSnapshot(id, false); skips.noteSnapshot(id, false); }
    skips.noteSnapshot(undefined, false);
    await flush(); assert.equal(sent4.length, 0, 'four skipped draws, repeats and the wait between draws do not count');
    for (let id = 6; id <= 40; id++) skips.noteSnapshot(id, false);
    await flush(); assert.equal(sent4.length, 1); assert.match(sent4[0], /Every game is skipping/); assert.match(sent4[0], /draw 6/);
    skips.noteSnapshot(41, true); skips.noteSnapshot(42, true);
    await flush(); assert.equal(sent4.length, 2); assert.match(sent4[1], /after 39 draws/);

    // bot.js: which live predictions count as "every game skips".
    const source = require('fs').readFileSync(require('path').join(__dirname, 'bot.js'), 'utf8').replace(/\r\n/g, '\n');
    const cut = name => { const at = source.indexOf(`function ${name}(`); return source.slice(at, source.indexOf('\n}\n', at) + 3); };
    const betzeroSingle = require('./betzero-single');
    const hasAnyPick = new Function('betzeroSingle', 'bet49Numbers', `${cut('publicLivePicks')}\n${cut('hasAnyPick')}\nreturn hasAnyPick;`)(betzeroSingle, v => Array.isArray(v) ? v : []);
    const none = { betzeroStatus: 'SKIP', unlikely4: [], bet49Pick: [], betzeroSinglePick: 'SKIP', rainbowStatus: 'SKIP', topColor: null,
        totalColorPred: { status: 'SKIP' }, totalColor1Pred: { status: 'SKIP' }, hiloStatus: 'SKIP', sumRange: 'SKIP' };
    assert.equal(hasAnyPick(none), false); assert.equal(hasAnyPick(undefined), false);
    for (const one of [{ betzeroStatus: 'ACTIVE', unlikely4: [{ number: 4 }] }, { bet49Pick: [47] }, { betzeroSinglePick: 18 }, { rainbowStatus: 'ACTIVE', topColor: { name: 'red' } },
        { totalColorPred: { status: 'ACTIVE' } }, { totalColor1Pred: { status: 'ACTIVE' } }, { hiloStatus: 'ACTIVE', sumRange: 'LOW' }])
        assert.equal(hasAnyPick({ ...none, ...one }), true, JSON.stringify(one));
    console.log('prediction watchdog tests passed');
})().catch(error => { console.error(error); process.exit(1); });

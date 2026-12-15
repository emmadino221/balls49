'use strict';
// predictions.json must stay byte-identical to the old full save while only changing records are re-serialized.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const retiredMarkets = require('./retired-markets');
const { createHistoryWriter } = require('./history-writer');

const fullSave = log => JSON.stringify(retiredMarkets.clean(log), null, 2);
const record = (drawId, settled = true) => ({
    drawId, timestamp: `2026-12-15T10:${String(drawId % 60).padStart(2, '0')}:00Z`,
    predicted: { betzero: [1, 2, 3, 4], bet49: [drawId % 49 + 1], rainbow: 'red', note: 'line\nbreak "quoted"' },
    result: settled ? { balls: [5, 6, 7, 8, 9, 10], betzero: 'WIN', bet49: 'LOSS' } : null
});

test('output is byte-identical to the full save, including empty and odd histories', () => {
    const writer = createHistoryWriter({ hotRecords: 2, verifyPerSave: 1 });
    assert.equal(writer.render([]).toString(), fullSave([]));
    const odd = [record(1), null, 7, 'text', [], {}, { drawId: 2, unified: 'x', totalColor2Pred: { a: 1 }, result: {} }];
    assert.equal(writer.render(odd).toString(), fullSave(odd));
    assert.equal(createHistoryWriter().render(['unified', { market: 'totalColor2' }]).toString(), fullSave(['unified', { market: 'totalColor2' }]));
});

test('new records, settlements and recent edits are saved immediately', () => {
    const writer = createHistoryWriter({ hotRecords: 3, verifyPerSave: 0 });
    const log = Array.from({ length: 20 }, (_, i) => record(100 - i));
    log[15].result = null;                                             // an old unsettled record
    assert.equal(writer.render(log).toString(), fullSave(log));
    log.unshift(record(101, false));                                   // new prediction
    assert.equal(writer.render(log).toString(), fullSave(log));
    log[0].result = { balls: [1, 2, 3, 4, 5, 6], betzero: 'LOSS' };     // its settlement
    log[16].result = { balls: [1, 2, 3, 4, 5, 6], betzero: 'WIN' };     // late settlement of the old one
    log[1].tip = { bet49: 'PLAY' };                                    // edit inside the hot window
    assert.equal(writer.render(log).toString(), fullSave(log));
});

test('an unexpected edit to an old settled record reaches the file within one verification round', () => {
    const writer = createHistoryWriter({ hotRecords: 2, verifyPerSave: 5 });
    const log = Array.from({ length: 22 }, (_, i) => record(500 - i));
    writer.render(log);
    log[18].predicted.rainbow = 'blue';
    let saves = 0, output;
    do { output = writer.render(log).toString(); saves++; } while (output !== fullSave(log) && saves < 10);
    assert.equal(output, fullSave(log));
    assert.ok(saves <= Math.ceil(log.length / 5), `took ${saves} saves`);
    log[19].predicted.rainbow = 'green';
    assert.equal(writer.render(log, { full: true }).toString(), fullSave(log));
});

test('a replaced history array is saved correctly', () => {
    const writer = createHistoryWriter({ hotRecords: 1, verifyPerSave: 0 });
    const log = Array.from({ length: 10 }, (_, i) => record(900 - i));
    writer.render(log);
    const merged = [...log].reverse().map(item => ({ ...item, merged: true }));
    assert.equal(writer.render(merged).toString(), fullSave(merged));
});

test('bot.js saves the history only through the writer', () => {
    const source = fs.readFileSync(path.join(__dirname, 'bot.js'), 'utf8');
    assert.ok(!source.includes('saveJSON(PREDICTIONS_FILE, predictionLog)'));
    assert.equal(source.match(/savePredictionLog\(predictionLog\);/g).length, 3);
});

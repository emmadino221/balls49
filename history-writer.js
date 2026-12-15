'use strict';
const retiredMarkets = require('./retired-markets');

// Builds predictions.json byte-for-byte as JSON.stringify(retiredMarkets.clean(log), null, 2)
// would, without re-serializing the whole history on every save.
//
// Each record's text is cached (as UTF-8 bytes) by object identity. Records that can still change
// are always re-serialized: the newest `hotRecords`, and any record without a result yet (late
// settlement can reach any of them). Older settled records reuse their cached text, and a rotating
// window of `verifyPerSave` of them is re-serialized each save, so an unexpected change to an old
// record still reaches the file within a bounded number of saves. render({ full: true }) skips the
// cache entirely.
const OPEN = Buffer.from('[\n  ');
const SEPARATOR = Buffer.from(',\n  ');
const CLOSE = Buffer.from('\n]');
const EMPTY = Buffer.from('[]');

function serializeRecord(record) {
    const kept = retiredMarkets.clean([record]);
    if (!kept.length) return null; // Dropped by the retired-market filter, as in the full save.
    const text = JSON.stringify(kept[0], null, 2);
    // JSON text never contains raw newlines inside strings, so re-indenting lines is exact.
    return Buffer.from(text === undefined ? 'null' : text.replace(/\n/g, '\n  '));
}

function createHistoryWriter({ hotRecords = 200, verifyPerSave = 200 } = {}) {
    let cache = new WeakMap();
    let verifyCursor = 0;

    function render(log, { full = false } = {}) {
        if (!Array.isArray(log)) throw new TypeError('Prediction history must be an array.');
        if (full) cache = new WeakMap();
        const count = log.length;
        const verifyCount = Math.min(verifyPerSave, count);
        const verifyStart = count ? verifyCursor % count : 0;
        const inVerifyWindow = index => ((index - verifyStart + count) % count) < verifyCount;
        const parts = [];
        for (let index = 0; index < count; index++) {
            const record = log[index];
            const cacheable = record !== null && typeof record === 'object';
            const cached = cacheable ? cache.get(record) : undefined;
            // Reuse only text captured after settlement: a late settlement must always be re-serialized.
            const reusable = cached && cached.settled && index >= hotRecords && !inVerifyWindow(index);
            let bytes;
            if (reusable) bytes = cached.bytes;
            else {
                bytes = serializeRecord(record);
                if (cacheable) cache.set(record, { bytes, settled: !!record.result });
            }
            if (bytes) parts.push(parts.length ? SEPARATOR : OPEN, bytes);
        }
        verifyCursor = count ? (verifyStart + verifyCount) % count : 0;
        if (!parts.length) return EMPTY;
        parts.push(CLOSE);
        return Buffer.concat(parts);
    }

    return { render };
}

module.exports = { createHistoryWriter, serializeRecord };

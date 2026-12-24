'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { fromDraws, winningColour, highLowSide } = require('./own-draw-statistics');

// 23:00 UTC is 00:00 in Nigeria.
const MIDNIGHT = Date.UTC(2026, 11, 14, 23, 0, 0);
const at = seconds => new Date(MIDNIGHT + seconds * 1000).toISOString();
const RED = [1, 4, 7, 2, 3, 49];        // red 3, blue 1, green 1 -> red; sum 66 -> LOW
const GREEN_HIGH = [48, 45, 42, 47, 1, 3]; // green 3 -> green; sum 186 -> HIGH
const TIE = [1, 2, 3, 4, 5, 6];         // 2/2/2 -> black; sum 21 -> LOW
const draw = (id, balls, seconds) => ({ id: String(id), dr: balls.join(','), timestamp: at(seconds) });

test('colour and High/Low rules', () => {
    assert.equal(winningColour(RED), 'red');
    assert.equal(winningColour(GREEN_HIGH), 'green');
    assert.equal(winningColour(TIE), 'black');
    assert.equal(highLowSide(RED), 'l');
    assert.equal(highLowSide(GREEN_HIGH), 'h');
    assert.equal(highLowSide([49, 48, 47, 1, 2, 3]), 'm'); // 150: neither HIGH (over 151) nor LOW (148 or less)
});

test('counts only draws since Nigeria midnight, up to the source draw', () => {
    const draws = [
        draw(100, GREEN_HIGH, -40),          // yesterday: not counted
        draw(101, RED, 10), draw(102, RED, 60), draw(103, GREEN_HIGH, 110),
        draw(104, GREEN_HIGH, 160), draw(105, TIE, 210),
        draw(106, RED, 260)                  // newer than the source: not used
    ];
    const stats = fromDraws(draws, 106);
    assert.equal(stats.available, true);
    assert.equal(stats.sourceDrawId, 105);
    assert.deepEqual(stats.colourTotals, { red: 2, blue: 0, green: 2, black: 1, windowSize: 5, windowFirstDrawId: 101 });
    assert.deepEqual(stats.highLow, { h: 2, l: 2, drawsCounted: 5, firstDrawId: 101 });
});

test('a MID draw ends both runs', () => {
    const mid = [49, 48, 30, 10, 7, 6]; // sum 150 -> MID
    assert.equal(highLowSide(mid), 'm');
    const draws = [draw(100, RED, -40), draw(101, RED, 10), draw(102, mid, 60), draw(103, RED, 110)];
    assert.deepEqual(fromDraws(draws, 104).highLow, { h: 0, l: 1, drawsCounted: 3, firstDrawId: 101 });
});

test('colour totals use the last 100 draws of the day', () => {
    const draws = [draw(1, RED, -40)];
    for (let i = 0; i < 150; i++) draws.push(draw(2 + i, i < 50 ? GREEN_HIGH : RED, 10 + i * 50));
    const stats = fromDraws(draws, 152);
    assert.equal(stats.colourTotals.windowSize, 100);
    assert.equal(stats.colourTotals.red, 100);
    assert.equal(stats.colourTotals.green, 0);
    assert.equal(stats.highLow.drawsCounted, 150);
    assert.equal(stats.highLow.h, 50);
});

test('refuses rather than guesses when history is incomplete', () => {
    assert.equal(fromDraws([draw(100, RED, -40), draw(101, RED, 10)], 103).reason, 'SOURCE_DRAW_MISSING');
    // Collector history starting at midnight (yesterday's draws already cleared) is complete.
    assert.equal(fromDraws([draw(101, RED, 40), draw(102, RED, 90)], 103).available, true);
    assert.equal(fromDraws([draw(100, RED, -40), draw(101, RED, 10), { id: '101', dr: TIE.join(','), timestamp: at(10) }], 102).reason, 'CONFLICTING_DRAW');
    assert.equal(fromDraws([{ id: '101', dr: RED.join(',') }], 102).reason, 'SOURCE_RESULT_TIME_MISSING');
});

test('missed draws restart the counting instead of stopping every pick until midnight', () => {
    // 200 draws, 126 missed (24 December 2026), then new ones: only the draws after the gap count.
    const before = Array.from({ length: 200 }, (_, i) => draw(1000 + i, GREEN_HIGH, 10 + i * 50));
    const after = Array.from({ length: 120 }, (_, i) => draw(1326 + i, RED, 10 + (326 + i) * 50));
    const one = fromDraws([...before, after[0]], 1327);
    assert.equal(one.available, true);
    assert.deepEqual([one.colourTotals.windowSize, one.colourTotals.red, one.colourTotals.green], [1, 1, 0]);
    assert.equal(one.highLow.firstDrawId, 1326);
    const live = require('./adaptive-rules').picks(one, 1327);
    assert.equal(live.betzero.length, 4);
    assert.ok(live.betzero.every(n => !RED.includes(n)));
    // 100 draws after the gap: the same values as if nothing had been missed.
    const full = fromDraws([...before, ...after], 1446), whole = fromDraws(after, 1446);
    assert.equal(full.colourTotals.windowSize, 100);
    assert.deepEqual(full, whole);
    // The draw just before the target is still required.
    assert.equal(fromDraws([...before, after[0]], 1328).reason, 'SOURCE_DRAW_MISSING');
});

// Optional check against Bet9ja's own values saved with past predictions (local data only).
test('matches saved Bet9ja colour and High/Low values', { skip: !fs.existsSync(path.join(__dirname, 'predictions.json')) && 'no predictions.json' }, () => {
    const log = JSON.parse(fs.readFileSync(path.join(__dirname, 'predictions.json'), 'utf8'));
    const draws = new Map();
    const collectorFile = path.join(__dirname, 'draws.json');
    if (fs.existsSync(collectorFile)) for (const d of JSON.parse(fs.readFileSync(collectorFile, 'utf8'))) draws.set(Number(d.id), d);
    for (const r of log) {
        if (r.result?.balls?.length === 6 && !draws.has(Number(r.drawId))) {
            draws.set(Number(r.drawId), { id: r.drawId, dr: r.result.balls.join(','),
                timestamp: r.settledAt || new Date(Date.parse(r.timestamp) + 50000).toISOString() });
        }
    }
    const all = [...draws.values()];
    // Whether our count reaches back to midnight. After missed draws it starts later than Bet9ja's, so
    // High/Low is compared only on complete days and colours only on those or with a full window.
    const wholeDay = stats => {
        const first = stats.highLow.firstDrawId, dayStart = Date.parse(stats.dayStart), time = d => Date.parse(d.timestamp);
        return draws.has(first - 1) || (time(draws.get(first)) - dayStart <= 3 * 60 * 1000
            && !all.some(d => Number(d.id) < first && time(d) >= dayStart));
    };
    let colour = 0, hilo = 0;
    // Every 5th saved prediction keeps the run short; the full set was checked when the rule was set.
    for (const [index, r] of log.entries()) {
        const f = r.brainData?.rainbow?.freqs, h = r.brainData?.hilo;
        if (!f || index % 5) continue;
        const ours = fromDraws(all, r.drawId);
        if (!ours.available) continue;
        const whole = wholeDay(ours);
        if (f.red + f.blue + f.green > 0 && (whole || ours.colourTotals.windowSize === 100)) {
            assert.deepEqual([ours.colourTotals.red, ours.colourTotals.blue, ours.colourTotals.green], [f.red, f.blue, f.green], `colour for draw ${r.drawId}`);
            colour++;
        }
        if (h?.oppositeStreakLimit && whole) {
            assert.equal(ours.highLow[h.targetLock === 'HIGH' ? 'l' : 'h'], h.oppositeStreakLimit, `High/Low for draw ${r.drawId}`);
            hilo++;
        }
    }
    assert.ok(colour > 0 || hilo > 0 || log.length === 0);
});

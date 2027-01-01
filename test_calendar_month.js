'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const path = require('path'), { pathToFileURL } = require('url');
const load = () => import(pathToFileURL(path.join(__dirname, 'web/src/calendar-month.js')).href);

test('a month starts on the right weekday and has the right number of days', async () => {
    const { monthDays } = await load();
    assert.deepEqual(monthDays('2026-12').slice(0, 3), [null, null, '2026-12-01']);   // a Tuesday
    assert.equal(monthDays('2026-12').at(-1), '2026-12-31');
    assert.equal(monthDays('2026-11')[0], '2026-11-01');                              // a Sunday
    assert.equal(monthDays('2028-02').at(-1), '2028-02-29');
});

test('moving a month crosses the year, and days read in plain words', async () => {
    const { moveMonth, dayText, monthText } = await load();
    assert.equal(moveMonth('2026-12', 1), '2027-01');
    assert.equal(moveMonth('2027-01', -1), '2026-12');
    assert.match(dayText('2026-12-31'), /^Thursday,? 31 December 2026$/);
    assert.equal(monthText('2026-12'), 'December 2026');
});

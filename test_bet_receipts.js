'use strict';
// The extension confirms a placed bet from the new receipt in Bet9ja's Bets list (any game),
// instead of waiting for the balance, which often updates late.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
const source = fs.readFileSync(path.join(__dirname, 'balls49-extension', 'content.js'), 'utf8').replace(/\r\n/g, '\n');
const fn = name => { const start = source.indexOf(`function ${name}(`); assert.ok(start >= 0, name); return source.slice(start, source.indexOf('\n}\n', start) + 3); };

// A receipt as the Bets list shows it once hovered: a table of label / value rows.
function receipt(fields) {
    const rows = Object.entries(fields).map(([label, value]) => ({ querySelectorAll: () => [{ textContent: `${label}:` }, { textContent: String(value) }] }));
    const detail = { querySelectorAll: () => rows };
    return { querySelector: selector => selector === '.bets__detail' ? detail : null, dispatchEvent() {} };
}
function page(items) {
    const context = vm.createContext({ document: { querySelectorAll: () => items }, MouseEvent: class { constructor(type) { this.type = type; } }, Number, String });
    vm.runInContext(['readBetReceipt', 'matchingNewBetReceipt'].map(fn).join('\n'), context);
    return context;
}
const before = (ids, unreadable = []) => ({ ids: new Set(ids), items: new Set(), unreadable: new Set(unreadable) });
const red = receipt({ 'Bet ID': '111', 'Draw ID': '5953600', Status: 'Pending', Stake: '200', Details: '2+ red balls' });

test('reads any game\'s receipt', () => {
    assert.deepEqual({ ...page([]).readBetReceipt(red) }, { id: '111', drawId: '5953600', status: 'Pending', stake: 200 });
    assert.equal(page([]).readBetReceipt({ querySelector: () => null }), null, 'not hovered yet');
});

test('a new Pending receipt for this draw at this stake confirms the bet', () => {
    const blue = receipt({ 'Bet ID': '112', 'Draw ID': '5953600', Status: 'Pending', Stake: '1,000' });
    const ctx = page([red, blue]);
    assert.equal(ctx.matchingNewBetReceipt({ drawId: '5953600', stake: 1000 }, before(['111'])).id, '112');
});

test('no confirmation from old receipts, other draws, other stakes or settled bets', () => {
    const expected = { drawId: '5953600', stake: 200 };
    assert.equal(page([red]).matchingNewBetReceipt(expected, before(['111'])), null, 'the receipt was already there');
    assert.equal(page([receipt({ 'Bet ID': '9', 'Draw ID': '5953599', Status: 'Pending', Stake: '200' })]).matchingNewBetReceipt(expected, before([])), null, 'older draw');
    assert.equal(page([receipt({ 'Bet ID': '9', 'Draw ID': '5953600', Status: 'Pending', Stake: '150' })]).matchingNewBetReceipt(expected, before([])), null, 'another stake');
    assert.equal(page([receipt({ 'Bet ID': '9', 'Draw ID': '5953600', Status: 'Lost', Stake: '200' })]).matchingNewBetReceipt(expected, before([])), null, 'settled');
    // An earlier receipt could not be read: a re-rendered old one cannot be told apart, so use the balance.
    assert.equal(page([red]).matchingNewBetReceipt(expected, before([], [{}])), null);
});

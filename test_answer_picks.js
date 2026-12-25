'use strict';
// The assistant's answers and tips: which numbers and colours are drawn as balls.
const test = require('node:test');
const assert = require('assert');
const { pickParts } = require('./ai-assistant');

test('answers: picks become balls; draw numbers, money and percentages stay text', async () => {
    const { answerParts } = await import('./web/src/answer-picks.js');
    const balls = (text, line) => answerParts(text, line).filter(p => p.numbers).map(p => p.numbers);
    const plain = text => assert.deepEqual(answerParts(text), [{ text }], text);
    assert.deepEqual(answerParts('🎱 Numbers: 4, 17, 28, 49.'), [{ text: '🎱 Numbers: ' }, { numbers: [4, 17, 28, 49] }, { text: '.' }]);
    assert.deepEqual(balls('BetZero: none of these numbers to come: 7, 12, 30, 41'), [[7, 12, 30, 41]]);
    assert.deepEqual(balls('BetZero Single number: 17'), [[17]]);
    assert.deepEqual(balls('Bet49 number 8, draw #5973301'), [[8]]);
    assert.deepEqual(balls('4, 17, 28, 44', '**BetZero** 4, 17, 28, 44'), [[4, 17, 28, 44]], 'bold part of a pick line');
    plain('BetZero stake: ₦1,500'); plain('Numbers won 62, 70 of the time'); plain('BetZero draw #5,973,301'); plain('Won 3, 4 times today');
    plain('BetZero won 40, 45% of draws'); plain('The number 62% is high');
    assert.deepEqual(answerParts('🎨 Colour: Red'), [{ text: '🎨 Colour: ' }, { colour: 'Red' }]);
    plain('You are in the red today');
});

test('tips: the pick in parts, for every game', () => {
    assert.deepEqual(pickParts('betzero', [7, 12, 30, 41]), { numbers: [7, 12, 30, 41] });
    assert.deepEqual(pickParts('bet49', [3]), { numbers: [3] });
    assert.deepEqual(pickParts('betzeroSingle', 17), { numbers: [17] });
    assert.deepEqual(pickParts('rainbow', 'RED'), { colours: ['red'] });
    assert.deepEqual(pickParts('totalColor', { status: 'ACTIVE', topColors: ['red', 'blue', 'black'], noWinColor: 'green' }), { colours: ['red', 'blue', 'black'], not: 'green' });
    assert.deepEqual(pickParts('totalColor1', { status: 'ACTIVE', top1: ['blue'] }), { colours: ['blue'] });
    assert.deepEqual(pickParts('hilo', 'high'), { side: 'HIGH' });
    for (const [market, pick] of [['betzero', []], ['rainbow', 'SKIP'], ['hilo', 'SKIP'], ['totalColor1', { status: 'SKIP', top1: [] }]]) assert.equal(pickParts(market, pick), null);
});

'use strict';
// Learns which result comes after what just happened, one draw at a time, for the games where every draw has one result.
//
// Total Color 3-way has four results: red, blue or green wins with the most balls, or no color wins because the most
// is shared ('black'). A pick plays three of them, so it loses only when the one it leaves out comes. The pick is
// the one to leave out. Winning Color has the same results and picks the colour most likely to win. High / Low adds up
// the six numbers: HIGH, LOW, or MID, where both sides lose.
const { OUTCOME_CHANCE, RANGE_CHANCE } = require('./luck-baseline');
const { highLowSide } = require('./own-draw-statistics');
const OUTCOMES = ['red', 'blue', 'green', 'black'];
const LUCK = Object.fromEntries(OUTCOMES.map(o => [o, OUTCOME_CHANCE[o]]));
const SIDES = ['HIGH', 'LOW', 'MID'], SIDE = { h: 'HIGH', l: 'LOW', m: 'MID' };
const sideOf = ({ balls }) => balls ? SIDE[highLowSide(balls)] : null;
const READY = 300, STEADY = 500;   // as in color-memory.js

function outcomeOf({ red, blue, green }) {
    const most = Math.max(red, blue, green), top = ['red', 'blue', 'green'].filter((c, i) => [red, blue, green][i] === most);
    return top.length === 1 ? top[0] : 'black';
}
// How many draws in a row a result has not come: 1 to 3, 4 to 7, 8 or more.
const awayGroup = n => n <= 3 ? 0 : n <= 7 ? 1 : 2;
const luckOf = left => 1 - LUCK[left];   // the chance to win when this one is left out

// add({ id, red, blue, green, balls }), oldest first. Only draws that follow each other directly are compared. A draw
// without a result (saved before its numbers were kept) is passed over.
// picks: the results a pick can be, taking the most likely one; without it the pick is the least likely one, left out.
function createResultLearner(days, { results, luck, resultOf, picks = null }) {
    const table = make => Object.fromEntries(results.map(o => [o, make()]));
    const after = table(() => table(() => 0));                              // after[last result][next result]
    const away = table(() => Array.from({ length: 3 }, () => [0, 0]));      // away[result][group] = [came, times]
    let learned = 0, last = null, out = table(() => null);                  // out: draws in a row without it, null when not known
    function add(row) {
        const result = resultOf(row);
        if (!result) return;
        if (last && row.id === last.id + 1) {
            learned++;
            after[last.result][result]++;
            for (const o of results) if (out[o] > 0) { const cell = away[o][awayGroup(out[o])]; cell[1]++; if (o === result) cell[0]++; }
        } else out = table(() => null);
        for (const o of results) out[o] = o === result ? 0 : out[o] === null ? null : out[o] + 1;
        last = { id: row.id, result };
    }
    // Practice pick for the next draw, from each result's chance after what just happened.
    // A record counts little until it has been seen often, so a few lucky draws do not decide.
    function pick() {
        if (!last || learned < READY) return null;
        const push = (came, times, chance) => (came + STEADY * chance) / (times + STEADY) / chance;
        const seen = results.reduce((n, o) => n + after[last.result][o], 0);
        const weight = Object.fromEntries(results.map(o => [o, luck[o] * push(after[last.result][o], seen, luck[o])
            * (out[o] > 0 ? push(...away[o][awayGroup(out[o])], luck[o]) : 1)]));
        const all = results.reduce((sum, o) => sum + weight[o], 0);
        const color = (picks || results).reduce((best, o) => (picks ? weight[o] > weight[best] : weight[o] < weight[best]) ? o : best);
        return { drawId: last.id + 1, color, chance: picks ? weight[color] / all : 1 - weight[color] / all };
    }
    const read = () => ({ learned, days, luck, after, away, now: last && { drawId: String(last.id), result: last.result, out: { ...out } } });
    return { add, pick, read, lastId: () => last?.id ?? 0 };
}

const createTotalLearner = days => createResultLearner(days, { results: OUTCOMES, luck: LUCK, resultOf: outcomeOf });
const createWinnerLearner = days => createResultLearner(days, { results: OUTCOMES, luck: LUCK, resultOf: outcomeOf, picks: ['red', 'blue', 'green'] });
const createSideLearner = days => createResultLearner(days, { results: SIDES, luck: RANGE_CHANCE, resultOf: sideOf, picks: ['HIGH', 'LOW'] });

module.exports = { createTotalLearner, createWinnerLearner, createSideLearner, sideOf, SIDE_LUCK: RANGE_CHANCE, outcomeOf, awayGroup, luckOf, OUTCOMES, LUCK, READY };

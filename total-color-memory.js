'use strict';
// Total Color 3-way has four results: red, blue or green wins with the most balls, or no color wins because the most
// is shared ('black'). A pick plays three of them, so it loses only when the one it leaves out comes. This learns which
// result comes after what just happened, one draw at a time, and which one to leave out next.
const { OUTCOME_CHANCE } = require('./luck-baseline');
const OUTCOMES = ['red', 'blue', 'green', 'black'];
const LUCK = Object.fromEntries(OUTCOMES.map(o => [o, OUTCOME_CHANCE[o]]));
const READY = 300, STEADY = 500;   // as in color-memory.js

function outcomeOf({ red, blue, green }) {
    const most = Math.max(red, blue, green), top = ['red', 'blue', 'green'].filter((c, i) => [red, blue, green][i] === most);
    return top.length === 1 ? top[0] : 'black';
}
// How many draws in a row a result has not come: 1 to 3, 4 to 7, 8 or more.
const awayGroup = n => n <= 3 ? 0 : n <= 7 ? 1 : 2;
const luckOf = left => 1 - LUCK[left];   // the chance to win when this one is left out

// add({ id, red, blue, green }), oldest first. Only draws that follow each other directly are compared.
function createTotalLearner(days) {
    const table = make => Object.fromEntries(OUTCOMES.map(o => [o, make()]));
    const after = table(() => table(() => 0));                              // after[last result][next result]
    const away = table(() => Array.from({ length: 3 }, () => [0, 0]));      // away[result][group] = [came, times]
    let learned = 0, last = null, out = table(() => null);                  // out: draws in a row without it, null when not known
    function add(row) {
        const result = outcomeOf(row);
        if (last && row.id === last.id + 1) {
            learned++;
            after[last.result][result]++;
            for (const o of OUTCOMES) if (out[o] > 0) { const cell = away[o][awayGroup(out[o])]; cell[1]++; if (o === result) cell[0]++; }
        } else out = table(() => null);
        for (const o of OUTCOMES) out[o] = o === result ? 0 : out[o] === null ? null : out[o] + 1;
        last = { id: row.id, result };
    }
    // Practice pick for the next draw: leaves out the result with the lowest chance after what just happened.
    // A record counts little until it has been seen often, so a few lucky draws do not decide.
    function pick() {
        if (!last || learned < READY) return null;
        const push = (came, times, luck) => (came + STEADY * luck) / (times + STEADY) / luck;
        const seen = OUTCOMES.reduce((n, o) => n + after[last.result][o], 0);
        const weight = OUTCOMES.map(o => LUCK[o] * push(after[last.result][o], seen, LUCK[o])
            * (out[o] > 0 ? push(...away[o][awayGroup(out[o])], LUCK[o]) : 1));
        const all = weight.reduce((a, b) => a + b, 0), low = weight.indexOf(Math.min(...weight));
        return { drawId: last.id + 1, color: OUTCOMES[low], chance: 1 - weight[low] / all };
    }
    const read = () => ({ learned, days, luck: LUCK, after, away, now: last && { drawId: String(last.id), result: last.result, out: { ...out } } });
    return { add, pick, read, lastId: () => last?.id ?? 0 };
}

module.exports = { createTotalLearner, outcomeOf, awayGroup, luckOf, OUTCOMES, LUCK, READY };

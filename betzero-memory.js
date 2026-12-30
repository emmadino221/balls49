'use strict';
// BetZero wins when none of its four numbers come out. This learns, one draw at a time, what every number did in the
// draw after it came out (+1), after it stayed away, and after each other number came out, and which four are least
// likely to come out next. BetZero Single uses it for the one least likely number, and Bet49 for the most likely one.
const NUMBERS = Array.from({ length: 49 }, (_, i) => i + 1), PICKS = 4;
const LUCK = 6 / 49;                                              // one number coming out
const WIN = (45 * 44 * 43 * 42 * 41 * 40) / (49 * 48 * 47 * 46 * 45 * 44);   // none of four coming out
const READY = 300, STEADY = 500;   // as in color-memory.js
const AWAY = ['1 to 3', '4 to 7', '8 to 14', '15 or more'];
const awayGroup = n => n <= 3 ? 0 : n <= 7 ? 1 : n <= 14 ? 2 : 3;
const numbersOf = pick => String(pick).split(',').map(Number);
const won = (balls, pick) => !numbersOf(pick).some(n => balls.includes(n));

// add({ id, day, balls }), oldest first. Only draws that follow each other directly are compared. A draw saved without
// its numbers (before this was added) is passed over.
function createBetzeroLearner(days) {
    const again = NUMBERS.map(() => [0, 0]);                      // [came out again in the next draw, times it came out]
    const away = AWAY.map(() => [0, 0]);                          // [came out, times], all numbers together
    const after = NUMBERS.map(() => Array(50).fill(0));           // after[a - 1][n]: n came out in the draw after a did
    let learned = 0, last = null, day, today, out = Array(50).fill(null);   // out: draws in a row without it, null when not known
    function add({ id, day: date, balls }) {
        if (!balls) return;
        if (last && id === last.id + 1) {
            learned++;
            for (const a of last.balls) { again[a - 1][1]++; if (balls.includes(a)) again[a - 1][0]++; for (const n of balls) after[a - 1][n]++; }
            for (const n of NUMBERS) if (out[n] > 0) { const cell = away[awayGroup(out[n])]; cell[1]++; if (balls.includes(n)) cell[0]++; }
        } else out = Array(50).fill(null);
        for (const n of NUMBERS) out[n] = balls.includes(n) ? 0 : out[n] === null ? null : out[n] + 1;
        if (!today || date !== day) { day = date; today = { draws: 0, counts: Array(49).fill(0) }; }
        today.draws++;
        for (const n of balls) today.counts[n - 1]++;
        last = { id, balls };
    }
    // How often n came out in the draw after the numbers of the last draw, other than itself.
    const followed = n => last.balls.reduce(([came, times], a) => a === n ? [came, times] : [came + after[a - 1][n], times + again[a - 1][1]], [0, 0]);
    // Every number's chance to come out next, the least likely first. A record counts little until it has been seen
    // often, so a few lucky draws do not decide.
    function chances() {
        const push = ([came, times]) => (came + STEADY * LUCK) / (times + STEADY) / LUCK;
        return NUMBERS.map(n => {
            let c = LUCK * (out[n] === 0 ? push(again[n - 1]) : out[n] > 0 ? push(away[awayGroup(out[n])]) : 1);
            for (const a of last.balls) if (a !== n) c *= push([after[a - 1][n], again[a - 1][1]]);
            return { n, c: Math.min(c, .9) };
        }).sort((a, b) => a.c - b.c || a.n - b.n);
    }
    // Practice pick: the four numbers least likely to come out next.
    function pick() {
        if (!last || learned < READY) return null;
        const chance = chances().slice(0, PICKS);
        return { drawId: last.id + 1, color: chance.map(x => x.n).sort((a, b) => a - b).join(','),
            chance: chance.reduce((all, x) => all * (1 - x.c) / (1 - LUCK), WIN) };
    }
    // One number: the least likely to come out (BetZero Single), or the most likely (Bet49).
    const one = most => () => {
        if (!last || learned < READY) return null;
        const found = chances().at(most ? -1 : 0);
        return { drawId: last.id + 1, color: String(found.n), chance: most ? found.c : 1 - found.c };
    };
    // The second practice pick: of the six numbers that just came out, the four that came out again most often, as the
    // page shows them. Level ones: the one seen more often, then the lower number.
    const share = n => again[n - 1][1] ? again[n - 1][0] / again[n - 1][1] : 0;
    const highest = numbers => [...numbers].sort((a, b) => share(b) - share(a) || again[b - 1][1] - again[a - 1][1] || a - b);
    function repeat() {
        if (!last || learned < READY) return null;
        const four = highest(last.balls).slice(0, PICKS);
        const chance = four.reduce((all, n) => all * (1 - (again[n - 1][0] + STEADY * LUCK) / (again[n - 1][1] + STEADY)) / (1 - LUCK), WIN);
        return { drawId: last.id + 1, color: four.sort((a, b) => a - b).join(','), chance };
    }
    const whyRepeat = picked => highest(numbersOf(picked)).map(n => ({ number: n, again: [...again[n - 1]] }));
    // Why the numbers of a pick for the next draw were chosen. Shown with the pick, never in the public record.
    const why = picked => numbersOf(picked).map(n => ({ number: n, out: out[n], followed: followed(n) }));
    const read = () => ({ learned, days, luck: { one: LUCK, win: WIN }, away, again, today: today && { draws: today.draws, counts: [...today.counts] },
        now: last && { drawId: String(last.id), balls: [...last.balls], out: out.slice(1) } });
    return { add, pick, least: one(false), most: one(true), why, repeat, whyRepeat, read, lastId: () => last?.id ?? 0 };
}

module.exports = { createBetzeroLearner, awayGroup, won, AWAY, LUCK, WIN, READY };

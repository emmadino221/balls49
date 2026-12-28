'use strict';
// Losing streak warning for each 49ja prediction, worked out in the background from the last 30 days of
// saved results (time-history.js, which the midnight reset does not clear).
//
// A LONG streak is a losing streak that at most 1 in 20 of the game's losing streaks reaches. The
// warning says how likely one is within the next picks:
//   base  - from the losses in a row right now and the picks' own chance of losing. Exact for random draws.
//   signs - recent form, today, this hour, gaps between long streaks, long streaks lately, a run of wins.
//           Each is tested on the 30 days again and again. A sign changes the warning only while the draws
//           that had it were followed by clearly more long streaks than the base says, in both halves of
//           the history. Otherwise it is shown as checked but not counted.
// Tested on 43,564 draws (3 to 28 December 2026): only the losses in a row helped. With every sign added, by
// linear and by tree models, the warning was no better, the same as on made-up random draws. So this shows
// when a long streak is already forming. It cannot know the next result, whose chance stays the same.
const MARKETS = ['betzero', 'betzeroSingle', 'bet49', 'rainbow', 'hilo', 'totalColor', 'totalColor1'];
const DAYS = 30, LEAST = 500, RARE = 0.05;
const WATCH = 1.4, WARN = 2.5;          // times the usual chance
const SIGNS = ['form', 'today', 'hour', 'gap', 'cluster', 'wins'];
const TEXT = {
    form: 'The last 50 picks lost more than usual',
    today: 'Today has more losses than usual',
    hour: 'This hour has lost more than usual over the last days',
    gap: 'It has been longer than usual since the last long streak',
    cluster: 'More long streaks than usual in the last 200 picks',
    wins: 'It is on a long run of wins'
};

// Chance that a losing streak of `long` is reached within `ahead` picks, by losses in a row now (0 to long - 1).
function reachTable(q, long, ahead) {
    let now = new Array(long).fill(0);
    for (let h = 0; h < ahead; h++) now = now.map((_, r) => q * (r + 1 === long ? 1 : now[r + 1]) + (1 - q) * now[0]);
    return now;
}
function planFor(q) {
    const long = Math.max(3, Math.ceil(Math.log(RARE) / Math.log(q)) + 1), ahead = long * 2, table = reachTable(q, long, ahead);
    let weight = 0, sum = 0;
    table.forEach((chance, r) => { weight += q ** r; sum += chance * q ** r; });
    return { q, long, ahead, table, usual: sum / weight };
}
const levelOf = (run, chance, plan) => run >= plan.long ? 'long' : chance >= WARN * plan.usual ? 'warning' : chance >= WATCH * plan.usual ? 'watch' : 'calm';

// Chance that each game's pick loses on random draws. It is the same every draw, so the losses in a row at which
// the warning starts are fixed too. Bet49 on four numbers wins and loses the other way round to BetZero.
const LOSES = { betzero: 0.4175, betzeroSingle: 0.1224, bet49: 0.8776, rainbow: 0.3508, hilo: 0.5178, totalColor: 0.2532, totalColor1: 0.7468 };
function warnFrom(market, rule = null) {
    const plan = planFor(market === 'bet49' && rule === 'FAST_FOUR' ? 1 - LOSES.betzero : LOSES[market]);
    const at = plan.table.findIndex((chance, run) => levelOf(run, chance, plan) === 'warning');
    return at < 0 ? plan.long : at;
}

// rows: [drawId, drawDate, letters, chances], oldest first, as time-history.js gives them.
// Returns one list per market; pass the lists and the last draw again to add newer rows to them.
function seriesOf(rows, lists = MARKETS.map(() => []), before = null) {
    for (const [id, date, letters, chances] of rows) {
        const cut = before !== null && id - before > 3;      // draws are missing: a streak never runs across them
        before = id;
        const hour = Number(date.slice(12, 14)), day = date.slice(0, 11), luck = (chances || '').split(',');
        for (let k = 0; k < MARKETS.length; k++) {
            const out = lists[k], x = letters[k], win = Number(luck[k]);
            if (cut && out.length) out[out.length - 1].cut = true;
            if ((x !== 'W' && x !== 'L') || !(win > 0 && win < 1)) continue;
            out.push({ lost: x === 'L', q: 1 - win, hour, day, cut: false });
        }
    }
    return lists;
}

// Goes through the picks oldest first. visit(i, state) sees what was known before pick i, and once more at
// the end for the pick that is still open.
function walk(list, plan, open, visit) {
    const n = list.length, extra = new Float64Array(n + 1), vary = new Float64Array(n + 1), longs = new Int32Array(n + 1);
    for (let i = 0; i < n; i++) { extra[i + 1] = extra[i] + (list[i].lost ? 1 : 0) - list[i].q; vary[i + 1] = vary[i] + list[i].q * (1 - list[i].q); }
    const z = (from, to) => vary[to] > vary[from] ? (extra[to] - extra[from]) / Math.sqrt(vary[to] - vary[from]) : 0;
    const hours = Array.from({ length: 24 }, () => ({ n: 0, extra: 0, vary: 0 }));
    const longWins = Math.max(3, Math.ceil(Math.log(RARE) / Math.log(1 - plan.q)) + 1);
    let run = 0, wins = 0, dayStart = 0, last = null, gaps = 0, spaces = 0;
    for (let i = 0; i <= n; i++) {
        const row = i < n ? list[i] : open;
        if (i && row.day !== list[i - 1].day) {
            // An hour is judged by finished days only.
            for (let a = dayStart; a < i; a++) { const h = hours[list[a].hour]; if (h) { h.n++; h.extra += (list[a].lost ? 1 : 0) - list[a].q; h.vary += list[a].q * (1 - list[a].q); } }
            dayStart = i;
        }
        const h = hours[row.hour], lately = longs[i] - longs[Math.max(0, i - 200)];
        const signs = {
            form: i >= 50 && z(i - 50, i) >= 1,
            today: i - dayStart >= 15 && z(dayStart, i) >= 1,
            hour: Boolean(h && h.n >= 30 && h.extra / Math.sqrt(h.vary) >= 1.96),
            gap: spaces >= 5 && i - last > gaps / spaces,
            cluster: i >= 1000 && lately >= 2 && lately > 1.5 * longs[i] / i * 200,
            wins: wins >= longWins
        };
        visit(i, { run, wins, signs });
        if (i === n) break;
        if (row.lost) { run++; wins = 0; } else { run = 0; wins++; }
        const reached = run === plan.long;
        longs[i + 1] = longs[i] + (reached ? 1 : 0);
        if (reached) { if (last !== null) { gaps += i - last; spaces++; } last = i; }
        if (row.cut) run = wins = 0;
    }
    return longs;
}

// Which signs earned a place: { sign: how many times more long streaks than the base }.
function learn(points) {
    const out = {};
    for (const sign of SIGNS) {
        const half = Math.floor(points.length / 2);
        const parts = [points.slice(0, half), points.slice(half)].map(list => {
            let seen = 0, expected = 0, spread = 0;
            for (const p of list) if (p.signs[sign]) { seen += p.hit; expected += p.base; spread += p.base * (1 - p.base); }
            return { seen, expected, z: spread ? (seen - expected) / Math.sqrt(spread) : 0 };
        });
        const seen = parts[0].seen + parts[1].seen, expected = parts[0].expected + parts[1].expected;
        if (parts.every(p => p.z >= 2)) out[sign] = Math.min(2, (seen + 10) / (expected + 10));
    }
    return out;
}

// study: what an earlier call learned from the 30 days ({ counted, record }), to leave that slow part out.
function market(list, open, study = null) {
    if (list.length < LEAST) return null;
    let q = 0;
    for (const row of list) q += row.q;
    const plan = planFor(q / list.length), at = [];
    let now = null;
    const longs = walk(list, plan, open, (i, state) => { now = state; if (!study) at.push(state); });
    const hit = i => longs[Math.min(list.length, i + plan.ahead)] > longs[i] ? 1 : 0;
    const base = state => plan.table[Math.min(state.run, plan.long - 1)];
    // Picks whose look-ahead does not overlap, so each long streak is counted once.
    const points = [];
    if (!study) for (let i = 0; i + plan.ahead <= list.length; i += plan.ahead) if (at[i].run < plan.long) points.push({ signs: at[i].signs, base: base(at[i]), hit: hit(i) });
    const counted = study ? study.counted : learn(points);
    const judge = state => {
        const chance = Math.min(0.95, SIGNS.reduce((value, sign) => state.signs[sign] && counted[sign] ? value * counted[sign] : value, base(state)));
        return { chance, level: levelOf(state.run, chance, plan) };
    };
    // How the warning did over the same days: long streaks that followed with it and without it.
    const record = study ? study.record : { warned: 0, warnedLong: 0, other: 0, otherLong: 0 };
    if (!study) for (let i = 0; i + plan.ahead <= list.length; i++) {
        const { level } = judge(at[i]);
        if (level === 'long') continue;
        const side = level === 'warning' ? 'warned' : 'other';
        record[side]++; record[`${side}Long`] += hit(i);
    }
    const { chance, level } = judge(now);
    const round = value => Math.round(value * 1000) / 1000;
    return { level, losses: now.run, long: plan.long, ahead: plan.ahead,
        chance: level === 'long' ? null : round(chance), usual: round(plan.usual), nextLoss: round(plan.q),
        signs: SIGNS.filter(sign => now.signs[sign]).map(sign => ({ id: sign, text: TEXT[sign], counted: Boolean(counted[sign]) })), record,
        study: { counted, record } };
}

// now: the time of the pick that is still open, for its Nigeria day and hour.
function openPick(now) {
    const lagos = new Date(now + 3600000), month = lagos.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }).toUpperCase();
    return { hour: lagos.getUTCHours(), day: `${String(lagos.getUTCDate()).padStart(2, '0')}-${month}-${lagos.getUTCFullYear()}` };
}
function warnings(rows, now = Date.now()) {
    const lists = seriesOf(rows), markets = {};
    MARKETS.forEach((id, k) => { const found = market(lists[k], openPick(now)); if (found) markets[id] = shown(found); });
    return { afterDraw: rows.length ? rows[rows.length - 1][0] : null, days: DAYS, markets };
}
const shown = ({ study, ...rest }) => rest;

// Worked out once per finished draw, whoever asks. Only new rows are read from the database.
function createStreakWarning(timeHistory, clock = () => Date.now()) {
    let lists = null, latest = null, loadedAt = 0, checkedAt = 0, value = null, studies = {}, busy = null;
    // One market at a time, so the website keeps answering in between.
    const pause = () => new Promise(resolve => setImmediate(resolve));
    async function update() {
        const now = clock();
        checkedAt = now;
        // Every six hours everything is read and studied again, which also drops the oldest days.
        const fresh = !loadedAt || now - loadedAt > 6 * 3600000;
        const added = timeHistory.read({ days: DAYS, afterDrawId: fresh ? 0 : latest || 0 }).rows;
        if (!fresh && !added.length) return value;
        await pause();
        lists = fresh ? seriesOf(added) : seriesOf(added, lists, latest);
        if (added.length) latest = added[added.length - 1][0];
        const open = openPick(now), markets = {}, learned = {};
        for (let k = 0; k < MARKETS.length; k++) {
            await pause();
            const id = MARKETS[k], found = market(lists[k], open, fresh ? null : studies[id]);
            if (found) { markets[id] = shown(found); learned[id] = found.study; }
        }
        studies = learned;
        if (fresh) loadedAt = now;
        value = { afterDraw: latest, days: DAYS, markets };
        return value;
    }
    // Asked by many visitors at once: one check every 2 seconds serves them all.
    return () => {
        if (busy) return busy;
        if (value && clock() - checkedAt < 2000) return Promise.resolve(value);
        busy = update().finally(() => { busy = null; });
        return busy;
    };
}

module.exports = { MARKETS, reachTable, planFor, levelOf, warnFrom, seriesOf, warnings, learn, createStreakWarning };

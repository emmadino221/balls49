'use strict';
// What each colour did in the draw after: the record behind "What happened next" on the Rainbow pages. It keeps
// how many red, blue and green balls every draw had, through midnight and restarts, and counts again after each draw.
const { COLORS, finished } = require('./color-counts');
const total = require('./total-color-memory');
const betzero = require('./betzero-memory');
const PAIRS = [['red', 'blue'], ['red', 'green'], ['blue', 'green']];
const DAYS = 30, MOST = 53000;   // about 30 days of draws
const READY = 300;     // draws to learn from before the first practice pick
const STEADY = 500;    // how many draws of plain luck every result starts from

const choose = (n, k) => { let r = 1; for (let i = 0; i < k; i++) r = r * (n - i) / (i + 1); return k > n ? 0 : r; };
// Random draws: 16 balls of each colour and one yellow, six come out.
const LUCK = (() => {
    const all = choose(49, 6);
    let one = 0, both = 0;
    for (let a = 2; a <= 6; a++) { one += choose(16, a) * choose(33, 6 - a); for (let b = 2; a + b <= 6; b++) both += choose(16, a) * choose(16, b) * choose(17, 6 - a - b); }
    one /= all; both /= all;
    return { one, pair: [1 - 2 * one + both, one - both, one - both, both] };   // neither, only the first, only the second, both
})();

// How many balls the colour had, as one of four groups: 0 or 1 (no +1), 2, 3, 4 or more.
const group = n => n < 2 ? 0 : Math.min(n, 4) - 1;
const pairOf = (row, [a, b]) => (row[a] >= 2 ? 1 : 0) + (row[b] >= 2 ? 2 : 0);

// Learns one draw at a time: add({ id, day, red, blue, green }), oldest first. Only draws that follow each other
// directly are compared.
function createLearner() {
    const after = Object.fromEntries(COLORS.map(c => [c, Array.from({ length: 4 }, () => [0, 0])]));   // [came out 2+, times]
    const blank = () => PAIRS.map(() => [0, 0, 0, 0]);
    const together = blank(), level = blank();
    let learned = 0, last = null, day, totals;
    function add(row) {
        if (last && row.id === last.row.id + 1) {
            learned++;
            for (const c of COLORS) { const cell = after[c][group(last.row[c])]; cell[1]++; if (row[c] >= 2) cell[0]++; }
            PAIRS.forEach((p, i) => { const k = pairOf(row, p); if (last.together[i]) together[i][k]++; if (last.level[i]) level[i][k]++; });
        }
        if (row.day !== day) { day = row.day; totals = { red: 0, blue: 0, green: 0 }; }
        for (const c of COLORS) if (row[c] >= 2) totals[c]++;
        last = { row, together: PAIRS.map(p => pairOf(row, p) === 3), level: PAIRS.map(([a, b]) => Boolean(day) && totals[a] > 0 && totals[a] === totals[b]) };
    }
    // Practice pick for the next draw: each colour's chance of 2+ from everything that applies now, the highest wins.
    // A result counts little until it has been seen often, so a few lucky draws do not decide.
    function pick() {
        if (!last || learned < READY) return null;
        const odds = p => Math.log(p / (1 - p)), luck = odds(LUCK.one);
        const push = (came, times) => odds((came + STEADY * LUCK.one) / (times + STEADY)) - luck;
        const chance = Object.fromEntries(COLORS.map(c => {
            let score = luck + push(...after[c][group(last.row[c])]);
            for (const [record, now] of [[together, last.together], [level, last.level]]) PAIRS.forEach((p, i) => {
                const side = p.indexOf(c);
                if (side >= 0 && now[i]) score += push(record[i][side + 1] + record[i][3], record[i].reduce((x, y) => x + y, 0));
            });
            return [c, 1 / (1 + Math.exp(-score))];
        }));
        const color = COLORS.reduce((best, c) => chance[c] > chance[best] ? c : best);
        return { drawId: last.row.id + 1, color, chance: chance[color] };
    }
    const read = () => ({ learned, days: DAYS, luck: LUCK, pairs: PAIRS, after, together, level,
        now: last && { drawId: String(last.row.id), balls: Object.fromEntries(COLORS.map(c => [c, last.row[c]])), together: last.together, level: last.level } });
    return { add, pick, read, lastId: () => last?.row.id ?? 0 };
}
function learn(rows) { const l = createLearner(); rows.forEach(l.add); return l.read(); }

// Wins and losses of practice picks, oldest first: [{ outcome: 'W' | 'L' }]
function score(picks) {
    let run = 0, longest = 0, won = 0;
    for (const p of picks) if (p.outcome === 'W') { won++; run = 0; } else longest = Math.max(longest, ++run);
    return { played: picks.length, won, losingNow: run, longestLosing: longest };
}

// What learns from the saved draws, each with its own practice picks: Rainbow picks one colour, Total Color 3-way
// leaves out one of the four results, BetZero picks four numbers, BetZero Single and Bet49 one number, Winning Color one
// colour and High / Low a side. won: did the pick win this draw; luck: the chance a random pick like it has.
const GAMES = {
    rainbow: { table: 'color_practice', create: createLearner, won: (row, color) => row[color] >= 2, luck: () => LUCK.one },
    totalColor: { table: 'total_color_practice', create: () => total.createTotalLearner(DAYS), won: (row, left) => total.outcomeOf(row) !== left, luck: total.luckOf },
    betzero: { table: 'betzero_practice', create: () => betzero.createBetzeroLearner(DAYS), won: (row, numbers) => betzero.won(row.balls, numbers), luck: () => betzero.WIN },
    // BetZero again: the four highest percentages of the last draw's six numbers. As a logic it is "Highest".
    betzeroRepeat: { table: 'betzero_repeat_practice', create: () => { const l = betzero.createBetzeroLearner(DAYS); return { ...l, pick: l.repeat, why: l.whyRepeat }; },
        won: (row, numbers) => betzero.won(row.balls, numbers), luck: () => betzero.WIN },
    betzeroSingle: { table: 'betzero_single_practice', create: () => { const l = betzero.createBetzeroLearner(DAYS); return { ...l, pick: l.least }; },
        won: (row, number) => betzero.won(row.balls, number), luck: () => 1 - betzero.LUCK },
    bet49: { table: 'bet49_practice', create: () => { const l = betzero.createBetzeroLearner(DAYS); return { ...l, pick: l.most }; },
        won: (row, number) => !betzero.won(row.balls, number), luck: () => betzero.LUCK },
    totalColor1: { table: 'winning_color_practice', create: () => total.createWinnerLearner(DAYS), won: (row, color) => total.outcomeOf(row) === color, luck: () => total.LUCK.red },
    hilo: { table: 'high_low_practice', create: () => total.createSideLearner(DAYS), won: (row, side) => total.sideOf(row) === side, luck: () => total.SIDE_LUCK.HIGH }
};

function createColorMemory(db) {
    db.exec('CREATE TABLE IF NOT EXISTS color_draws (draw_id INTEGER PRIMARY KEY, day TEXT, red INTEGER NOT NULL, blue INTEGER NOT NULL, green INTEGER NOT NULL, balls TEXT)');
    // Draws saved before BetZero was added have no numbers; the colours still count.
    if (!db.prepare('PRAGMA table_info(color_draws)').all().some(c => c.name === 'balls')) db.exec('ALTER TABLE color_draws ADD COLUMN balls TEXT');
    const find = db.prepare('SELECT day, red, blue, green, balls FROM color_draws WHERE draw_id = ?');
    const save = db.prepare('INSERT INTO color_draws(draw_id, day, red, blue, green, balls) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(draw_id) DO UPDATE SET day = excluded.day, red = excluded.red, blue = excluded.blue, green = excluded.green, balls = excluded.balls');
    const list = db.prepare('SELECT draw_id AS id, day, red, blue, green, balls FROM color_draws ORDER BY draw_id DESC LIMIT ?');
    const prune = db.prepare('DELETE FROM color_draws WHERE draw_id <= (SELECT MAX(draw_id) FROM color_draws) - ?');
    const games = Object.entries(GAMES).map(([id, game]) => {
        db.exec(`CREATE TABLE IF NOT EXISTS ${game.table} (draw_id INTEGER PRIMARY KEY, color TEXT NOT NULL, chance REAL NOT NULL, looked_back INTEGER NOT NULL, made_at INTEGER NOT NULL, outcome TEXT)`);
        return { id, ...game,
            open: db.prepare(`SELECT color FROM ${game.table} WHERE draw_id = ? AND outcome IS NULL`),
            settle: db.prepare(`UPDATE ${game.table} SET outcome = ? WHERE draw_id = ?`),
            take: db.prepare(`INSERT INTO ${game.table}(draw_id, color, chance, looked_back, made_at) VALUES (?, ?, ?, 0, ?) ON CONFLICT(draw_id) DO UPDATE SET color = excluded.color, chance = excluded.chance, looked_back = 0 WHERE outcome IS NULL`),
            makePick: db.prepare(`INSERT OR IGNORE INTO ${game.table}(draw_id, color, chance, looked_back, made_at) VALUES (?, ?, ?, ?, ?)`),
            picks: db.prepare(`SELECT draw_id AS drawId, color, outcome FROM ${game.table} WHERE looked_back = ? AND outcome IS NOT NULL ORDER BY draw_id`),
            waiting: db.prepare(`SELECT draw_id AS drawId, color, chance FROM ${game.table} WHERE draw_id = ? AND outcome IS NULL`),
            any: db.prepare(`SELECT 1 FROM ${game.table} LIMIT 1`),
            prunePicks: db.prepare(`DELETE FROM ${game.table} WHERE draw_id <= (SELECT MAX(draw_id) FROM ${game.table}) - ?`) };
    });
    const byId = id => games.find(g => g.id === id);

    let added;
    // Settles the pick made for this draw, learns the draw, and picks for the next one. Only the pick after the newest
    // draw is made before its result is known; the others look back.
    function step(game, row, newest) {
        const pick = game.open.get(row.id);
        if (pick) game.settle.run(game.won(row, pick.color) ? 'W' : 'L', row.id);
        game.learner.add(row);
        // While the bot sends its own picks (adopt), the website makes none for the next draw.
        if (newest && row.id - (game.adopted ?? -Infinity) <= 5) return;
        const next = game.learner.pick();
        if (next) game.makePick.run(next.drawId, next.color, next.chance, newest ? 0 : 1, Date.now());
    }
    function transaction(work) {
        db.exec('BEGIN IMMEDIATE');
        try { work(); db.exec('COMMIT'); } catch (error) { db.exec('ROLLBACK'); throw error; }
    }
    function start() {
        added = 0;
        const rows = list.all(MOST).reverse().map(row => ({ ...row, balls: row.balls ? row.balls.split(',').map(Number) : null }));
        for (const game of games) { game.learner = game.create(); game.shown = null; for (const row of rows) game.learner.add(row); }
        return rows;
    }
    // A game added later goes over the draws already saved once, as looking back.
    function lookBack(kept) {
        for (const game of games) if (kept.length && !game.any.get()) {
            game.learner = game.create();
            kept.forEach((row, i) => step(game, row, i === kept.length - 1));
        }
    }
    const kept = start();
    transaction(() => lookBack(kept));

    function remember(records) {
        const days = new Map(records.map(p => [Number(p?.drawId), /^\d{1,2}-[A-Z]{3}-\d{4}/i.exec(p?.drawDate || '')?.[0].toUpperCase() || null]));
        const rows = finished(records).reverse().map(([id, balls]) => {
            const count = k => balls.filter(n => n !== 49 && (n - 1) % 3 === k).length;
            return { id, day: days.get(id), red: count(0), blue: count(1), green: count(2), balls: [...balls].sort((a, b) => a - b) };
        }).filter(row => { const old = find.get(row.id); return !old || ['day', 'red', 'blue', 'green'].some(k => old[k] !== row[k]) || old.balls !== row.balls.join(','); });
        if (!rows.length) return;
        try {
            transaction(() => {
                const late = rows.some(row => row.id <= games[0].learner.lastId());
                for (const row of rows) save.run(row.id, row.day, row.red, row.blue, row.green, row.balls.join(','));
                // A draw that arrives out of order changes what came before: learn again from the start. No pick is made late.
                if (late) lookBack(start());
                else for (const game of games) rows.forEach((row, i) => step(game, row, i === rows.length - 1));
                prune.run(MOST);
                for (const game of games) { game.prunePicks.run(MOST); game.shown = null; }
            });
        } catch (error) { start(); throw error; }
        added += rows.length;
        if (added > 1800) start();   // about once a day, so draws older than the kept days are forgotten
    }
    // The practice record, and apart from it the pick for the next draw. Never part of the live prediction.
    function practice(id = 'rainbow') {
        const game = byId(id);
        if (game.shown) return game.shown;   // worked out once per draw
        const real = game.picks.all(0), back = game.picks.all(1), { learned } = game.learner.read(), next = game.waiting.get(game.learner.lastId() + 1) || null;
        const luck = real.length ? real.reduce((sum, p) => sum + game.luck(p.color), 0) / real.length : game.luck(game.learner.pick()?.color || 'black');   // of the picks really made
        return game.shown = { next: next && game.learner.why ? { ...next, why: game.learner.why(next.color) } : next,
            record: { luck, learned, ready: READY, real: score(real), back: score(back), recent: real.slice(-40) } };
    }
    // The bot's pick for a draw that is not finished yet: it replaces the website's own.
    function adopt(id, drawId, color) {
        const game = byId(id);
        if (!Number.isSafeInteger(drawId) || drawId <= game.learner.lastId() || game.adoptedPick === `${drawId}:${color}`) return;
        game.take.run(drawId, color, game.luck(color), Date.now());
        game.adopted = drawId; game.adoptedPick = `${drawId}:${color}`; game.shown = null;
    }
    return { remember, adopt, lastId: () => games[0].learner.lastId(), read: (id = 'rainbow') => byId(id).learner.read(), practice };
}

module.exports = { createColorMemory, createLearner, learn, score, LUCK, PAIRS, GAMES };

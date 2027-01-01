'use strict';
// Owner only: the highest losing streak of every live prediction and every logic, for each Nigeria day.
// - Live predictions: from the saved results (time-history.js).
// - Logics: each draw's result comes from the bot's own logic records (the last 20 are in every board it sends) and
//   is kept here, one row per draw. Draws from before this was added, or missed, are worked out from the saved
//   draws before each of them, the same way the bot fills in a draw it missed (logic-tracker.js); Learning and
//   Highest come from their saved practice picks. The bot's own result always replaces a worked-out one.
// A streak is counted inside one day: it starts again at midnight, as on the other daily records.
// A draw without a pick neither counts nor ends a streak.
const tracker = require('./logic-tracker');
const stay = require('./stay-statistics');
const { fromDraws } = require('./own-draw-statistics');
const { judge, MARKETS } = require('./adaptive-rules');
const { GAMES } = require('./color-memory');
const learned = require('./learned-picks');

const KEEP_DAYS = 31;
const DAY = 86400000;
const BATCH = 5, REST = 30; // draws worked out at a time, and the milliseconds left free for the website in between
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const nigeriaDay = time => new Date(time + 3600000).toISOString().slice(0, 10);

// '29-DEC-2026 14:..' (the game's own, Nigeria time) or a full timestamp -> '2026-12-29'
function dayOf(raw) {
    const m = /^(\d{1,2})-([A-Z]{3})-(\d{4})/i.exec(raw || ''), month = m ? MONTHS.indexOf(m[2].toUpperCase()) : -1;
    if (month >= 0) return `${m[3]}-${String(month + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    const time = Date.parse(raw || '');
    return Number.isFinite(time) ? nigeriaDay(time) : null;
}
// Counts results in draw order: [picks, losses, highest losing streak, losing streak at the end].
function count(t, x) {
    if (x === 'L') { t[0]++; t[1]++; t[3]++; t[2] = Math.max(t[2], t[3]); } else if (x === 'W') { t[0]++; t[3] = 0; }
}

function createDailyLogicStreaks(db, timeHistory, { now = () => Date.now(), later = resolve => setTimeout(resolve, REST) } = {}) {
    db.exec(`CREATE TABLE IF NOT EXISTS logic_daily_keys (id INTEGER PRIMARY KEY, keys TEXT NOT NULL UNIQUE);
        CREATE TABLE IF NOT EXISTS logic_daily_results (draw_id INTEGER PRIMARY KEY, day TEXT NOT NULL, keys_id INTEGER NOT NULL, results TEXT NOT NULL, real INTEGER NOT NULL);
        CREATE INDEX IF NOT EXISTS logic_daily_results_day_idx ON logic_daily_results(day);`);
    // Each row is one letter per logic, in the order of its key list, so a logic added later changes no old row.
    const list = tracker.KEYS.join('|'), keyLists = new Map();
    db.prepare('INSERT OR IGNORE INTO logic_daily_keys(keys) VALUES (?)').run(list);
    for (const row of db.prepare('SELECT id, keys FROM logic_daily_keys').all()) keyLists.set(row.id, row.keys.split('|'));
    const keysId = db.prepare('SELECT id FROM logic_daily_keys WHERE keys = ?').get(list).id;
    const find = db.prepare('SELECT results, real, keys_id FROM logic_daily_results WHERE draw_id = ?');
    const put = db.prepare(`INSERT INTO logic_daily_results(draw_id, day, keys_id, results, real) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(draw_id) DO UPDATE SET day = excluded.day, keys_id = excluded.keys_id, results = excluded.results, real = excluded.real
        WHERE excluded.real >= logic_daily_results.real`);
    const drawDay = db.prepare('SELECT day FROM color_draws WHERE draw_id = ?');
    const prune = db.prepare('DELETE FROM logic_daily_results WHERE day < ?');
    const byDay = db.prepare('SELECT keys_id, results FROM logic_daily_results WHERE day = ? ORDER BY draw_id');
    const counted = db.prepare('SELECT day, COUNT(*) AS n FROM logic_daily_results WHERE day >= ? AND day <= ? GROUP BY day');
    const dayBack = days => nigeriaDay(now() - days * DAY);
    const cache = new Map();   // day -> totals of every logic

    function save(id, day, results, real) { put.run(id, day, keysId, results, real); cache.delete(day); }

    // The bot's board: every logic's latest results, oldest first, matching board.draws.
    function remember(board) {
        if (!board?.markets || !Array.isArray(board.draws)) return 0;
        const rows = tracker.LOGICS.map(l => board.markets[l.market]?.find?.(x => x?.rule === l.rule)?.recent);
        let saved = 0;
        board.draws.forEach((draw, i) => {
            const id = Number(draw);
            const results = rows.map(r => typeof r === 'string' && r.length === board.draws.length && 'WL'.includes(r[i]) ? r[i] : '-').join('');
            if (!Number.isSafeInteger(id) || id < 1 || !/[WL]/.test(results)) return;
            const old = find.get(id);
            if (old?.real && old.keys_id === keysId && old.results === results) return;
            const day = dayOf(drawDay.get(id)?.day);   // not known yet: the next board still has this draw
            if (day) { save(id, day, results, 1); saved++; }
        });
        return saved;
    }

    // Works out the draws that have no result yet, a few at a time so the website keeps answering.
    async function work() {
        const first = dayBack(KEEP_DAYS - 1);
        prune.run(first);
        for (const day of cache.keys()) if (day < first) cache.delete(day);
        finished = null;
        const draws = db.prepare('SELECT draw_id AS id, day, balls FROM color_draws WHERE balls IS NOT NULL ORDER BY draw_id').all()
            .map(r => ({ id: r.id, day: dayOf(r.day), balls: r.balls.split(',').map(Number) })).filter(r => r.day)
            .map(r => ({ ...r, timestamp: `${r.day}T12:00:00+01:00` }));   // only the day matters
        const known = new Set(db.prepare('SELECT draw_id AS id FROM logic_daily_results').all().map(r => r.id));
        const practice = Object.fromEntries(learned.LOGICS.map(l => [`${l.market}:${l.rule}`,
            new Map(db.prepare(`SELECT draw_id AS id, outcome FROM ${GAMES[l.game].table} WHERE outcome IS NOT NULL`).all().map(r => [r.id, r.outcome]))]));
        let done = 0;
        for (let i = 0; i < draws.length; i++) {
            const d = draws[i];
            if (known.has(d.id) || d.day < first) continue;
            const before = draws.slice(Math.max(0, i - stay.WINDOW), i), sourceDay = before.at(-1)?.day;
            const stats = { ...fromDraws(before.filter(b => b.day === sourceDay), d.id), stays: stay.stays(before.map(b => [b.id, b.balls]), d.id) };
            const results = tracker.LOGICS.map(l => {
                if (learned.isLearned(l.rule)) return practice[l.key]?.get(d.id) || '-';
                const pick = tracker.pickFor(l, stats, d.id);
                return pick === null || pick === undefined ? '-' : judge(l.market, pick, d.balls);
            }).join('');
            save(d.id, d.day, results, 0);
            if (++done % BATCH === 0) await new Promise(resolve => later(resolve));
        }
        return done;
    }
    let running = null, filled = false;   // filled: every past day has been worked out since the start
    const fill = () => running ||= work().then(done => { filled = true; return done; }).finally(() => { running = null; });

    function logicDay(day) {
        if (!cache.has(day)) {
            const totals = Object.fromEntries(tracker.KEYS.map(key => [key, [0, 0, 0, 0]]));
            for (const row of byDay.all(day)) keyLists.get(row.keys_id)?.forEach((key, i) => { if (totals[key]) count(totals[key], row.results[i]); });
            cache.set(day, totals);
        }
        return cache.get(day);
    }

    // Every day's live prediction totals: Map of day -> { draws, markets: { betzero: totals } }. Days before yesterday no
    // longer change, so they are remembered and only newer draws are read again.
    let finished = null;   // { before: day, upTo: drawId, days }
    function liveDays() {
        const yesterday = dayBack(1);
        if (finished?.before !== yesterday) finished = null;
        const history = timeHistory.read({ days: KEEP_DAYS, afterDrawId: finished?.upTo || 0 }), days = new Map();
        let upTo = finished?.upTo || 0;
        for (const [id, date, codes] of history.rows) {
            const day = dayOf(date);
            if (!day) continue;
            if (!days.has(day)) days.set(day, { draws: 0, markets: Object.fromEntries(history.markets.map(m => [m, [0, 0, 0, 0]])) });
            const d = days.get(day);
            d.draws++;
            history.markets.forEach((m, i) => count(d.markets[m], codes[i]));
            if (day < yesterday) upTo = Math.max(upTo, id);
        }
        finished ||= { before: yesterday, upTo, days: new Map([...days].filter(([day]) => day < yesterday)) };
        return new Map([...finished.days, ...[...days].filter(([day]) => day >= yesterday)]);
    }

    // { today, days: [{ day, draws }] newest first, markets: { betzero: [{ rule, short, long, tone, days: [[picks, losses, highest, now] or null] }] } }
    // The first row of each market is the live prediction (rule null).
    function read(span = 7) {
        const size = Math.min(KEEP_DAYS, Math.max(1, span)), today = dayBack(0), from = dayBack(size - 1);
        const live = new Map([...liveDays()].filter(([day]) => day >= from && day <= today));
        const draws = new Map([...live].map(([day, d]) => [day, d.draws]));
        for (const row of counted.all(from, today)) draws.set(row.day, Math.max(draws.get(row.day) || 0, row.n));
        const days = [...draws].sort((a, b) => b[0].localeCompare(a[0])).map(([day, n]) => ({ day, draws: n }));
        const used = t => t?.[0] ? t : null;
        return { today, days, markets: Object.fromEntries(MARKETS.map(market => [market, [
            { rule: null, short: 'Live prediction', long: 'What the website and members get', tone: null, days: days.map(d => used(live.get(d.day)?.markets[market])) },
            ...tracker.LOGICS.filter(l => l.market === market).map(l => {
                const t = tracker.tagOf(l.rule);
                return { rule: l.rule, short: t.short, long: t.long, tone: t.tone, days: days.map(d => used(logicDay(d.day)[l.key])) };
            }),
        ]])) };
    }
    return { remember, fill, read, ready: () => filled };
}
module.exports = { KEEP_DAYS, dayOf, createDailyLogicStreaks };

'use strict';

const nigeriaDay = time => new Date(time + 3600000).toISOString().slice(0, 10);

// optional: markets the website derives itself; summaries imported from the worker may lack them.
function createDailyStreakArchive(db, keys, optional = []) {
    db.exec(`CREATE TABLE IF NOT EXISTS daily_streak_archive (
        day TEXT PRIMARY KEY, summary_json TEXT NOT NULL, outcomes_json TEXT
    )`);
    db.exec(`CREATE TABLE IF NOT EXISTS daily_streak_archive_settings (
        id INTEGER PRIMARY KEY CHECK(id=1), reset_at INTEGER NOT NULL
    )`);
    const resetSetting = db.prepare('SELECT reset_at FROM daily_streak_archive_settings WHERE id=1');
    const resetAt = () => Number(resetSetting.get()?.reset_at) || 0;
    const get = db.prepare('SELECT * FROM daily_streak_archive WHERE day = ?');
    const put = db.prepare(`INSERT INTO daily_streak_archive(day, summary_json, outcomes_json) VALUES (?, ?, ?)
        ON CONFLICT(day) DO UPDATE SET summary_json=excluded.summary_json, outcomes_json=excluded.outcomes_json`);
    const list = db.prepare('SELECT day, summary_json FROM daily_streak_archive ORDER BY day DESC');
    let cursor = 0;
    function recordMany(records) {
        const cutoff = resetAt();
        const groups = new Map();
        for (const record of records) {
            const time = Date.parse(record?.settledAt || record?.timestamp || '');
            if (!record?.result || !Number.isFinite(time) || time <= cutoff || !Number.isSafeInteger(Number(record.drawId))) continue;
            const day = nigeriaDay(time);
            if (!groups.has(day)) {
                const existing = get.get(day);
                // Closed days retain only aggregates; do not overwrite them with a partial replay.
                groups.set(day, existing && !existing.outcomes_json ? null : JSON.parse(existing?.outcomes_json || '{}'));
            }
            const outcomes = groups.get(day);
            if (outcomes) outcomes[String(record.drawId)] = Object.fromEntries(keys.map(key => [key,
                ['WIN', 'LOSS'].includes(record.result[key]) ? record.result[key] : 'SKIP']));
        }
        for (const [day, outcomes] of groups) {
            if (!outcomes) continue;
            const ordered = Object.entries(outcomes).sort((a, b) => Number(a[0]) - Number(b[0]));
            const markets = Object.fromEntries(keys.map(key => [key, { wins: 0, losses: 0, worstLosses: 0 }]));
            const runs = Object.fromEntries(keys.map(key => [key, 0]));
            for (const [, result] of ordered) for (const key of keys) {
                if (result[key] === 'WIN') { markets[key].wins++; runs[key] = 0; }
                else if (result[key] === 'LOSS') {
                    markets[key].losses++; runs[key]++;
                    markets[key].worstLosses = Math.max(markets[key].worstLosses, runs[key]);
                }
            }
            put.run(day, JSON.stringify({ day, draws: ordered.length, markets, resetAt: cutoff }), JSON.stringify(outcomes));
        }
    }
    return {
        recordMany,
        closeBefore(time) { db.prepare('UPDATE daily_streak_archive SET outcomes_json = NULL WHERE day < ?').run(nigeriaDay(time)); },
        dates() { return list.all().map(row => row.day).filter(day => day < nigeriaDay(Date.now())); },
        read(day) { const row = get.get(day); return row ? JSON.parse(row.summary_json) : null; },
        // Each market's average worst losing streak a day, over the latest finished days with nearly all their
        // draws (a full day has about 1,728). Days cut short would make the average too low.
        averages({ days = 30, leastDraws = 1296, now = Date.now() } = {}) {
            const today = nigeriaDay(now);
            const full = list.all().filter(row => row.day < today).map(row => JSON.parse(row.summary_json)).filter(item => item.draws >= leastDraws).slice(0, days);
            const markets = {};
            for (const key of keys) {
                const worst = full.map(item => item.markets[key]).filter(m => m && m.wins + m.losses).map(m => m.worstLosses);
                if (worst.length) markets[key] = { average: Math.round(worst.reduce((sum, value) => sum + value, 0) / worst.length * 10) / 10, days: worst.length };
            }
            return { days: full.length, from: full.at(-1)?.day || null, to: full[0]?.day || null, markets };
        },
        batch() {
            const rows = list.all();
            if (cursor >= rows.length) cursor = 0;
            const batch = rows.slice(cursor, cursor + 30).map(row => JSON.parse(row.summary_json));
            cursor += batch.length;
            return batch;
        },
        importSummaries(items) {
            if (!Array.isArray(items) || items.length > 30) throw new Error('Invalid daily archive batch');
            const cutoff = resetAt();
            for (const item of items) {
                // Both producers must use the same explicit reset. Reject delayed pre-reset batches.
                if ((Number(item?.resetAt) || 0) !== cutoff) continue;
                if (cutoff && item?.day < nigeriaDay(cutoff)) continue;
                if (!/^\d{4}-\d{2}-\d{2}$/.test(item?.day) || !Number.isSafeInteger(item.draws) || item.draws < 0) throw new Error('Invalid daily archive');
                const markets = {};
                for (const key of keys) {
                    const m = item.markets?.[key];
                    if (m === undefined && optional.includes(key)) continue;
                    if (!m || !['wins', 'losses', 'worstLosses'].every(k => Number.isSafeInteger(m[k]) && m[k] >= 0 && m[k] <= item.draws)) throw new Error('Invalid daily market');
                    markets[key] = { wins: m.wins, losses: m.losses, worstLosses: m.worstLosses };
                }
                put.run(item.day, JSON.stringify({ day: item.day, draws: item.draws, markets, resetAt: cutoff }), null);
            }
        }
    };
}
module.exports = { createDailyStreakArchive };

'use strict';
// Why a pick lost. For every settled draw the site keeps, per market:
//   o  the outcome, 'W' or 'L';
//   s  situations: facts known BEFORE the draw (for example "our number was in the last draw").
//      They are kept for wins too, so the page can compare how often we lose with and without each one.
//      A situation is left out when there were not enough earlier draws to know it.
//   h  for a loss, what the draw did (for example "the number that beat us was a repeat");
//   t  for a loss, the same in one sentence;
//   r  the rule that made the pick (adaptive-rules.js), when the record has one.
// Each row also keeps `_a`: each market's losing run and the run it had to beat, and any rule switches.
// Earlier draws come from the site's own history, which restarts each Nigeria midnight, so the
// first draws of a day have fewer situations.
const { bet49Numbers } = require('./bet49');
const betzeroSingle = require('./betzero-single');
const { getTotalColorOutcome } = require('./total-color');
const adaptiveRules = require('./adaptive-rules');

const MARKETS = ['betzero', 'betzeroSingle', 'bet49', 'rainbow', 'hilo', 'totalColor', 'totalColor1'];
const COLORS = ['red', 'blue', 'green'];
const CONTEXT = 10;          // earlier draws looked at
const KEEP_DAYS = 31;
const DAY = 86400000;
const RECENT = 25;           // latest losses listed per market
const MIN_GROUP = 100;       // picks needed on both sides before a situation is judged
const Z_LIMIT = 3;           // about 20 situations are compared at once, so a stricter bar than 1.96
const SWITCHES = 20;         // latest rule switches listed per market

const colourOf = n => n === 49 ? null : COLORS[(n - 1) % 3];
const sideOf = total => total <= 148 ? 'LOW' : total <= 151 ? 'MID' : 'HIGH';
const sum = balls => balls.reduce((a, b) => a + b, 0);
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const validDraw = b => Array.isArray(b) && b.length === 6 && new Set(b).size === 6 && b.every(n => Number.isInteger(n) && n >= 1 && n <= 49);
const countOf = (balls, colour) => balls.filter(n => colourOf(n) === colour).length;
const list = items => items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

// Plain-words labels, the same for every market that uses the key.
const SITUATIONS = {
    pickInLastDraw: { numbers: 'One of our numbers was in the last draw', one: 'Our number was in the last draw' },
    pickInLast5: { numbers: 'One of our numbers came out in the last 5 draws', one: 'Our number came out in the last 5 draws' },
    pickAwayLast10: { numbers: 'None of our numbers came out in the last 10 draws', one: 'Our number did not come out in the last 10 draws' },
    pickWonLastDraw: 'Our colour won the last draw',
    pickNoWinLast3: 'Our colour won none of the last 3 draws',
    sameWinnerLast3: 'One colour won each of the last 3 draws',
    leftOutWonLastDraw: 'The colour we left out won the last draw',
    leftOutWonLast3: 'The colour we left out won at least one of the last 3 draws',
    lastDrawSameSide: 'The last draw was on our side',
    lastDrawMid: 'The last draw was in the middle (149 to 151)',
    oppositeRun3: 'The other side came 3 draws in a row',
};
const HAPPENED = {
    oneHit: 'One of our numbers came out', severalHit: 'Two or more of our numbers came out',
    hitRepeat: 'A number that beat us was also in the last draw', hitRecent: 'A number that beat us came out 2 to 5 draws before',
    hitCold: 'A number that beat us had not come out in the last 10 draws',
    pickMissed: 'Our number did not come out', drawRepeats: 'The draw repeated a number from the last draw',
    drawColdNumbers: 'Two or more drawn numbers had not come out in the last 10 draws',
    pickOnce: 'Our colour came out only once (2 needed)', pickAbsent: 'Our colour did not come out',
    otherWon: 'Another colour won', tie: 'No single colour won (a tie)', leftOutWon: 'The colour we left out won',
    winnerRepeated: 'The winning colour also won the last draw',
    oppositeSide: 'The sum landed on the other side', midSum: 'The sum landed in the middle (149 to 151)',
    sideRepeated: 'The sum was on the same side as the last draw',
};
function situationLabel(market, key) {
    const label = SITUATIONS[key];
    return typeof label === 'string' ? label : label?.[market === 'betzero' ? 'numbers' : 'one'] || key;
}

// The draw's earlier draws, newest first, stopping at the first missing draw.
function earlierDraws(drawId, ballsById) {
    const out = [];
    for (let id = Number(drawId) - 1; out.length < CONTEXT; id--) {
        const balls = ballsById.get(id);
        if (!validDraw(balls)) break;
        out.push(balls);
    }
    return out;
}
// How many draws back a number was last seen (1 = the last draw), or null if not within the earlier draws.
function lastSeen(n, earlier) {
    const i = earlier.findIndex(b => b.includes(n));
    return i < 0 ? null : i + 1;
}

function numberSituations(picks, earlier) {
    const s = {}, seen = picks.map(n => lastSeen(n, earlier));
    if (earlier.length >= 1) s.pickInLastDraw = seen.some(k => k === 1);
    if (earlier.length >= 5) s.pickInLast5 = seen.some(k => k !== null && k <= 5);
    if (earlier.length >= 10) s.pickAwayLast10 = seen.every(k => k === null);
    return s;
}
function seenText(n, earlier) {
    const k = lastSeen(n, earlier);
    if (k === 1) return `${n} (also in the last draw)`;
    if (k !== null) return `${n} (last out ${k} draws before)`;
    return earlier.length >= CONTEXT ? `${n} (not out in the last ${CONTEXT} draws)` : String(n);
}

function explainNumbersLoss(picks, balls, earlier) {
    const hits = picks.filter(n => balls.includes(n)), h = [hits.length > 1 ? 'severalHit' : 'oneHit'];
    const seen = hits.map(n => lastSeen(n, earlier));
    if (seen.some(k => k === 1)) h.push('hitRepeat');
    if (seen.some(k => k !== null && k > 1 && k <= 5)) h.push('hitRecent');
    if (earlier.length >= CONTEXT && seen.some(k => k === null)) h.push('hitCold');
    return { h, t: `${list(hits.map(n => seenText(n, earlier)))} came out.` };
}
function explainBet49Loss(n, balls, earlier) {
    const h = ['pickMissed'];
    if (earlier.length && balls.some(b => earlier[0].includes(b))) h.push('drawRepeats');
    if (earlier.length >= CONTEXT && balls.filter(b => lastSeen(b, earlier) === null).length >= 2) h.push('drawColdNumbers');
    const k = lastSeen(n, earlier), when = k === 1 ? ', after coming out in the last draw' : k ? `, last out ${k} draws before` : '';
    return { h, t: `${n} did not come out${when}. Drawn: ${[...balls].sort((a, b) => a - b).join(', ')}.` };
}
function leaderText(balls) {
    const winner = getTotalColorOutcome(balls);
    return winner === 'black' ? 'no single colour won (a tie)' : `${winner} won with ${countOf(balls, winner)} balls`;
}
function winnerRepeated(balls, earlier) {
    const winner = getTotalColorOutcome(balls);
    return earlier.length > 0 && winner !== 'black' && getTotalColorOutcome(earlier[0]) === winner;
}

function colourSituations(colour, earlier) {
    const s = {}, winners = earlier.slice(0, 3).map(getTotalColorOutcome);
    if (earlier.length >= 1) s.pickWonLastDraw = winners[0] === colour;
    if (earlier.length >= 3) {
        s.pickNoWinLast3 = !winners.includes(colour);
        s.sameWinnerLast3 = winners[0] !== 'black' && winners.every(w => w === winners[0]);
    }
    return s;
}

// record: a settled record as the site keeps it; outcomes: { market: 'WIN' | 'LOSS' | ... };
// ballsById: Map of drawId -> drawn balls for earlier draws. Returns { market: { o, s, h?, t? } }.
function explain(record, outcomes, ballsById) {
    const balls = (record?.result?.balls || []).map(Number);
    if (!validDraw(balls)) return {};
    const earlier = earlierDraws(record.drawId, ballsById), p = record.predicted || {}, out = {};
    const adaptive = adaptiveRules.cleanRecord(record.adaptive);
    const add = (market, s, loss) => {
        const outcome = outcomes?.[market];
        if (outcome !== 'WIN' && outcome !== 'LOSS') return;
        out[market] = outcome === 'WIN' ? { o: 'W', s } : { o: 'L', s, ...loss() };
        if (adaptive?.rules?.[market]) out[market].r = adaptive.rules[market];
    };

    const four = Array.isArray(p.betzero) ? p.betzero.map(Number) : [];
    if (four.length === 4) add('betzero', numberSituations(four, earlier), () => explainNumbersLoss(four, balls, earlier));
    const single = betzeroSingle.recordPick(record);
    if (Number.isInteger(single)) add('betzeroSingle', numberSituations([single], earlier), () => explainNumbersLoss([single], balls, earlier));
    const hot = bet49Numbers(p.bet49)[0];
    if (Number.isInteger(hot)) add('bet49', numberSituations([hot], earlier), () => explainBet49Loss(hot, balls, earlier));

    const rainbow = String(p.rainbow || '').toLowerCase();
    if (COLORS.includes(rainbow)) add('rainbow', colourSituations(rainbow, earlier), () => {
        const k = countOf(balls, rainbow), h = [k ? 'pickOnce' : 'pickAbsent'];
        if (winnerRepeated(balls, earlier)) h.push('winnerRepeated');
        return { h, t: `${cap(rainbow)} came out ${k ? 'only once (2 needed)' : 'not at all'}; ${leaderText(balls)}.` };
    });
    const one = String(p.totalColor1?.top1?.[0] || '').toLowerCase();
    if (COLORS.includes(one)) add('totalColor1', colourSituations(one, earlier), () => {
        const winner = getTotalColorOutcome(balls), h = [winner === 'black' ? 'tie' : 'otherWon'];
        if (winnerRepeated(balls, earlier)) h.push('winnerRepeated');
        return { h, t: `We picked ${one} (${countOf(balls, one)} balls); ${leaderText(balls)}.` };
    });
    const leftOut = String(p.totalColor?.noWinColor || '').toLowerCase();
    if (COLORS.includes(leftOut) || leftOut === 'black') {
        const winners = earlier.slice(0, 3).map(getTotalColorOutcome), s = {};
        if (earlier.length >= 1) s.leftOutWonLastDraw = winners[0] === leftOut;
        if (earlier.length >= 3) {
            s.leftOutWonLast3 = winners.includes(leftOut);
            s.sameWinnerLast3 = winners[0] !== 'black' && winners.every(w => w === winners[0]);
        }
        add('totalColor', s, () => {
            const h = [leftOut === 'black' ? 'tie' : 'leftOutWon'];
            if (winnerRepeated(balls, earlier)) h.push('winnerRepeated');
            if (leftOut === 'black') return { h, t: `No colour won, which we left out; ${leaderText(balls)}.` };
            return { h, t: `${cap(leftOut)}, the colour we left out, won with ${countOf(balls, leftOut)} balls.` };
        });
    }

    const side = String(p.hilo || '').toUpperCase();
    if (side === 'HIGH' || side === 'LOW') {
        const sides = earlier.map(b => sideOf(sum(b))), other = side === 'HIGH' ? 'LOW' : 'HIGH', s = {};
        if (earlier.length >= 1) { s.lastDrawSameSide = sides[0] === side; s.lastDrawMid = sides[0] === 'MID'; }
        if (earlier.length >= 3) s.oppositeRun3 = sides.slice(0, 3).every(x => x === other);
        add('hilo', s, () => {
            const total = sum(balls), actual = sideOf(total), h = [actual === 'MID' ? 'midSum' : 'oppositeSide'];
            if (sides.length && sides[0] === actual) h.push('sideRepeated');
            let run = 1; while (run <= sides.length && sides[run - 1] === actual) run++;
            const runText = run >= 3 ? ` ${actual} has now come ${run} draws in a row.` : '';
            return { h, t: `We picked ${side}; the sum was ${total} (${actual}).${runText}` };
        });
    }
    if (Object.keys(out).length && adaptive) out._a = { runs: adaptive.runs, switched: adaptive.switched };
    return out;
}

// How far apart two loss rates are, in standard errors (two-proportion test).
function zGap(a, b) {
    const n = a.picks + b.picks, pooled = (a.losses + b.losses) / n;
    const se = Math.sqrt(pooled * (1 - pooled) * (1 / a.picks + 1 / b.picks));
    return se > 0 ? (a.losses / a.picks - b.losses / b.picks) / se : 0;
}

// Draw date 'DD-MON-YYYY HH:M' (Nigeria time, hour only) or an ISO time, in ms; null if unreadable.
function drawTime(raw) {
    if (typeof raw !== 'string') return null;
    if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)) { const t = Date.parse(raw); return Number.isFinite(t) ? t : null; }
    const m = /^(\d{2})-([A-Z]{3})-(\d{4}) (\d{2}):\d{1,2}(?::\d{2})?$/i.exec(raw);
    if (!m) return null;
    const month = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'].indexOf(m[2].toUpperCase());
    if (month < 0 || Number(m[4]) > 23) return null;
    return Date.UTC(Number(m[3]), month, Number(m[1]), Number(m[4])) - 3600000;
}

function createLossReview(db, now = () => Date.now()) {
    db.exec(`CREATE TABLE IF NOT EXISTS loss_review (
        draw_id INTEGER PRIMARY KEY, draw_time INTEGER NOT NULL, saved_at INTEGER NOT NULL, data TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS loss_review_time_idx ON loss_review(draw_time);`);
    const upsert = db.prepare(`INSERT INTO loss_review(draw_id, draw_time, saved_at, data) VALUES (?, ?, ?, ?)
        ON CONFLICT(draw_id) DO UPDATE SET draw_time = excluded.draw_time, data = excluded.data`);
    const prune = db.prepare('DELETE FROM loss_review WHERE saved_at < ?');
    let prunedAt = 0, cache = null;

    function remember(record, outcomes, ballsById) {
        const id = Number(record?.drawId);
        if (!Number.isSafeInteger(id) || id < 1) return false;
        const data = explain(record, outcomes, ballsById);
        if (!Object.keys(data).length) return false;
        upsert.run(id, drawTime(record.drawDate || record.timestamp) ?? now(), now(), JSON.stringify(data));
        cache = null;
        if (now() - prunedAt > 3600000) { prunedAt = now(); prune.run(now() - KEEP_DAYS * DAY); }
        return true;
    }

    // Totals per market for draws from `since` (ms) or the last `days` days, whichever is later, and
    // with `fromDraw`, only from that draw number on.
    function read({ days = 7, since = null, fromDraw = null } = {}) {
        const span = Math.min(KEEP_DAYS, Math.max(1, Number(days) || 7));
        const from = Math.max(now() - span * DAY, Number.isFinite(Number(since)) && since !== null ? Number(since) : -Infinity);
        const firstDraw = Number.isSafeInteger(Number(fromDraw)) && fromDraw !== null && fromDraw !== '' ? Number(fromDraw) : 0;
        const key = `${Math.floor(from / 60000)}:${firstDraw}`;
        if (cache?.key === key && now() - cache.at < 60000) return cache.value;
        const rows = db.prepare('SELECT draw_id, draw_time, data FROM loss_review WHERE draw_time >= ? AND draw_id >= ? ORDER BY draw_id DESC').all(from, firstDraw);
        const markets = Object.fromEntries(MARKETS.map(m => [m, { settled: 0, losses: 0, situations: {}, happened: {}, recent: [], rules: {}, switches: [], now: null }]));
        for (const row of rows) {
            let data; try { data = JSON.parse(row.data); } catch { continue; }
            for (const market of MARKETS) {
                const item = data[market], total = markets[market];
                if (!item) continue;
                const lost = item.o === 'L';
                total.settled++; if (lost) total.losses++;
                if (item.r) {
                    const r = total.rules[item.r] ||= { picks: 0, losses: 0 }; r.picks++; if (lost) r.losses++;
                    const run = data._a?.runs?.[market];
                    if (!total.now && Array.isArray(run)) total.now = { drawId: row.draw_id, rule: item.r, label: adaptiveRules.LABELS[item.r], run: run[0], longest: run[1] };
                }
                for (const x of data._a?.switched || []) if (x.market === market && total.switches.length < SWITCHES) total.switches.push({ ...x, time: row.draw_time,
                    fromLabel: adaptiveRules.LABELS[x.from], toLabel: adaptiveRules.LABELS[x.to],
                    replay: Object.entries(x.tally || {}).map(([rule, [losses, judged]]) => ({ rule, label: adaptiveRules.LABELS[rule], losses, judged })) });
                for (const [k, yes] of Object.entries(item.s || {})) {
                    const g = total.situations[k] ||= { yes: { picks: 0, losses: 0 }, no: { picks: 0, losses: 0 } };
                    const side = yes ? g.yes : g.no; side.picks++; if (lost) side.losses++;
                }
                if (lost) {
                    for (const k of item.h || []) total.happened[k] = (total.happened[k] || 0) + 1;
                    if (total.recent.length < RECENT) total.recent.push({ drawId: row.draw_id, time: row.draw_time, story: String(item.t || '') });
                }
            }
        }
        // When rule switching started: the first draw saved with rules and the hour it was in (draw
        // times are whole hours, so the page also filters by draw number to leave out older picks).
        const first = db.prepare(`SELECT MIN(draw_id) AS id, MIN(draw_time) AS t FROM loss_review WHERE instr(data, '"_a":') > 0`).get();
        const started = Number.isFinite(first?.t) && Number.isSafeInteger(first?.id);
        const value = { from, rulesSince: started ? first.t : null, rulesFromDraw: started ? first.id : null, markets: Object.fromEntries(MARKETS.map(market => {
            const t = markets[market];
            const situations = Object.entries(t.situations).map(([k, g]) => {
                const enough = g.yes.picks >= MIN_GROUP && g.no.picks >= MIN_GROUP, z = enough ? zGap(g.yes, g.no) : null;
                const verdict = !enough ? 'few' : z >= Z_LIMIT ? 'worse' : z <= -Z_LIMIT ? 'better' : 'same';
                return { key: k, label: situationLabel(market, k), yes: g.yes, no: g.no, z, verdict };
            });
            const happened = Object.entries(t.happened).sort((a, b) => b[1] - a[1]).map(([k, count]) => ({ key: k, label: HAPPENED[k] || k, count }));
            const rules = adaptiveRules.RULES[market].map(rule => ({ rule, label: adaptiveRules.LABELS[rule], ...(t.rules[rule] || { picks: 0, losses: 0 }) }));
            return [market, { settled: t.settled, losses: t.losses, situations, happened, recent: t.recent, rules, now: t.now, switches: t.switches }];
        })) };
        cache = { key, at: now(), value };
        return value;
    }

    // Each market's rule periods since rule switching started (all kept draws), oldest first:
    // { rule, label, startDraw, startTime, endDraw, endTime, draws, picks, losses, streaks, run, longest,
    //   counts: { 2, 3, 4, '5+' }, endedBy, open, fromStart }. fromStart: in use since the first draw kept. streaks lists every finished losing
    // streak in order (skips do not break a streak); run is the open streak; endedBy is the streak
    // that made the rule switch. Also a summary per rule over all its periods.
    let periodCache = null;
    function periods() {
        if (periodCache && now() - periodCache.at < 60000) return periodCache.value;
        const first = db.prepare(`SELECT MIN(draw_id) AS id FROM loss_review WHERE instr(data, '"_a":') > 0`).get();
        const value = rulePeriods(Number.isSafeInteger(first?.id)
            ? db.prepare('SELECT draw_id, draw_time, data FROM loss_review WHERE draw_id >= ? ORDER BY draw_id ASC').all(first.id) : []);
        periodCache = { at: now(), value };
        return value;
    }

    const plainRemember = remember;
    return { remember: (...args) => { const saved = plainRemember(...args); if (saved) periodCache = null; return saved; }, read, periods };
}

const tally = streaks => {
    const counts = { 2: 0, 3: 0, 4: 0, '5+': 0 };
    for (const s of streaks) if (s >= 5) counts['5+']++; else if (s >= 2) counts[s]++;
    return counts;
};

// rows: loss_review rows ({ draw_id, draw_time, data }), oldest first, from the first draw with rules.
function rulePeriods(rows) {
    const out = Object.fromEntries(MARKETS.map(m => [m, []]));
    const firstDraw = rows.length ? rows[0].draw_id : null;
    // A finished (or, at the end, still running) streak: kept as the period's worst when it is the longest so far.
    // A later streak of the same length takes over, so the worst shown is the most recent.
    const note = (p, running = false) => {
        if (p.run && (!p.worst || p.run >= p.worst.length)) p.worst = { length: p.run, from: p.runFrom, to: p.runTo, fromTime: p.runFromTime, toTime: p.runToTime, running };
    };
    const endRun = p => { if (p.run) { p.streaks.push(p.run); note(p); } p.run = 0; };
    const close = (p, final) => { const run = p.run; endRun(p); p.endedBy = final ? run || null : null; p.open = false; };
    for (const row of rows) {
        let data; try { data = JSON.parse(row.data); } catch { continue; }
        for (const market of MARKETS) {
            const item = data[market], list = out[market];
            const switched = (data._a?.switched || []).find(x => x.market === market);
            const rule = item?.r || switched?.to;
            if (!rule) continue;
            let p = list[list.length - 1];
            if (!p || p.rule !== rule || switched) {
                if (p) close(p, true);
                // A market's first period that no switch began has been in use since the first draw kept.
                const fromStart = !switched && !list.length;
                p = { rule, label: adaptiveRules.LABELS[rule], startDraw: switched?.drawId ?? (fromStart ? firstDraw : row.draw_id), startTime: row.draw_time,
                    endDraw: row.draw_id, endTime: row.draw_time, picks: 0, losses: 0, streaks: [], run: 0, open: true, fromStart, worst: null };
                list.push(p);
            }
            p.endDraw = row.draw_id; p.endTime = row.draw_time;
            if (!item) continue;
            p.picks++;
            if (item.o === 'L') {
                p.losses++;
                if (!p.run) { p.runFrom = row.draw_id; p.runFromTime = row.draw_time; }
                p.run++; p.runTo = row.draw_id; p.runToTime = row.draw_time;
            } else endRun(p);
        }
    }
    const markets = {};
    for (const market of MARKETS) {
        const list = out[market].map(p => {
            if (p.open) note(p, true);
            const all = p.open && p.run ? [...p.streaks, p.run] : p.streaks;
            const { runFrom, runTo, runFromTime, runToTime, ...kept } = p;
            return { ...kept, draws: p.endDraw - p.startDraw + 1, longest: all.length ? Math.max(...all) : 0, counts: tally(all) };
        });
        // Each rule over all its periods, worst first: longest losing streak, then loss rate; unused rules last.
        const rules = adaptiveRules.RULES[market].map((rule, order) => {
            const mine = list.filter(p => p.rule === rule), all = mine.flatMap(p => p.open && p.run ? [...p.streaks, p.run] : p.streaks);
            const worst = mine.reduce((w, p) => p.worst && (!w || p.worst.length >= w.length) ? { ...p.worst, periodStart: p.startDraw } : w, null);
            return { rule, label: adaptiveRules.LABELS[rule], order, periods: mine.length, picks: mine.reduce((s, p) => s + p.picks, 0),
                losses: mine.reduce((s, p) => s + p.losses, 0), longest: all.length ? Math.max(...all) : 0, counts: tally(all), worst };
        }).sort((a, b) => (b.periods > 0) - (a.periods > 0) || b.longest - a.longest
            || (b.picks ? b.losses / b.picks : 0) - (a.picks ? a.losses / a.picks : 0) || a.order - b.order);
        // The rule (or rules, on a tie) with the market's longest losing streak.
        const top = rules.length ? rules[0].longest : 0;
        const worst = top > 0 ? rules.filter(r => r.longest === top).map(r => ({ rule: r.rule, label: r.label, ...r.worst })) : [];
        markets[market] = { periods: list.slice(-500), rules, worst };
    }
    return { fromDraw: firstDraw, markets };
}

// Each rule's longest losing streak per market, for rules that have been used: { market: { rule: n } }.
function worstByRule(periods) {
    const out = {};
    for (const market of MARKETS) {
        const rules = periods?.markets?.[market]?.rules || [];
        out[market] = Object.fromEntries(rules.filter(r => r.periods > 0).map(r => [r.rule, r.longest]));
    }
    return out;
}

module.exports = { createLossReview, explain, drawTime, rulePeriods, worstByRule, MARKETS, SITUATIONS, HAPPENED };

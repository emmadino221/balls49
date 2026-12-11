'use strict';
// Read-only test: would a PLAY / WAIT rule have helped the Virtual Football picks?
// Uses the settled picks the website has saved (site_virtual_matches). Changes nothing.
//
//   node scripts/vf-pick-backtest.js [path/to/site_users.sqlite]
//
// For each market it checks two ideas:
//   1. confidence - do picks with higher model confidence win more often?
//   2. form       - does the next round win more often after a win, or after losses?
// A rule only counts if it held up in BOTH halves of the history (older half and newer half),
// so one lucky stretch can't make it look good.
const path = require('path');
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');

const file = path.resolve(process.argv[2] || process.env.SITE_DB_PATH || path.join(process.cwd(), 'site_users.sqlite'));
if (!fs.existsSync(file)) { console.error(`Database not found: ${file}\nPass the path: node scripts/vf-pick-backtest.js /path/to/site_users.sqlite`); process.exit(1); }
const db = new DatabaseSync(file, { readOnly: true });
const has = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='site_virtual_matches'").get();
if (!has) { console.error(`No Virtual Football table in ${file}. Is this the website database?`); process.exit(1); }

const NAMES = { win: 'Win', over: 'Over 1.5', over25: 'Over 2.5', under: 'Under 1.5', gg: 'GG', ng: 'NG' };
function settle(m, market) {
    const s = typeof m.score === 'string' ? m.score.match(/^(\d{1,2})-(\d{1,2})$/) : null;
    if (!s) return null;
    const h = Number(s[1]), a = Number(s[2]);
    if (market === 'win') return m.pick === (h > a ? 'HOME' : h < a ? 'AWAY' : 'DRAW');
    if (market === 'over') return h + a >= 2;
    if (market === 'over25') return h + a >= 3;
    if (market === 'under') return h + a <= 1;
    if (market === 'gg') return m.btts === 'GG' && h > 0 && a > 0;
    if (market === 'ng') return m.btts === 'NG' && !(h > 0 && a > 0);
    return null;
}
function confidence(m, market) {
    const v = market === 'win' ? m.confidence : market === 'over25' ? m.over25Confidence
        : market === 'under' ? (Number.isFinite(m.over15Confidence) ? 100 - m.over15Confidence : null)
        : market === 'over' && m.goals15 != null ? m.over15Confidence : m.bttsConfidence;
    return Number.isFinite(v) ? v : null;
}

// One bet per round per market, as a member plays it. Over 1.5 is two picks that must both win;
// its confidence is the lower of the two.
const rounds = Object.fromEntries(Object.keys(NAMES).map(k => [k, new Map()]));
for (const { payload } of db.prepare("SELECT payload FROM site_virtual_matches WHERE COALESCE(json_array_length(payload, '$.selectedMarkets'), 0) > 0").all()) {
    const m = JSON.parse(payload);
    if (m.status !== 'REPORTED' || !m.roundId || !Array.isArray(m.selectedMarkets)) continue;
    for (const market of m.selectedMarkets) {
        if (!rounds[market]) continue;
        if (market === 'over' && m.goals15 == null && m.btts !== 'GG') continue;
        if (market === 'under' && m.goals15 !== 'UNDER') continue;
        const key = `${String(m.id).split(':')[0]}:${m.roundId}`;
        if (!rounds[market].has(key)) rounds[market].set(key, { at: m.createdAt, picks: [] });
        rounds[market].get(key).picks.push({ won: settle(m, market), conf: confidence(m, market), odds: m.winOdds });
    }
}

const pct = (w, n) => n ? `${(w / n * 100).toFixed(1)}%` : '–';
const rate = list => ({ n: list.length, w: list.filter(r => r.won).length });
// How unusual a difference is (two-proportion z). Above about 2 is unlikely to be chance.
function z(a, b) {
    if (!a.n || !b.n) return 0;
    const p = (a.w + b.w) / (a.n + b.n), se = Math.sqrt(p * (1 - p) * (1 / a.n + 1 / b.n));
    return se ? (a.w / a.n - b.w / b.n) / se : 0;
}
const line = (label, r, extra = '') => `    ${label.padEnd(30)} ${String(r.n).padStart(5)} rounds  won ${pct(r.w, r.n).padStart(6)}${extra}`;

const verdicts = [];
console.log(`Virtual Football PLAY / WAIT test – ${file}\n`);
for (const [market, map] of Object.entries(rounds)) {
    const list = [...map.values()]
        .filter(r => r.picks.every(p => p.won !== null) && r.picks.length === (market === 'over' ? 2 : 1))
        .map(r => ({ at: r.at, won: r.picks.every(p => p.won), conf: r.picks.some(p => p.conf === null) ? null : Math.min(...r.picks.map(p => p.conf)), odds: r.picks[0].odds }))
        .sort((a, b) => a.at - b.at);
    console.log(`== ${NAMES[market]} ==`);
    if (list.length < 60) { console.log(`    only ${list.length} settled rounds – too few to judge\n`); verdicts.push(`${NAMES[market]}: too few rounds (${list.length})`); continue; }
    const all = rate(list);
    const from = new Date(list[0].at + 3600000).toISOString().slice(0, 10), to = new Date(list.at(-1).at + 3600000).toISOString().slice(0, 10);
    console.log(line(`every pick (${from} to ${to})`, all));
    if (market === 'win') {
        const implied = list.filter(r => r.odds > 1).reduce((t, r) => t + 1 / r.odds, 0) / Math.max(1, list.filter(r => r.odds > 1).length);
        console.log(`    bookmaker odds expect about ${(implied * 100).toFixed(1)}% on these picks`);
    }

    // 1. Confidence: the top third against the rest, then the same cut-off on each half.
    const withConf = list.filter(r => r.conf !== null);
    let confVerdict = 'no confidence saved';
    if (withConf.length >= 60) {
        const sorted = withConf.map(r => r.conf).sort((a, b) => a - b);
        const cut = sorted[Math.floor(sorted.length * 2 / 3)];
        const third = Math.floor(sorted.length / 3);
        const low = sorted[third];
        console.log(`    by confidence (cut-offs ${low.toFixed(0)}% and ${cut.toFixed(0)}%):`);
        const lowR = rate(withConf.filter(r => r.conf < low)), midR = rate(withConf.filter(r => r.conf >= low && r.conf < cut)), topR = rate(withConf.filter(r => r.conf >= cut));
        console.log(line(`  low   (< ${low.toFixed(0)}%)`, lowR));
        console.log(line(`  middle`, midR));
        console.log(line(`  high  (>= ${cut.toFixed(0)}%)`, topR));
        const rest = rate(withConf.filter(r => r.conf < cut));
        const half = Math.floor(withConf.length / 2);
        const halves = [withConf.slice(0, half), withConf.slice(half)].map(h => ({ top: rate(h.filter(r => r.conf >= cut)), rest: rate(h.filter(r => r.conf < cut)) }));
        halves.forEach((h, i) => console.log(`      ${i ? 'newer' : 'older'} half: high ${pct(h.top.w, h.top.n)} (${h.top.n}) vs rest ${pct(h.rest.w, h.rest.n)} (${h.rest.n})`));
        const zTop = z(topR, rest);
        const holds = halves.every(h => h.top.n >= 15 && h.rest.n && h.top.w / h.top.n > h.rest.w / h.rest.n);
        console.log(`      difference strength: ${zTop.toFixed(2)} (2 or more = unlikely to be chance)`);
        confVerdict = zTop >= 2 && holds ? `PLAY at ${cut.toFixed(0)}%+ helps (${pct(topR.w, topR.n)} vs ${pct(rest.w, rest.n)})`
            : zTop >= 1 && holds ? `maybe: high confidence ${pct(topR.w, topR.n)} vs ${pct(rest.w, rest.n)}, not strong yet`
            : `no help (high ${pct(topR.w, topR.n)} vs rest ${pct(rest.w, rest.n)})`;
    }

    // 2. Form: the next round after a win, after 1 loss, after 2+ losses in a row.
    const after = { win: [], loss1: [], loss2: [] };
    let run = 0;
    for (let i = 0; i < list.length; i++) {
        if (i > 0) (list[i - 1].won ? after.win : run === 1 ? after.loss1 : after.loss2).push(list[i]);
        run = list[i].won ? 0 : run + 1;
    }
    console.log(`    by the round before:`);
    console.log(line(`  after a win`, rate(after.win)));
    console.log(line(`  after 1 loss`, rate(after.loss1)));
    console.log(line(`  after 2+ losses in a row`, rate(after.loss2)));
    const zForm = z(rate(after.win), rate([...after.loss1, ...after.loss2]));
    // The same direction in both halves, or it is not counted.
    const formHalves = [list.slice(0, Math.floor(list.length / 2)), list.slice(Math.floor(list.length / 2))].map(h => {
        const w = [], l = [];
        for (let i = 1; i < h.length; i++) (h[i - 1].won ? w : l).push(h[i]);
        const rw = rate(w), rl = rate(l);
        return rw.n && rl.n ? rw.w / rw.n - rl.w / rl.n : 0;
    });
    formHalves.forEach((d, i) => console.log(`      ${i ? 'newer' : 'older'} half: after a win minus after a loss = ${(d * 100).toFixed(1)} points`));
    const sameWay = formHalves.every(d => Math.sign(d) === Math.sign(zForm) && Math.abs(d) >= 0.03);
    const formVerdict = Math.abs(zForm) >= 2.5 && sameWay ? `form matters (${zForm > 0 ? 'better after a win' : 'better after a loss'}, strength ${zForm.toFixed(2)})` : 'form makes no real difference';
    console.log(`      after a win vs after a loss strength: ${zForm.toFixed(2)}\n`);
    verdicts.push(`${NAMES[market]}: ${all.n} rounds, won ${pct(all.w, all.n)}. Confidence: ${confVerdict}. ${formVerdict}.`);
}
console.log('== SUMMARY ==');
for (const v of verdicts) console.log(`  ${v}`);

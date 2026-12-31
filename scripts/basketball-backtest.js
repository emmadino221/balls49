#!/usr/bin/env node
// Read-only backtest for basketball-model.js. It changes nothing on the site.
// It replays past seasons day by day, using only games finished before each day.
//
// Data: NBA schedules from the open sportsdataverse project (CC BY 4.0), one CSV per season.
//   node scripts/basketball-backtest.js <folder> --download   fetch the files, then run
//   node scripts/basketball-backtest.js <folder>              run on files already there
//   add --tune to search the settings on the older seasons
// An optional el.json in the folder ([{season,time,homeId,awayId,homePoints,awayPoints}]) tests EuroLeague.
// An optional lines.json (the project's games-archive.json) compares over/under with bookmaker lines.
'use strict';
const fs = require('fs');
const path = require('path');
const { fitRatings, predictGame, overChance, LEAGUE_SETTINGS, SAFER_POINTS, MINIMUM_WEIGHT } = require('../basketball-model');

const DAY = 86400000;
const SEASONS = [2021, 2022, 2023, 2024, 2025, 2026, 2027]; // the year a season ends
const SOURCE = 'https://github.com/sportsdataverse/sportsdataverse-data/releases/download/espn_nba_schedules/nba_schedule_';

function parseCsv(text) {
    const rows = []; let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
        else if (c === '"') quoted = true;
        else if (c === ',') { row.push(cell); cell = ''; }
        else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
        else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    const names = rows.shift();
    return rows.filter(r => r.length === names.length).map(r => Object.fromEntries(names.map((name, i) => [name, r[i]])));
}

function loadNba(folder) {
    const games = [];
    for (const season of SEASONS) {
        const file = path.join(folder, `${season}.csv`);
        if (!fs.existsSync(file)) continue;
        for (const r of parseCsv(fs.readFileSync(file, 'utf8'))) {
            // season_type 2 and 3 are the regular season and playoffs; ids over 30 are all-star teams.
            if (!/true/i.test(r.status_type_completed) || !['2', '3', '5'].includes(String(parseInt(r.season_type, 10))) || Number(r.home_id) > 30 || Number(r.away_id) > 30) continue;
            const game = { season, time: Date.parse(r.date), homeId: Number(r.home_id), awayId: Number(r.away_id), home: r.home_abbreviation, away: r.away_abbreviation,
                homePoints: Number(r.home_score), awayPoints: Number(r.away_score) };
            if (game.time && game.homePoints > 0 && game.awayPoints > 0) games.push(game);
        }
    }
    return games.sort((a, b) => a.time - b.time);
}

function loadLines(folder) {
    const file = path.join(folder, 'lines.json'), lines = new Map();
    if (!fs.existsSync(file)) return lines;
    for (const g of JSON.parse(fs.readFileSync(file, 'utf8'))) {
        const total = Number(g.game_over_under), spread = Number(g.line);
        if (total > 150) lines.set(`${String(g.game_date).slice(0, 10)}|${g.home_team_score}|${g.visit_team_score}`, { total, spread });
    }
    return lines;
}

// lead: how many days before the game the prediction is made.
function replay(games, league, seasons, options, lead = 0) {
    const rows = []; let day = null, model = null;
    for (const game of games) {
        if (!seasons.includes(game.season)) continue;
        const today = Math.floor((game.time - 12 * 3600000) / DAY);
        if (today !== day) { day = today; model = fitRatings(games, day * DAY + 12 * 3600000 - lead * DAY, league, options); }
        const p = predictGame(model, game.homeId, game.awayId, game.time);
        if (Math.min(p.homeWeight, p.awayWeight) < MINIMUM_WEIGHT) continue;
        rows.push({ game, p, mean: model.mean, day });
    }
    return rows;
}
const average = list => list.reduce((sum, value) => sum + value, 0) / Math.max(1, list.length);
const percent = value => `${(value * 100).toFixed(1)}%`;
const homeWon = r => r.game.homePoints > r.game.awayPoints;
const points = r => r.game.homePoints + r.game.awayPoints;
const loss = rows => average(rows.map(r => -Math.log(Math.max(1e-6, homeWon(r) ? r.p.home : 1 - r.p.home))));
const spreadOf = list => { const m = average(list); return Math.sqrt(average(list.map(v => (v - m) ** 2))); };
const totalError = rows => average(rows.map(r => Math.abs(points(r) - r.p.total)));

function report(title, rows, league, settings, lines) {
    if (!rows.length) return;
    const right = r => (r.p.home >= 0.5) === homeWon(r), sure = r => Math.max(r.p.home, 1 - r.p.home);
    console.log(`\n${title}: ${rows.length} games`);
    console.log(`  straight win right ${percent(average(rows.map(right)))} (always the home team ${percent(average(rows.map(homeWon)))}), log loss ${loss(rows).toFixed(4)}`);
    for (const [low, high] of [[0.5, 0.6], [0.6, 0.7], [0.7, 0.8], [0.8, 1.01]]) {
        const band = rows.filter(r => sure(r) >= low && sure(r) < high);
        if (band.length) console.log(`    said ${percent(low)}-${percent(Math.min(1, high))}: ${band.length} games, said ${percent(average(band.map(sure)))}, right ${percent(average(band.map(right)))}`);
    }
    console.log(`  spread of the margin ${spreadOf(rows.map(r => r.game.homePoints - r.game.awayPoints - r.p.margin)).toFixed(1)}, of the total ${spreadOf(rows.map(r => points(r) - r.p.total)).toFixed(1)}; average miss on the total ${totalError(rows).toFixed(1)}, bias ${average(rows.map(r => points(r) - r.p.total)).toFixed(1)}`);
    const step = SAFER_POINTS[league];
    const safer = rows.map(r => {
        const over = r.p.total >= 2 * r.mean, line = Math.floor(r.p.total + (over ? -step : step)) + 0.5, chance = overChance(r.p.total, line, settings.totalSpread);
        return { over, chance: over ? chance : 1 - chance, won: over === points(r) > line, day: r.day };
    });
    for (const over of [true, false]) { const kept = safer.filter(s => s.over === over); console.log(`  published ${over ? 'over ' : 'under'} (${step} points safer): ${kept.length} picks, said ${percent(average(kept.map(s => s.chance)))}, right ${percent(average(kept.map(s => s.won)))}`); }
    // One combination of each size per three days, from the surest pick of each game.
    const blocks = new Map();
    rows.forEach((r, i) => {
        const best = sure(r) >= safer[i].chance ? { chance: sure(r), won: right(r) } : safer[i], key = Math.floor(r.day / 3);
        blocks.set(key, [...(blocks.get(key) || []), best]);
    });
    for (const size of [3, 5, 10, 20]) {
        const lists = [...blocks.values()].filter(b => b.length >= size).map(b => b.sort((x, y) => y.chance - x.chance).slice(0, size).every(x => x.won));
        if (lists.length) console.log(`  ${size}-game combination: ${lists.length} lists, all won ${percent(average(lists))}`);
    }
    const priced = rows.map(r => ({ r, line: lines.get(`${new Date(r.game.time - 8 * 3600000).toISOString().slice(0, 10)}|${r.game.homePoints}|${r.game.awayPoints}`) })).filter(x => x.line);
    if (priced.length > 100) {
        const played = priced.filter(x => points(x.r) !== x.line.total);
        console.log(`  against bookmaker lines (${priced.length} games): our side of their total right ${percent(average(played.map(x => (x.r.p.total > x.line.total) === points(x.r) > x.line.total)))}; average miss ours ${totalError(priced.map(x => x.r)).toFixed(1)}, theirs ${average(priced.map(x => Math.abs(points(x.r) - x.line.total))).toFixed(1)}`);
        const favourites = priced.filter(x => x.line.spread);
        console.log(`    straight win: bookmaker's favourite right ${percent(average(favourites.map(x => (x.line.spread < 0) === homeWon(x.r))))}, ours ${percent(average(favourites.map(x => right(x.r))))}`);
    }
}

// --tune=60,100 tries those half-lives only, so parts can run side by side.
function tune(games, league, seasons) {
    const halfLives = (process.argv.find(a => a.startsWith('--tune=')) || '--tune=60,90,120,180').slice(7).split(',').map(Number);
    console.log(`\nTuning ${league} on seasons ${seasons.join(', ')}`);
    const results = [];
    for (const halfLifeDays of halfLives) for (const prior of [3, 6, 10]) for (const tired of league === 'NBA' ? [0, 1.5, 3] : [0]) for (const driftDays of [12, 25]) {
        const rows = replay(games, league, seasons, { halfLifeDays, prior, tired, driftDays });
        results.push({ halfLifeDays, prior, tired, driftDays, loss: loss(rows), total: totalError(rows) });
    }
    results.sort((a, b) => a.loss + a.total / 100 - b.loss - b.total / 100);
    for (const r of results.slice(0, 6)) console.log(`  half-life ${r.halfLifeDays}, prior ${r.prior}, tired ${r.tired}, drift ${r.driftDays}: log loss ${r.loss.toFixed(4)}, total miss ${r.total.toFixed(2)}`);
}

(async () => {
    const folder = process.argv[2];
    if (!folder) { console.log('Usage: node scripts/basketball-backtest.js <folder> [--download] [--tune]'); process.exit(1); }
    if (process.argv.includes('--download')) for (const season of SEASONS) {
        const response = await fetch(`${SOURCE}${season}.csv`);
        if (!response.ok) { console.log(`Season ${season}: HTTP ${response.status}`); continue; }
        fs.mkdirSync(folder, { recursive: true });
        fs.writeFileSync(path.join(folder, `${season}.csv`), Buffer.from(await response.arrayBuffer()));
    }
    const nba = loadNba(folder), lines = loadLines(folder);
    console.log(SEASONS.map(s => `${s}: ${nba.filter(g => g.season === s).length} NBA games`).join(', '));
    if (process.argv.some(a => a.startsWith('--tune'))) tune(nba, 'NBA', [2023, 2024]);
    if (process.argv.includes('--tune-only')) return;
    for (const seasons of [[2022, 2023, 2024], [2025], [2026], [2027]]) report(`NBA, seasons ending ${seasons.join(', ')}`, replay(nba, 'NBA', seasons, {}), 'NBA', LEAGUE_SETTINGS.NBA, lines);
    report('NBA 2025-2027, predicted three days ahead', replay(nba, 'NBA', [2025, 2026, 2027], {}, 3), 'NBA', LEAGUE_SETTINGS.NBA, lines);
    const file = path.join(folder, 'el.json');
    if (fs.existsSync(file)) {
        const el = JSON.parse(fs.readFileSync(file, 'utf8')).sort((a, b) => a.time - b.time), seasons = [...new Set(el.map(g => g.season))].sort();
        if (process.argv.some(a => a.startsWith('--tune'))) tune(el, 'EL', seasons.slice(1, 2));
        for (const season of seasons.slice(1)) report(`EuroLeague ${season}`, replay(el, 'EL', [season], {}), 'EL', LEAGUE_SETTINGS.EL, new Map());
    }
})().catch(error => { console.error(error); process.exit(1); });

'use strict';
// Team-strength model for basketball (NBA and EuroLeague).
//
// Every team gets an attack and a defence rating in points above or below the league average,
// fitted together so that points against strong defences count for more. Recent games weigh more
// than old ones, and teams with few games are pulled towards the average. The expected points of
// both teams give the winner; the expected total gives over and under.
//
// The settings of each league were chosen with scripts/basketball-backtest.js on past seasons.

const LEAGUE_SETTINGS = {
    NBA: { halfLifeDays: 100, prior: 4, tired: 2.5, driftDays: 12, marginSpread: 13.2, totalSpread: 19, meanTeam: 114, homeEdge: 2.2 },
    EL: { halfLifeDays: 100, prior: 4, tired: 0, driftDays: 12, marginSpread: 11.5, totalSpread: 17.5, meanTeam: 84, homeEdge: 3.5 }
};
const MEAN_PRIOR = 20;          // games' worth of the starting league average
const DAY = 86400000;
const MINIMUM_WEIGHT = 5;       // recent games (after age weighting) both teams need before a pick is saved
const SAFER_POINTS = { NBA: 12, EL: 10 }; // how far the published line sits from our expected total

const timeOf = game => (typeof game.time === 'number' ? game.time : Date.parse(game.kickoff));

function fitRatings(games, at, league = 'NBA', options = {}) {
    const o = { ...LEAGUE_SETTINGS[league], ...options };
    const rows = [], last = new Map();
    let weightSum = 0, points = 0, edge = 0;
    for (const game of games) {
        const time = timeOf(game);
        if (!(time < at) || !(game.homePoints > 0) || !(game.awayPoints > 0)) continue;
        for (const id of [game.homeId, game.awayId]) if (time > (last.get(id) || 0)) last.set(id, time);
        const weight = Math.pow(0.5, (at - time) / DAY / o.halfLifeDays);
        if (weight < 0.02) continue;
        rows.push({ home: game.homeId, away: game.awayId, homePoints: game.homePoints, awayPoints: game.awayPoints, weight });
        weightSum += weight; points += weight * (game.homePoints + game.awayPoints) / 2; edge += weight * (game.homePoints - game.awayPoints);
    }
    const mean = (points + MEAN_PRIOR * o.meanTeam) / (weightSum + MEAN_PRIOR);
    const homeEdge = (edge + 200 * o.homeEdge) / (weightSum + 200);
    const teams = new Map();
    for (const row of rows) for (const id of [row.home, row.away]) {
        if (!teams.has(id)) teams.set(id, { attack: 0, defence: 0, weight: 0 });
        teams.get(id).weight += row.weight;
    }
    // Each step sets a rating to its team's average surprise, given everybody else's ratings.
    for (let step = 0; step < 12; step++) {
        for (const side of ['attack', 'defence']) {
            const sums = new Map();
            const add = (id, value) => sums.set(id, (sums.get(id) || 0) + value);
            for (const row of rows) {
                const home = teams.get(row.home), away = teams.get(row.away);
                const homeExtra = row.homePoints - mean - homeEdge / 2, awayExtra = row.awayPoints - mean + homeEdge / 2;
                if (side === 'attack') { add(row.home, row.weight * (homeExtra - away.defence)); add(row.away, row.weight * (awayExtra - home.defence)); }
                else { add(row.away, row.weight * (homeExtra - home.attack)); add(row.home, row.weight * (awayExtra - away.attack)); }
            }
            for (const [id, team] of teams) team[side] = (sums.get(id) || 0) / (team.weight + o.prior);
        }
    }
    // Scoring drifts from month to month: follow how far recent totals fell from what the ratings expected.
    let drift = 0, driftWeight = 40;
    for (const row of rows) {
        const home = teams.get(row.home), away = teams.get(row.away), weight = Math.pow(row.weight, o.halfLifeDays / o.driftDays);
        drift += weight * (row.homePoints + row.awayPoints - 2 * mean - home.attack - home.defence - away.attack - away.defence);
        driftWeight += weight;
    }
    return { league, mean: mean + drift / driftWeight / 2, homeEdge, teams, last, options: o, games: rows.length };
}

// Chance (0..1) that a normally spread value ends below `value`.
function normalBelow(value) {
    const t = 1 / (1 + 0.2316419 * Math.abs(value));
    const tail = Math.exp(-value * value / 2) / Math.sqrt(2 * Math.PI)
        * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return value >= 0 ? 1 - tail : tail;
}

// Expected points and winning chance for one game. Teams the model has never seen are average.
function predictGame(model, homeId, awayId, at) {
    const unknown = { attack: 0, defence: 0, weight: 0 }, o = model.options;
    const home = model.teams.get(homeId) || unknown, away = model.teams.get(awayId) || unknown;
    // A team that played the night before scores a little less.
    const tired = id => (at - (model.last.get(id) || 0) < 1.4 * DAY ? o.tired : 0);
    const margin = home.attack - home.defence - away.attack + away.defence + model.homeEdge - tired(homeId) + tired(awayId);
    const total = 2 * model.mean + home.attack + home.defence + away.attack + away.defence;
    return { homePoints: (total + margin) / 2, awayPoints: (total - margin) / 2, margin, total,
        home: normalBelow(margin / o.marginSpread), homeWeight: home.weight, awayWeight: away.weight };
}
const overChance = (total, line, spread) => 1 - normalBelow((line - total) / spread);

// Whether a pick came in for a final score, overtime included; null for an unknown pick.
function pickWon(pick, home, away, line) {
    const total = home + away;
    return { HOME: home > away, AWAY: away > home, OVER: total > line, UNDER: total < line }[pick] ?? null;
}

// The saved-prediction shape used by basketball-service.js, or null when a team is too new.
function estimateGame(game, model) {
    const p = predictGame(model, game.homeId, game.awayId, timeOf(game)), spread = model.options.totalSpread;
    if (Math.min(p.homeWeight, p.awayWeight) < MINIMUM_WEIGHT) return null;
    const round = value => Math.round(value * 1000) / 10;
    const home = round(p.home), pick = home >= 50 ? 'HOME' : 'AWAY';
    const half = value => Math.floor(value) + 0.5; // lines end in .5, so a total never lands on one
    // High-scoring games get an over below our expected total, the others an under above it.
    const side = p.total >= 2 * model.mean ? 'OVER' : 'UNDER', step = SAFER_POINTS[model.league];
    const line = half(p.total + (side === 'OVER' ? -step : step));
    const over = value => round(overChance(p.total, value, spread));
    const chance = side === 'OVER' ? over(line) : Math.round((100 - over(line)) * 10) / 10;
    return {
        winner: { pick, probability: pick === 'HOME' ? home : Math.round((100 - home) * 10) / 10, outcome: 'PENDING' },
        total: { pick: side, line, probability: chance, outcome: 'PENDING' },
        homeWin: home, expected: { home: Math.round(p.homePoints), away: Math.round(p.awayPoints), total: Math.round(p.total) },
        // The chance of over at lines around our expected total, to compare with any line seen elsewhere.
        lines: [-10, -5, 0, 5, 10].map(offset => half(p.total + offset)).map(value => ({ line: value, over: over(value) })),
        model: 'points-strength-v1', basedOn: model.games
    };
}

module.exports = { fitRatings, predictGame, overChance, pickWon, estimateGame, LEAGUE_SETTINGS, SAFER_POINTS, MINIMUM_WEIGHT };

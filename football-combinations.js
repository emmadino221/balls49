'use strict';
const { createHash } = require('crypto');

const SIZES = [3, 5, 10, 20];
const pickLabel = (pick, home, away) => ({ '1X': `${home} or draw`, X2: `${away} or draw`, OVER15: 'Over 1.5 goals', UNDER35: 'Under 3.5 goals' })[pick];

function combinationId(size, selections) {
    return createHash('sha256').update(JSON.stringify([size, selections])).digest('hex');
}

function buildFootballCombinations(picks, leagues, now = Date.now()) {
    const ranked = [], seen = new Set();
    for (const p of picks) {
        const league = leagues.find(l => l.code === (p.league || 'PL'));
        const state = league?.state;
        const fixture = state?.matches?.find(m => m.id === p.id);
        const kickoff = Date.parse(p.kickoff);
        if (!state?.updatedAt || now - state.updatedAt > 3600000 || state.error
            || !fixture || !['SCHEDULED', 'TIMED'].includes(fixture.status)
            || fixture.kickoff !== p.kickoff || p.outcome !== 'PENDING'
            || !Number.isFinite(kickoff) || kickoff <= now + 15 * 60000 || kickoff > now + 7 * 86400000
            || !Number.isFinite(p.generatedAt) || p.generatedAt >= kickoff || seen.has(p.id)) continue;
        // The surer of the two safer picks; equal estimates keep win or draw.
        const options = [['Win or draw', p.safe?.result], ['Goals', p.safe?.goals]]
            .filter(([, pick]) => pick?.outcome === 'PENDING' && Number.isFinite(pick.probability))
            .map(([market, pick]) => ({ market, outcome: pick.pick, label: pickLabel(pick.pick, p.home, p.away), probability: pick.probability }))
            .sort((x, y) => y.probability - x.probability);
        if (!options.length) continue;
        seen.add(p.id);
        ranked.push({ id: p.id, home: p.home, away: p.away, homeId: p.homeId, awayId: p.awayId, kickoff: p.kickoff,
            league: league.name, generatedAt: p.generatedAt, ...options[0] });
    }
    ranked.sort((a, b) => b.probability - a.probability || Date.parse(a.kickoff) - Date.parse(b.kickoff) || a.id - b.id);
    return SIZES.map(size => {
        const selections = ranked.slice(0, size);
        return { size, selections, fingerprint: combinationId(size, selections) };
    });
}
module.exports = { buildFootballCombinations, SIZES };

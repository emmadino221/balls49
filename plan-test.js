'use strict';
// Tests a suggested plan before it is saved. A plan is made from the newest draws, and its step limit from the
// worst run in them, so those same draws always flatter it. This plays it, with its stakes and its step limit,
// on the older draws it never saw.
const Bet49Staking = require('./balls49-extension/bet49-staking');
const MOST_DRAWS = 12096;    // about seven days
const LEAST_DRAWS = 1728;    // one day
const HIGHEST_STAKE = 50000; // the bot never stakes more on one selection

// records: older draws, oldest first. plan: { waitLosses, pauseLosses, steps, base }. prices: [odds, selections].
// Follows automation-strategy.js: wait for a win, count losses, play, pause, and recover until a win clears them.
// When the steps run out the bot stops; here the loss stays and a new sequence starts after the next win.
function replay(records, key, plan, [odds, count], profitMode = 'fixed') {
    const out = { draws: records.length, bets: 0, wins: 0, net: 0, ranOut: 0, biggest: 0, worstDrop: 0, allWins: 0, allBets: 0 };
    let observed = 0, waiting = true, active = false, batch = 0, attempts = 0, deficit = 0, peak = 0, previous = null;
    const giveUp = () => { out.ranOut++; attempts = 0; deficit = 0; active = false; waiting = true; batch = 0; };
    for (const record of records) {
        const id = Number(record.drawId), result = record.result[key];
        if (previous !== null && id !== previous + 1) { observed = 0; waiting = true; active = false; batch = 0; }
        previous = id;
        if (result !== 'WIN' && result !== 'LOSS') continue;
        const won = result === 'WIN';
        out.allBets++; if (won) out.allWins++;
        if (active || (!waiting && observed === plan.waitLosses)) {
            const stake = key === 'bet49' ? Bet49Staking.nextStake(plan.base, deficit, attempts, profitMode)
                : deficit ? Math.ceil((deficit + plan.base * (odds - count)) / (odds - count)) : plan.base;
            if (!stake || stake > HIGHEST_STAKE) giveUp();
            else {
                const profit = (won ? Math.round(stake * odds) : 0) - stake * count;
                out.bets++; if (won) out.wins++;
                out.net += profit; out.biggest = Math.max(out.biggest, stake * count);
                peak = Math.max(peak, out.net); out.worstDrop = Math.max(out.worstDrop, peak - out.net);
                deficit = Math.max(0, deficit - profit); attempts++;
                if (won && deficit === 0) { attempts = 0; batch = 0; active = false; }
                else {
                    batch++; active = true;
                    if (batch >= plan.pauseLosses) { active = false; waiting = true; batch = 0; }
                    if (attempts >= plan.steps) giveUp();
                }
            }
        }
        if (won) { observed = 0; waiting = false; } else observed++;
    }
    const rate = (wins, bets) => bets ? Math.round(wins / bets * 1000) / 10 : null;
    return { ...out, winRate: rate(out.wins, out.bets), everyRate: rate(out.allWins, out.allBets) };
}

// rule: the gameplay review of this game (site-content.js). older: saved draws in any order, or null when they could not be read.
function testPlan({ key, name, rule, plan, prices, profitMode, older, before }) {
    const unseen = (older || []).filter(record => Number(record.drawId) < Number(before)).sort((a, b) => Number(a.drawId) - Number(b.drawId)).slice(-MOST_DRAWS);
    const played = unseen.length >= LEAST_DRAWS ? replay(unseen, key, plan, prices, profitMode) : null;
    return { key, name, status: rule.status, newest: { winRate: rule.validation.winRate, everyRate: rule.baseline.winRate, bets: rule.validation.bets }, older: played,
        good: rule.status === 'candidate' && played !== null && played.bets > 0 && played.net > 0 };
}

module.exports = { replay, testPlan };

(function (root) {
    'use strict';
    const ODDS = 7.8;
    function mode(value) { return value === 'accumulating' ? value : 'fixed'; }
    // numbers: how many single bets a draw places, each at this stake (1, or 4 for the four-number test).
    // The stake is per number, sized so ONE number out recovers every loss plus the profit.
    // With several numbers, 'fixed' recovers the losses plus one base stake: the first win pays its normal
    // profit (190 from 50 on each of 4), and a win after losses leaves 50 up.
    function nextStake(base, losses, bets, profitMode = 'fixed', numbers = 1) {
        if (!Number.isFinite(base) || base <= 0 || !Number.isFinite(losses) || losses < 0
            || !Number.isSafeInteger(bets) || bets < 0 || !Number.isInteger(numbers) || numbers < 1 || numbers > 6) return 0;
        base = Math.ceil(base);
        const net = Math.round((ODDS - numbers) * 10) / 10;
        const target = mode(profitMode) === 'accumulating' ? base * net * (bets + 1) : numbers > 1 ? base : base * net;
        const stake = bets === 0 && losses === 0 ? Math.ceil(base) : Math.ceil((losses + target) / net - 1e-9);
        return Number.isSafeInteger(stake) && stake > 0 ? stake : 0;
    }
    function stakeAtStep(base, step, profitMode = 'fixed') {
        if (!Number.isSafeInteger(step) || step < 1 || step > 1000) return 0;
        let losses = 0, stake = 0;
        for (let bet = 0; bet < step; bet++) {
            stake = nextStake(base, losses, bet, profitMode);
            if (!stake) return 0;
            losses += stake;
        }
        return stake;
    }
    const api = { ODDS, mode, nextStake, stakeAtStep };
    // Website pages import this file for its browser API. Bundlers can supply a
    // CommonJS module too, so exporting must not skip the global registration.
    root.Bet49Staking = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

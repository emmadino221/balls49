(function (root) {
    'use strict';
    // The prediction logics each game can use, with the names on the overlay's rule tag.
    // Kept the same as adaptive-rules.js on the server (test_logic_filter.js checks it).
    const LEARN = ['LEARNED', 'Learning', 'Learned from past draws', 'learn'], HIGHEST = ['LEARNED_HIGHEST', 'Highest', "Last draw's four highest", 'learn'];
    const GAMES = [
        ['betzero', 'BetZero', [['COLDEST', 'Cold', 'Least drawn', 'least'], ['HOTTEST', 'Hot', 'Most drawn', 'most'], ['LAST_DRAW', 'Repeat', "Last draw's numbers", 'last'],
            ['FAST_STAY', 'Fast', 'Shortest stay on 1', 'fast'], ['SLOW_STAY', 'Slow', 'Longest stay on 1', 'slow'], LEARN, HIGHEST]],
        ['bet49', 'Bet49', [['HOTTEST', 'Hot', 'Most drawn', 'most'], ['COLDEST', 'Cold', 'Least drawn', 'least'], ['LAST_DRAW', 'Repeat', "Last draw's numbers", 'last'], LEARN]],
        ['rainbow', 'Rainbow', [['FEWEST_WINS', 'Fewest', 'Fewest wins', 'least'], ['MOST_WINS', 'Most', 'Most wins', 'most'], ['LAST_WINNER', 'Last win', 'Last winning colour', 'last'], LEARN]],
        ['hilo', 'High/Low', [['MAJORITY', 'Majority', 'More frequent side', 'most'], ['MINORITY', 'Minority', 'Less frequent side', 'least'], ['LAST_SIDE', 'Last side', "Last draw's side", 'last'], LEARN]],
        ['totalColor', 'TC (3-Way)', [['FEWEST_PAIR', 'Fewest 2', 'Fewest wins, 2 colours', 'least'], ['MOST_PAIR', 'Most 2', 'Most wins, 2 colours', 'most'], LEARN]],
        ['totalColor1', 'Winning Color', [['FEWEST_WINS', 'Fewest', 'Fewest wins', 'least'], ['MOST_WINS', 'Most', 'Most wins', 'most'], ['LAST_WINNER', 'Last win', 'Last winning colour', 'last'], LEARN]],
    ].map(([market, name, rules]) => ({ market, name, rules: rules.map(([rule, short, long, tone]) => ({ rule, short, long, tone })) }));
    // The BetZero Single rollover plays the live prediction or one of these (4.5).
    const SINGLE = GAMES.find(g => g.market === 'betzero').rules.filter(r => ['COLDEST', 'HOTTEST', 'LAST_DRAW', 'LEARNED'].includes(r.rule));
    // A game with nothing saved plays every logic.
    const ticked = (saved, market, rule) => !Array.isArray(saved?.[market]) || saved[market].includes(rule);
    // Ticks saved before Learning (4.2, version 2), Highest (4.3, version 3) or Learning for Bet49, Winning
    // Color and High / Low (4.4, version 4) was added: a game with all its
    // logics ticked has the new ones ticked too.
    const LATE = ['bet49', 'totalColor1', 'hilo'];
    const addedIn = (market, rule) => rule === 'LEARNED_HIGHEST' ? 3 : rule !== 'LEARNED' ? 1 : LATE.includes(market) ? 4 : 2;
    const upgrade = (saved, version) => Number(version) >= 4 || !saved ? saved : Object.fromEntries(Object.entries(saved).filter(([market, list]) => {
        const game = GAMES.find(g => g.market === market);
        return !game || !Array.isArray(list) || !game.rules.every(r => addedIn(market, r.rule) > (Number(version) || 1) || list.includes(r.rule));
    }));
    const limits = filter => GAMES.some(g => Array.isArray(filter?.[g.market]) && g.rules.some(r => !filter[g.market].includes(r.rule)));
    // Playing one chosen logic every draw instead of the live prediction. Bet49 can also play
    // Fast's 4 numbers as 4 single bets. Kept the same as logic-tracker.js on the server.
    const FOUR = { rule: 'FAST_FOUR', short: '4 numbers', long: "Fast's 4 numbers, 4 single bets", tone: 'fast' };
    const playable = market => { const game = GAMES.find(g => g.market === market); return game ? [...game.rules, ...(market === 'bet49' ? [FOUR] : [])] : []; };
    // The saved choices, or the two tests of extensions 2.9 to 3.1 until settings are saved again.
    function plays(data) {
        const saved = data?.logicPlay && typeof data.logicPlay === 'object' ? data.logicPlay
            : { ...(data?.logicTest ? { betzero: data.logicTest } : {}), ...(data?.bet49Test === true ? { bet49: FOUR.rule } : {}) };
        return Object.fromEntries(GAMES.map(g => [g.market, saved[g.market]]).filter(([market, rule]) => playable(market).some(r => r.rule === rule)));
    }
    const samePlays = (a, b) => GAMES.every(g => (a?.[g.market] || '') === (b?.[g.market] || ''));
    const api = { GAMES, SINGLE, ticked, upgrade, limits, playable, plays, samePlays };
    root.Balls49Logics = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

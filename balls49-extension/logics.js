(function (root) {
    'use strict';
    // The prediction logics each game can use, with the names on the overlay's rule tag.
    // Kept the same as adaptive-rules.js on the server (test_logic_filter.js checks it).
    const GAMES = [
        ['betzero', 'BetZero', [['COLDEST', 'Cold', 'Least drawn', 'least'], ['HOTTEST', 'Hot', 'Most drawn', 'most'], ['LAST_DRAW', 'Repeat', "Last draw's numbers", 'last'],
            ['FAST_STAY', 'Fast', 'Shortest stay on 1', 'fast'], ['SLOW_STAY', 'Slow', 'Longest stay on 1', 'slow']]],
        ['bet49', 'Bet49', [['HOTTEST', 'Hot', 'Most drawn', 'most'], ['COLDEST', 'Cold', 'Least drawn', 'least'], ['LAST_DRAW', 'Repeat', "Last draw's numbers", 'last']]],
        ['rainbow', 'Rainbow', [['FEWEST_WINS', 'Fewest', 'Fewest wins', 'least'], ['MOST_WINS', 'Most', 'Most wins', 'most'], ['LAST_WINNER', 'Last win', 'Last winning colour', 'last']]],
        ['hilo', 'High/Low', [['MAJORITY', 'Majority', 'More frequent side', 'most'], ['MINORITY', 'Minority', 'Less frequent side', 'least'], ['LAST_SIDE', 'Last side', "Last draw's side", 'last']]],
        ['totalColor', 'TC (3-Way)', [['FEWEST_PAIR', 'Fewest 2', 'Fewest wins, 2 colours', 'least'], ['MOST_PAIR', 'Most 2', 'Most wins, 2 colours', 'most']]],
        ['totalColor1', 'Winning Color', [['FEWEST_WINS', 'Fewest', 'Fewest wins', 'least'], ['MOST_WINS', 'Most', 'Most wins', 'most'], ['LAST_WINNER', 'Last win', 'Last winning colour', 'last']]],
    ].map(([market, name, rules]) => ({ market, name, rules: rules.map(([rule, short, long, tone]) => ({ rule, short, long, tone })) }));
    // A game with nothing saved plays every logic.
    const ticked = (saved, market, rule) => !Array.isArray(saved?.[market]) || saved[market].includes(rule);
    const limits = filter => GAMES.some(g => Array.isArray(filter?.[g.market]) && g.rules.some(r => !filter[g.market].includes(r.rule)));
    const api = { GAMES, ticked, limits };
    root.Balls49Logics = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);

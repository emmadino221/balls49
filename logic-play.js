'use strict';
// Play any logic (extension 3.2): for each game a member plays the live prediction, or one logic of
// their choice on every draw (logic-tracker.js makes every logic's pick). Saved as
// config.logicPlay = { market: rule }; a market left out plays the live prediction.
// Only that session's bets change: the predictions everyone else sees stay as they are.
const { judge, skips49 } = require('./adaptive-rules');
const { KEY_MARKET } = require('./logic-filter');
const { FOUR, rulesOf, tagOf, pickOf, picksOf } = require('./logic-tracker');
const { outcome } = require('./betzero-single');
const { totalColor3WayPrediction, getTotalColorOutcome } = require('./total-color');

function normalize(value) {
    const out = {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
    for (const market of Object.values(KEY_MARKET)) if (rulesOf(market).includes(value[market])) out[market] = value[market];
    return out;
}
// Extensions 2.9 to 3.1 saved two separate tests: logicTest (Fast or Slow) and bet49Test.
const oldTests = c => ({ ...(['FAST_STAY', 'SLOW_STAY'].includes(c?.logicTest) ? { betzero: c.logicTest } : {}), ...(c?.bet49Test === true ? { bet49: FOUR } : {}) });
const of = config => config?.logicPlay && typeof config.logicPlay === 'object' ? normalize(config.logicPlay) : oldTests(config);
// The logics after a settings save; an older extension changes only the game its test covers.
function saved(config, cfg) {
    if (cfg.logicPlay !== undefined) return normalize(cfg.logicPlay);
    const next = { ...of(config) }, old = oldTests(cfg);
    if (cfg.logicTest !== undefined) { delete next.betzero; if (old.betzero) next.betzero = old.betzero; }
    if (cfg.bet49Test !== undefined) { if (old.bet49) next.bet49 = FOUR; else if (next.bet49 === FOUR) delete next.bet49; }
    return next;
}
const ruleFor = (config, key) => of(config)[KEY_MARKET[key]] || null;

// The prediction as this session bets it. pickOf(market, rule) gives a logic's pick or null.
function apply(pred, config, pickOf) {
    const play = of(config);
    if (!pred || !Object.keys(play).length) return pred;
    const out = { ...pred };
    for (const [market, rule] of Object.entries(play)) {
        // A suggested plan sizes Bet49 for one number, so four numbers do not play under one.
        const planned = rule === FOUR && !!config.suggestionStrategy;
        const pick = planned ? null : pickOf(market, rule), status = pick ? 'ACTIVE' : 'SKIP';
        const skip49 = !pick && skips49(market, rule, pred.after49);
        const reason = pick ? null : skip49 ? '49 came out in the last draw' : planned ? 'four numbers cannot run with a suggested plan.'
            : `playing ${tagOf(rule).short}: it has no pick for this draw (a tie, or its statistics are not ready yet).`;
        if (market === 'betzero') Object.assign(out, { betzeroStatus: status, unlikely4: (pick || []).map(number => ({ number })), bzSkipReason: reason });
        if (market === 'bet49') Object.assign(out, { bet49Pick: pick || [], bet49SkipReason: reason });
        if (market === 'rainbow') Object.assign(out, { rainbowStatus: status, topColor: { ...pred.topColor, name: pick }, rbSkipReason: reason, rainbowSkip49: skip49 });
        if (market === 'hilo') Object.assign(out, { hiloStatus: status, sumRange: pick, hlSkipReason: reason });
        if (market === 'totalColor1') out.totalColor1Pred = { status, top1: pick ? [pick] : [], rule };
        if (market === 'totalColor') out.totalColorPred = { ...totalColor3WayPrediction(pick ? { status, top2: pick } : null), rule, ...(reason ? { skipReason: reason } : {}) };
    }
    return out;
}

// Whether a placed pick won on the drawn balls. pick: as in the bet payload (numbers, a colour, a
// side, or the list of colours placed); null when there is nothing to judge.
function won(key, pick, balls) {
    const drawn = (balls || []).map(Number), market = KEY_MARKET[key];
    if (drawn.length !== 6 || !market || !pick || !pick.length) return null;
    if (key === 'totalColor') return pick.includes(getTotalColorOutcome(drawn));
    const chosen = ['betzero', 'bet49'].includes(market) ? pick.map(Number) : Array.isArray(pick) ? pick[0] : pick;
    return judge(market, chosen, drawn) === 'W';
}

// The overlay's tags for the games playing a chosen logic. worst(market, rule): its longest losing run.
function tags(config, worst = () => null) {
    return Object.fromEntries(Object.entries(of(config)).map(([market, rule]) => {
        const t = tagOf(rule), w = worst(market, rule);
        return [market, { short: `Your logic: ${t.short}`, long: `${t.long}, every draw`, tone: t.tone, ...(Number.isInteger(w) ? { worst: w } : {}) }];
    }));
}

// The BetZero Single rollover on one logic (its own setting, betzero-rollover.js `logic`; '' is the live prediction).
// state: the logic tracker's. The records say how that logic did, so automatic runs are sized from its own wins.
const single = { pred: (pred, logic, state, drawId) => logic && pred ? { ...pred, betzeroSinglePick: pickOf(state, drawId, 'betzeroSingle', logic)?.[0] ?? 'SKIP' } : pred,
    records(records, logic, state) {
        if (!logic) return records;
        const picks = picksOf(state, 'betzeroSingle', logic);
        return records.map(r => r?.result ? { ...r, result: { ...r.result, betzeroSingle: outcome(picks.get(Number(r.drawId))?.[0], r.result) } } : r);
    } };

module.exports = { single, FOUR, normalize, of, saved, ruleFor, apply, won, tags };

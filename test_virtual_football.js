'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createVirtualFootball } = require('./virtual-football');

test('virtual feed authenticates snapshots and keeps published picks immutable', t => {
    const previousSecret = process.env.VIRTUAL_FEED_SECRET;
    const secret = 'test-secret-with-more-than-thirty-two-characters';
    process.env.VIRTUAL_FEED_SECRET = secret;
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'balls49-virtual-'));
    const db = new DatabaseSync(path.join(directory, 'site.sqlite'));
    const virtualFootball = createVirtualFootball(db);
    t.after(() => {
        db.close();
        fs.rmSync(directory, { recursive: true, force: true });
        if (previousSecret === undefined) delete process.env.VIRTUAL_FEED_SECRET;
        else process.env.VIRTUAL_FEED_SECRET = previousSecret;
    });

    const createdAt = Date.now();
    const firstTimestamp = String(Date.now());
    const firstSnapshot = {
        version: 1,
        sourceId: 'virtual-tests',
        sourceAt: createdAt,
        matches: [{
            id: 1, home: 'Home', away: 'Away', week: 'Week 1', createdAt,
            pick: 'HOME', goals15: 'OVER', btts: 'GG', confidence: 70, status: 'UPCOMING', score: null
        }]
    };
    const sign = (timestamp, body) => crypto.createHmac('sha256', secret)
        .update(`${timestamp}.${body}`).digest('hex');
    const firstBody = JSON.stringify(firstSnapshot);

    assert.throws(() => virtualFootball.ingest(firstBody, {
        'x-virtual-timestamp': firstTimestamp,
        'x-virtual-signature': '0'.repeat(64)
    }), { status: 401 });
    assert.deepEqual(virtualFootball.ingest(firstBody, {
        'x-virtual-timestamp': firstTimestamp,
        'x-virtual-signature': sign(firstTimestamp, firstBody)
    }), { ok: true, received: 1 });

    const nextTimestamp = String(Number(firstTimestamp) + 1);
    const invalidSnapshot = {
        ...firstSnapshot,
        sourceAt: createdAt + 1,
        matches: [{ ...firstSnapshot.matches[0], goals15: 'OVER_2_5' }]
    };
    const invalidBody = JSON.stringify(invalidSnapshot);
    assert.throws(() => virtualFootball.ingest(invalidBody, {
        'x-virtual-timestamp': nextTimestamp,
        'x-virtual-signature': sign(nextTimestamp, invalidBody)
    }), { status: 400 });

    const updatedSnapshot = {
        ...firstSnapshot,
        sourceAt: createdAt + 1,
        matches: [{
            ...firstSnapshot.matches[0], pick: 'AWAY', goals15: 'UNDER', btts: 'NG',
            status: 'REPORTED', score: '1 - 0'
        }]
    };
    const updatedBody = JSON.stringify(updatedSnapshot);
    virtualFootball.ingest(updatedBody, {
        'x-virtual-timestamp': nextTimestamp,
        'x-virtual-signature': sign(nextTimestamp, updatedBody)
    });

    const view = virtualFootball.view();
    assert.equal(view.stale, false);
    assert.equal(view.matches[0].status, 'REPORTED');
    assert.equal(view.matches[0].score, '1-0');
    assert.equal(view.matches[0].pick, 'HOME');
    assert.equal(view.matches[0].goals15, 'OVER');
    assert.equal(view.matches[0].btts, 'GG');
});

test('results archive keeps published picks beyond the live feed window', t => {
    const previousSecret = process.env.VIRTUAL_FEED_SECRET;
    const secret = 'test-secret-with-more-than-thirty-two-characters';
    process.env.VIRTUAL_FEED_SECRET = secret;
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'balls49-virtual-'));
    const db = new DatabaseSync(path.join(directory, 'site.sqlite'));
    const virtualFootball = createVirtualFootball(db);
    t.after(() => {
        db.close();
        fs.rmSync(directory, { recursive: true, force: true });
        if (previousSecret === undefined) delete process.env.VIRTUAL_FEED_SECRET;
        else process.env.VIRTUAL_FEED_SECRET = previousSecret;
    });

    // 30 rounds of 10 matches, two minutes apart, oldest first. Each round publishes two
    // Over 1.5 picks and one winner; the winner loses in rounds 10, 11 and 12 and in round 29.
    const now = Date.now();
    const lostRounds = new Set([10, 11, 12, 29]);
    const matches = [];
    for (let round = 0; round < 30; round++) {
        const createdAt = now - (30 - round) * 120000;
        const roundId = round.toString(16).padStart(32, '0');
        for (let slot = 0; slot < 10; slot++) {
            const match = {
                id: round * 10 + slot + 1, home: `H${slot}`, away: `A${slot}`, week: `Wk ${round % 3 + 1}`, createdAt,
                pick: 'HOME', goals15: 'OVER', btts: 'GG', confidence: 70, bttsConfidence: 65, over15Confidence: 75,
                winOdds: 2, selectedMarkets: [], roundId, status: 'REPORTED', score: '2-1'
            };
            if (slot < 2) match.selectedMarkets = ['over'];
            if (slot === 2) { match.selectedMarkets = ['win']; if (lostRounds.has(round)) match.score = '0-2'; }
            // One Under 1.5 pick per round; it wins only in rounds 0 and 1.
            if (slot === 3) { Object.assign(match, { selectedMarkets: ['under'], goals15: 'UNDER', over15Confidence: 55 }); if (round < 2) match.score = '1-0'; }
            // One Over 2.5 pick per round; 2-1 is three goals (a win), rounds 0-4 finish 1-1 (a loss).
            if (slot === 4) { Object.assign(match, { selectedMarkets: ['over25'], over25Confidence: 62 }); if (round < 5) match.score = '1-1'; }
            matches.push(match);
        }
    }
    const body = JSON.stringify({ version: 1, sourceId: 'virtual-tests', sourceAt: now, matches });
    const timestamp = String(Date.now());
    const signature = crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
    virtualFootball.ingest(body, { 'x-virtual-timestamp': timestamp, 'x-virtual-signature': signature });

    assert.equal(virtualFootball.view().matches.length, 200);
    const history = virtualFootball.history();
    assert.deepEqual(history.weeks, ['Wk 1', 'Wk 2', 'Wk 3']);
    assert.equal(history.markets.over.picks, 60);
    assert.equal(history.markets.over.wins, 30);
    assert.equal(history.markets.win.wins, 26);
    assert.equal(history.markets.win.losses, 4);
    assert.equal(history.markets.win.worst, 3);
    assert.equal(history.markets.win.current, 1);
    assert.equal(history.markets.gg.picks, 0);
    assert.equal(history.markets.under.wins, 2);
    assert.equal(history.markets.under.losses, 28);
    assert.equal(history.markets.under.groups[0].rows[0].prediction, 'Under 1.5 goals');

    // An Under pick needs an explicit UNDER call and a model confidence; any confidence is accepted.
    const reject = (id, change) => {
        const bad = JSON.stringify({ version: 1, sourceId: 'virtual-tests', sourceAt: Date.now(), matches: [{ ...matches[3], id, roundId: 'f'.repeat(32), status: 'UPCOMING', score: null, ...change }] });
        const at = String(Date.now() + id);
        assert.throws(() => virtualFootball.ingest(bad, { 'x-virtual-timestamp': at, 'x-virtual-signature': crypto.createHmac('sha256', secret).update(`${at}.${bad}`).digest('hex') }), { status: 400 });
    };
    reject(9002, { goals15: 'OVER' });
    reject(9003, { over15Confidence: null });

    assert.equal(history.markets.over25.wins, 25);
    assert.equal(history.markets.over25.losses, 5);
    assert.equal(history.markets.over25.worst, 5);
    assert.equal(history.markets.over25.current, 0);
    assert.equal(history.markets.over25.groups[0].rows[0].prediction, 'Over 2.5 goals');
    assert.equal(virtualFootball.view().matches.find(m => m.selectedMarkets?.includes('over25')).over25Confidence, 62);
    // An Over 2.5 pick needs a model confidence of at least 50%.
    reject(9004, { selectedMarkets: ['over25'], goals15: 'OVER', over25Confidence: 49.9 });
    reject(9005, { selectedMarkets: ['over25'], goals15: 'OVER', over25Confidence: null });
    assert.equal(history.markets.win.groups[0].rows[0].result, 'LOSS');
    assert.equal(history.markets.win.groups[0].rows[0].prediction, 'Home · H2');

    const lostOnly = virtualFootball.history({ outcome: 'LOSS' });
    assert.equal(lostOnly.markets.win.rounds, 4);
    assert.equal(lostOnly.markets.win.wins, 26);
    const recent = virtualFootball.history({ from: String(now - 5 * 120000 - 1000) });
    assert.equal(recent.markets.win.rounds, 5);
    assert.equal(recent.markets.win.worst, 1);
    assert.equal(virtualFootball.history({ week: 'Wk 1' }).markets.win.rounds, 10);
});

test('assistant facts give the open round picks and each market record', t => {
    const previousSecret = process.env.VIRTUAL_FEED_SECRET;
    const secret = 'test-secret-with-more-than-thirty-two-characters';
    process.env.VIRTUAL_FEED_SECRET = secret;
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'balls49-virtual-'));
    const db = new DatabaseSync(path.join(directory, 'site.sqlite'));
    const virtualFootball = createVirtualFootball(db);
    t.after(() => {
        db.close();
        fs.rmSync(directory, { recursive: true, force: true });
        if (previousSecret === undefined) delete process.env.VIRTUAL_FEED_SECRET;
        else process.env.VIRTUAL_FEED_SECRET = previousSecret;
    });
    const sendFeed = matches => {
        const body = JSON.stringify({ version: 1, sourceId: 'virtual-tests', sourceAt: Date.now(), matches });
        const timestamp = String(Date.now());
        return virtualFootball.ingest(body, { 'x-virtual-timestamp': timestamp, 'x-virtual-signature': crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex') });
    };
    const now = Date.now();
    const base = { pick: 'HOME', goals15: 'OVER', btts: 'GG', confidence: 70, bttsConfidence: 65, over15Confidence: 75, winOdds: 2.1 };
    const matches = [];
    // Five settled rounds: the winner loses in the last two.
    for (let round = 0; round < 5; round++) {
        const roundId = round.toString(16).padStart(32, '0'), createdAt = now - (6 - round) * 120000;
        matches.push({ ...base, id: round * 10 + 1, home: 'H', away: 'A', week: 'Wk 1', createdAt, roundId, selectedMarkets: ['win'], status: 'REPORTED', score: round >= 3 ? '0-1' : '2-0' });
    }
    // No open round yet.
    sendFeed(matches);
    let facts = virtualFootball.assistantFacts();
    assert.equal(facts.round, null);
    assert.deepEqual(facts.picks, []);
    assert.deepEqual(facts.record.Win, { rounds: 5, wins: 3, losses: 2, winRate: 0.6, currentLosingRun: 2, worstLosingRun: 2, last10NewestFirst: 'LLWWW' });
    assert.equal(facts.record['Over 1.5'].rounds, 0);
    assert.equal(facts.feed, 'live');

    // The open round: two Over 1.5, one winner, one Under 1.5.
    const roundId = 'a'.repeat(32), createdAt = now - 30000;
    sendFeed([...matches,
        { ...base, id: 101, home: 'Arsenal', away: 'Chelsea', week: 'Wk 2', createdAt, roundId, selectedMarkets: ['over', 'win'], status: 'UPCOMING', score: null },
        { ...base, id: 102, home: 'Leeds', away: 'Fulham', week: 'Wk 2', createdAt, roundId, selectedMarkets: ['over'], over15Confidence: 68, status: 'UPCOMING', score: null },
        { ...base, id: 103, home: 'Spurs', away: 'Wolves', week: 'Wk 2', createdAt, roundId, selectedMarkets: ['under'], goals15: 'UNDER', over15Confidence: 58, status: 'UPCOMING', score: null },
        { ...base, id: 104, home: 'Everton', away: 'Brighton', week: 'Wk 2', createdAt, roundId, selectedMarkets: [], status: 'UPCOMING', score: null }]);
    facts = virtualFootball.assistantFacts(now);
    assert.equal(facts.round.week, 'Wk 2');
    assert.equal(facts.round.publishedSecondsAgo, 30);
    const order = list => [...list].sort((a, b) => `${a.match}${a.market}`.localeCompare(`${b.match}${b.market}`));
    assert.deepEqual(order(facts.picks), order([
        { market: 'Over 1.5', match: 'Arsenal v Chelsea', pick: 'Over 1.5 goals', confidence: 75, call: null, why: 'not enough settled results yet for PLAY / WAIT' },
        { market: 'Win', match: 'Arsenal v Chelsea', pick: 'Home · Arsenal', confidence: 70, odds: 2.1, call: null, why: 'not enough settled results yet for PLAY / WAIT' },
        { market: 'Over 1.5', match: 'Leeds v Fulham', pick: 'Over 1.5 goals', confidence: 68, call: null, why: 'not enough settled results yet for PLAY / WAIT' },
        { market: 'Under 1.5', match: 'Spurs v Wolves', pick: 'Under 1.5 goals', confidence: 42, call: null, why: 'not enough settled results yet for PLAY / WAIT' }
    ]));
    assert.equal(facts.picks.length, 4);
    assert.equal(facts.record.Win.rounds, 5, 'open picks are not counted in the record');
    assert.match(facts.round.id, /^virtual-tests:a{32}$/);
    // Only the markets the member picked.
    const onlyOver = virtualFootball.assistantFacts(now, ['over', 'under']);
    assert.deepEqual(onlyOver.picks.map(p => p.market).sort(), ['Over 1.5', 'Over 1.5', 'Under 1.5']);
    assert.deepEqual(Object.keys(onlyOver.record), ['Over 1.5', 'Under 1.5']);
    const onlyGG = virtualFootball.assistantFacts(now, ['gg']);
    assert.deepEqual(onlyGG.picks, []);
    assert.equal(onlyGG.round.week, 'Wk 2', 'the round is still named when no pick matches');
});

test('football PLAY / WAIT follows the confidence rules and reports their live record', t => {
    const previousSecret = process.env.VIRTUAL_FEED_SECRET;
    const secret = 'test-secret-with-more-than-thirty-two-characters';
    process.env.VIRTUAL_FEED_SECRET = secret;
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'balls49-virtual-'));
    const db = new DatabaseSync(path.join(directory, 'site.sqlite'));
    const virtualFootball = createVirtualFootball(db);
    t.after(() => {
        db.close();
        fs.rmSync(directory, { recursive: true, force: true });
        if (previousSecret === undefined) delete process.env.VIRTUAL_FEED_SECRET;
        else process.env.VIRTUAL_FEED_SECRET = previousSecret;
    });
    const now = Date.now(), matches = [];
    // 120 settled rounds. Win: at 60% confidence it wins 2 in 3 at odds 2.0; at 50% it wins 1 in 3.
    // GG at 62% wins every other round; at 55% never.
    for (let r = 0; r < 120; r++) {
        const roundId = r.toString(16).padStart(32, '0'), createdAt = now - (130 - r) * 60000, high = r % 2 === 0;
        const winWon = high ? r % 3 !== 0 : r % 3 === 0;
        matches.push({ id: r * 2 + 1, home: 'H', away: 'A', week: 'W', createdAt, roundId, pick: 'HOME', goals15: null, btts: 'GG', confidence: high ? 60 : 50, winOdds: 2,
            selectedMarkets: ['win'], status: 'REPORTED', score: winWon ? '2-0' : '0-1' });
        matches.push({ id: r * 2 + 2, home: 'H', away: 'A', week: 'W', createdAt, roundId, pick: null, goals15: null, btts: 'GG', bttsConfidence: high ? 62 : 55,
            selectedMarkets: ['gg'], status: 'REPORTED', score: high && r % 4 === 0 ? '1-1' : '1-0' });
    }
    const roundId = 'b'.repeat(32), createdAt = now - 20000;
    matches.push({ id: 501, home: 'Arsenal', away: 'Chelsea', week: 'W2', createdAt, roundId, pick: 'AWAY', goals15: null, btts: 'GG', confidence: 56, winOdds: 2.3, bttsConfidence: 57, selectedMarkets: ['win', 'gg'], status: 'UPCOMING', score: null });
    matches.push({ id: 502, home: 'Leeds', away: 'Fulham', week: 'W2', createdAt, roundId, pick: null, goals15: null, btts: 'NG', bttsConfidence: 60, selectedMarkets: ['ng'], status: 'UPCOMING', score: null });
    const body = JSON.stringify({ version: 1, sourceId: 'virtual-tests', sourceAt: now, matches });
    const timestamp = String(Date.now());
    virtualFootball.ingest(body, { 'x-virtual-timestamp': timestamp, 'x-virtual-signature': crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex') });

    const facts = virtualFootball.assistantFacts(now);
    const pick = market => facts.picks.find(p => p.market === market);
    // Win: 60 PLAY rounds won 40 (66.7%), 60 WAIT rounds won 20 (33.3%); ₦100 each PLAY pick returns 40 * 2 / 60 = ₦133.
    assert.deepEqual(facts.playWaitRules.Win, { playFrom: 54, play: { rounds: 60, winRate: 0.667, returnPer100: 133 }, wait: { rounds: 60, winRate: 0.333, returnPer100: 67 } });
    assert.equal(pick('Win').call, 'PLAY');
    assert.equal(pick('Win').why, '56% confidence; picks at 54%+ won 66.7% vs 33.3% below; ₦100 on each PLAY pick returned ₦133');
    assert.equal(pick('GG').call, 'WAIT', '57% is under the 58% GG cut-off');
    assert.match(pick('GG').why, /^57% confidence; picks at 58%\+ won 50\.0% vs 0\.0% below$/);
    assert.equal(pick('NG').call, null);
    assert.deepEqual(Object.keys(facts.playWaitRules), ['Win', 'Over 1.5', 'Over 2.5', 'Under 1.5', 'GG']);
    assert.equal(facts.playWaitRules['Over 2.5'].play.rounds, 0);
    // Picking one market keeps its call.
    assert.equal(virtualFootball.assistantFacts(now, ['win']).picks[0].call, 'PLAY');
});

test('public record counts football PLAY / WAIT only from rounds after the rules were chosen', t => {
    const previousSecret = process.env.VIRTUAL_FEED_SECRET;
    const secret = 'test-secret-with-more-than-thirty-two-characters';
    process.env.VIRTUAL_FEED_SECRET = secret;
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'balls49-virtual-'));
    const db = new DatabaseSync(path.join(directory, 'site.sqlite'));
    const virtualFootball = createVirtualFootball(db);
    t.after(() => {
        db.close();
        fs.rmSync(directory, { recursive: true, force: true });
        if (previousSecret === undefined) delete process.env.VIRTUAL_FEED_SECRET;
        else process.env.VIRTUAL_FEED_SECRET = previousSecret;
    });
    const now = Date.now(), matches = [];
    // 40 Win rounds after the rules: 20 PLAY (60%) won 15, 20 WAIT (50%) won 5, all at odds 2.0.
    for (let r = 0; r < 40; r++) {
        const high = r < 20, won = high ? r < 15 : r < 25;
        matches.push({ id: r + 1, home: 'H', away: 'A', week: 'W', createdAt: now - (60 - r) * 60000, roundId: r.toString(16).padStart(32, '0'),
            pick: 'HOME', goals15: null, btts: 'GG', confidence: high ? 60 : 50, winOdds: 2, selectedMarkets: ['win'], status: 'REPORTED', score: won ? '2-0' : '0-1' });
    }
    // A winning PLAY round from before the rules were chosen is left out.
    matches.push({ id: 99, home: 'H', away: 'A', week: 'W', createdAt: Date.UTC(2026, 11, 11, 22, 0), roundId: 'c'.repeat(32),
        pick: 'HOME', goals15: null, btts: 'GG', confidence: 70, winOdds: 2, selectedMarkets: ['win'], status: 'REPORTED', score: '3-0' });
    const body = JSON.stringify({ version: 1, sourceId: 'virtual-tests', sourceAt: now, matches });
    const timestamp = String(Date.now());
    virtualFootball.ingest(body, { 'x-virtual-timestamp': timestamp, 'x-virtual-signature': crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex') });

    const record = virtualFootball.callRecord();
    assert.equal(record.rulesFrom, '2026-12-11T23:00:00.000Z');
    assert.deepEqual(record.markets.map(m => m.market), ['win', 'over', 'over25', 'under', 'gg']);
    const win = record.markets[0];
    assert.deepEqual(win.play, { rounds: 20, wins: 15, worstLosingRun: 5, losingRunNow: 5, winRate: 0.75, returnPer100: 150 });
    assert.deepEqual(win.wait, { rounds: 20, wins: 5, worstLosingRun: 15, losingRunNow: 15, winRate: 0.25, returnPer100: 50 });
    assert.equal(win.verdict.key, 'few', '20 rounds a side is too few to judge');
    assert.deepEqual(win.backtest, { date: '2026-12-11', play: 0.527, wait: 0.446 });
    assert.equal(record.markets[4].play.rounds, 0, 'no GG rounds');
    assert.equal(record.markets[1].rulesFrom, '2026-12-13T23:00:00.000Z', 'Over 1.5 counts from 14 December');
    assert.equal(record.markets[1].backtest.couldBeChance, true);
});

test('Win picks chosen from the match odds use their own cut-off and never mix with older picks', t => {
    const previousSecret = process.env.VIRTUAL_FEED_SECRET;
    const secret = 'test-secret-with-more-than-thirty-two-characters';
    process.env.VIRTUAL_FEED_SECRET = secret;
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'balls49-virtual-'));
    const db = new DatabaseSync(path.join(directory, 'site.sqlite'));
    t.after(() => {
        db.close();
        fs.rmSync(directory, { recursive: true, force: true });
        if (previousSecret === undefined) delete process.env.VIRTUAL_FEED_SECRET;
        else process.env.VIRTUAL_FEED_SECRET = previousSecret;
    });
    const now = Date.now();
    const pick = (id, minutes, confidence, won, winRule) => ({ id, home: 'H', away: 'A', week: 'W', createdAt: now - minutes * 60000, roundId: id.toString(16).padStart(32, '0'),
        pick: 'HOME', goals15: null, btts: 'GG', confidence, winOdds: 1.8, winRule, selectedMarkets: ['win'], status: won === null ? 'UPCOMING' : 'REPORTED', score: won === null ? null : won ? '2-0' : '0-1' });
    let sent = Date.now() - 1000;
    const send = (site, matches) => {
        const body = JSON.stringify({ version: 1, sourceId: 'virtual-tests', sourceAt: now, matches });
        const timestamp = String(++sent);
        site.ingest(body, { 'x-virtual-timestamp': timestamp, 'x-virtual-signature': crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex') });
    };
    const older = Array.from({ length: 120 }, (_, i) => pick(i + 1, 400 - i, i % 2 ? 60 : 50, i % 2 === 1));
    const open = pick(900, 0, 53, null, 'odds');
    const site = createVirtualFootball(db);
    send(site, [...older, open]);
    const before = site.assistantFacts(now, ['win']);
    assert.equal(before.playWaitRules.Win.playFrom, 54);
    assert.equal(before.picks[0].call, null, 'older results say nothing about a pick chosen the new way');
    // 60 PLAY rounds (53%) won 45, 60 WAIT rounds (51%) won 15.
    const newer = Array.from({ length: 120 }, (_, i) => pick(i + 200, 200 - i, i % 2 ? 53 : 51, i % 8 < 2 ? i % 2 === 1 || i % 8 === 0 : i % 2 === 1 && i % 8 !== 7, 'odds'));
    send(site, newer);
    const fresh = createVirtualFootball(db);
    const facts = fresh.assistantFacts(now, ['win']);
    assert.deepEqual([facts.playWaitRules.Win.playFrom, facts.playWaitRules.Win.play.rounds, facts.playWaitRules.Win.wait.rounds], [52, 60, 60]);
    assert.equal(facts.picks[0].call, 'PLAY');
    assert.match(facts.picks[0].why, /^53% confidence; picks at 52%\+ won 75\.0% vs 25\.0% below/);
    const win = fresh.callRecord().markets[0];
    assert.equal(win.playFrom, 52);
    assert.equal(win.rulesFrom, new Date(newer[0].createdAt).toISOString());
    assert.equal(win.play.rounds + win.wait.rounds, 120);
    assert.equal(win.backtest.date, '2026-12-25');
    assert.throws(() => send(fresh, [pick(999, 0, 53, null, 'other')]), /winner rule/);
});

test('Over 1.5 PLAY needs both picks at 79%+ and Under 1.5 PLAY follows a winning Under round', t => {
    const previousSecret = process.env.VIRTUAL_FEED_SECRET;
    const secret = 'test-secret-with-more-than-thirty-two-characters';
    process.env.VIRTUAL_FEED_SECRET = secret;
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'balls49-virtual-'));
    const db = new DatabaseSync(path.join(directory, 'site.sqlite'));
    const virtualFootball = createVirtualFootball(db);
    t.after(() => {
        db.close();
        fs.rmSync(directory, { recursive: true, force: true });
        if (previousSecret === undefined) delete process.env.VIRTUAL_FEED_SECRET;
        else process.env.VIRTUAL_FEED_SECRET = previousSecret;
    });
    const now = Date.now(), matches = [];
    let id = 1;
    // 200 settled rounds. Over 1.5: two picks; on even rounds both are 80%+, on odd rounds one is 70%.
    // Even rounds win when both games have 2+ goals (always); odd rounds lose (the 70% game ends 1-0).
    // Under 1.5: wins every third round (r % 3 === 0).
    for (let r = 0; r < 200; r++) {
        const roundId = r.toString(16).padStart(32, '0'), createdAt = now - (210 - r) * 60000, even = r % 2 === 0;
        matches.push({ id: id++, home: 'H', away: 'A', week: 'W', createdAt, roundId, pick: null, goals15: 'OVER', btts: 'GG', over15Confidence: 85, selectedMarkets: ['over'], status: 'REPORTED', score: '2-1' });
        matches.push({ id: id++, home: 'H', away: 'A', week: 'W', createdAt, roundId, pick: null, goals15: 'OVER', btts: 'GG', over15Confidence: even ? 80 : 70, selectedMarkets: ['over'], status: 'REPORTED', score: even ? '1-1' : '1-0' });
        matches.push({ id: id++, home: 'H', away: 'A', week: 'W', createdAt, roundId, pick: null, goals15: 'UNDER', btts: 'NG', over15Confidence: 40, selectedMarkets: ['under'], status: 'REPORTED', score: r % 3 === 0 ? '0-0' : '2-0' });
    }
    // The open round: Over 1.5 picks at 90% and 78% (WAIT: the lower one is under 79%). The last
    // settled Under round (r = 199) lost, so Under is WAIT.
    const roundId = 'b'.repeat(32), createdAt = now - 20000;
    matches.push({ id: 900, home: 'Arsenal', away: 'Chelsea', week: 'W2', createdAt, roundId, pick: null, goals15: 'OVER', btts: 'GG', over15Confidence: 90, selectedMarkets: ['over'], status: 'UPCOMING', score: null });
    matches.push({ id: 901, home: 'Leeds', away: 'Fulham', week: 'W2', createdAt, roundId, pick: null, goals15: 'OVER', btts: 'GG', over15Confidence: 78, selectedMarkets: ['over'], status: 'UPCOMING', score: null });
    matches.push({ id: 902, home: 'Spurs', away: 'Wolves', week: 'W2', createdAt, roundId, pick: null, goals15: 'UNDER', btts: 'NG', over15Confidence: 40, selectedMarkets: ['under'], status: 'UPCOMING', score: null });
    // A snapshot carries at most 400 matches: send the rounds in two parts.
    const start = Date.now();
    [matches.slice(0, 300), matches.slice(300)].forEach((part, index) => {
        const body = JSON.stringify({ version: 1, sourceId: 'virtual-tests', sourceAt: now, matches: part });
        const timestamp = String(start + index);
        virtualFootball.ingest(body, { 'x-virtual-timestamp': timestamp, 'x-virtual-signature': crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex') });
    });

    const facts = virtualFootball.assistantFacts(now);
    // Over 1.5 is judged per round: 100 rounds at 80%+ all won, 100 rounds with a 70% pick all lost.
    assert.deepEqual(facts.playWaitRules['Over 1.5'], { playFrom: 79, play: { rounds: 100, winRate: 1 }, wait: { rounds: 100, winRate: 0 } });
    // Under 1.5 after a win: rounds after r % 3 === 0 (r = 1, 4, ... 199) never win; after a loss, 1 in 2 do.
    // 199 rounds have a round before them: 67 after a win (0 won), 132 after a loss (66 won).
    assert.deepEqual(facts.playWaitRules['Under 1.5'], { rule: 'after a win', play: { rounds: 67, winRate: 0 }, wait: { rounds: 132, winRate: 0.5 } });
    const over = facts.picks.filter(p => p.market === 'Over 1.5');
    assert.equal(over.length, 2);
    assert(over.every(p => p.call === 'WAIT'), 'both Over 1.5 picks follow the lower confidence');
    assert.match(over[0].why, /^78% confidence \(both picks\); picks at 79%\+ won 100\.0% vs 0\.0% below$/);
    const under = facts.picks.find(p => p.market === 'Under 1.5');
    assert.equal(under.call, 'WAIT');
    assert.equal(under.why, 'the last Under 1.5 round lost; after a win the next round won 0.0% vs 50.0% after a loss');
});

'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const load = () => import('./web/src/pick-post.js');
const match = (home, away, kickoff, extra = {}) => ({ home, away, kickoff, when: 'Sat 26 Dec, 16:00', league: 'Premier League', pick: 'Over 1.5 goals', probability: 83.6, ...extra });
const site = 'example.com';

test('a day of picks gets a dated title and lists every pick', async () => {
    const { postText } = await load();
    const matches = [match('Everton', 'Sunderland', '2026-12-26T12:00:00Z'), match('Newcastle', 'Man City', '2026-12-26T13:00:00Z', { pick: 'Man City or draw' })];
    const { title, description } = postText({ matches, site }, 1);
    assert.equal(title, 'Football predictions, Saturday 26 December: Newcastle v Man City and 1 more');
    assert.match(description, /1\. Everton v Sunderland: Over 1\.5 goals \(84%\)/);
    assert.match(description, /2\. Newcastle v Man City: Man City or draw \(84%\)/);
    assert.match(description, /https:\/\/example\.com\/football\.html/);
    assert.match(description, /18\+ only/);
    assert.match(description, /#PremierLeague$/);
});
test('a combination over two days names both days and says every pick must win', async () => {
    const { postText } = await load();
    const matches = [match('A', 'B', '2026-12-27T12:00:00Z'), match('C', 'D', '2026-12-26T12:00:00Z'), match('E', 'F', '2026-12-26T12:00:00Z')];
    const { title, description } = postText({ matches, site, combination: true });
    assert.equal(title, '3-match football combination, 26 December to 27 December: A v B and 2 more');
    assert.match(description, /Every pick has to win/);
});
test('a title never passes the 100 characters YouTube allows', async () => {
    const { postText } = await load();
    const long = 'Borussia Mönchengladbach United Football Club';
    assert.equal(postText({ matches: [match(long, long, '2026-12-26T12:00:00Z')], site }).title, 'Football predictions, Saturday 26 December');
});
test('the description says when the presenter is made with AI', async () => {
    const { postText } = await load();
    const matches = [match('A', 'B', '2026-12-26T12:00:00Z')];
    assert.match(postText({ matches, site, presenter: true }).description, /presenter in this video is made with AI/);
    assert.doesNotMatch(postText({ matches, site }).description, /AI/);
});

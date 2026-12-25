'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createSiteStaticHandler, publicPages, pages } = require('./site-static');

test('serves the BetZero lab page from the static website allowlist', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'balls49-site-static-'));
    try {
        fs.writeFileSync(path.join(directory, 'index.html'), '<main>Home</main>');
        fs.writeFileSync(path.join(directory, 'statistics-analysis.html'), '<main>Statistics analysis</main>');
        const serve = createSiteStaticHandler(directory);
        const headers = {};
        let body = '';
        const response = {
            writeHead(status, values) {
                this.statusCode = status;
                Object.assign(headers, values);
            },
            end(value) { body = value?.toString() || ''; }
        };

        assert.equal(await serve({ method: 'GET' }, response, new URL('https://example.test/statistics-analysis.html')), true);
        assert.equal(response.statusCode, 200);
        assert.equal(headers['Content-Type'], 'text/html; charset=utf-8');
        assert.equal(body, '<main>Statistics analysis</main>');
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

test('serves a sitemap of the public pages and a robots.txt that points to it', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'balls49-site-static-'));
    try {
        fs.writeFileSync(path.join(directory, 'index.html'), '<main>Home</main>');
        const serve = createSiteStaticHandler(directory, 'https://example.test/');
        const get = async (name, method = 'GET') => {
            const out = {};
            const handled = await serve({ method }, { writeHead(status, headers) { Object.assign(out, { status, headers }); }, end(value) { out.body = value; } }, new URL(name, 'https://example.test'));
            return handled && out;
        };
        const map = await get('/sitemap.xml');
        assert.equal(map.status, 200);
        assert.match(map.headers['Content-Type'], /^application\/xml/);
        assert.equal(map.headers['Content-Length'], Buffer.byteLength(map.body));
        const listed = [...map.body.matchAll(/<loc>https:\/\/example\.test\/([^<]*)<\/loc>/g)].map(x => x[1]);
        assert.deepEqual(listed, publicPages);
        assert.ok(listed.every(page => page === '' || pages.has(page)), 'every listed page exists');
        assert.ok(!listed.some(page => /account|journal|monitor|automation|statistics-analysis|pick-videos|login|verify|reset/.test(page)), 'no private pages');
        assert.match((await get('/robots.txt')).body, /^User-agent: \*\nAllow: \/\n\nSitemap: https:\/\/example\.test\/sitemap\.xml\n$/);
        const proof = await get('/googleb80fc3bbcb0637ba.html');
        assert.equal(proof.status, 200);
        assert.equal(proof.body, 'google-site-verification: googleb80fc3bbcb0637ba.html');
        assert.equal(await get('/googleb80fc3bbcb0637bb.html'), false);
        assert.equal((await get('/sitemap.xml', 'HEAD')).body, undefined);
        assert.equal(await get('/sitemap.xml', 'POST'), false);
    } finally {
        fs.rmSync(directory, { recursive: true, force: true });
    }
});

'use strict';
const fs = require('fs');
const path = require('path');

const pages = new Set(['terms.html', 'privacy.html', 'index.html', 'account.html', 'journal.html', 'analysis.html', 'statistics-analysis.html', 'automation-monitor.html', 'virtual-monitor.html', 'pick-videos.html', 'about.html',
    'automation.html', 'football.html', 'basketball.html', 'virtual-football.html', 'virtual-results.html', 'virtual-automation.html', 'record.html', 'pricing.html', 'predictions.html', 'history.html', 'gap-analysis.html', 'time-analysis.html', 'guide.html', 'calculator.html',
    'testimonials.html', 'suggestions.html', 'videos.html', 'contact.html', 'free-trial.html', 'login.html', 'signup.html', 'verify-email.html', 'reset-password.html']);
// Pages anyone can read, for search engines (sitemap.xml). Member, owner and sign-in pages are left out.
const publicPages = ['', 'predictions.html', 'football.html', 'basketball.html', 'virtual-football.html', 'virtual-results.html', 'history.html', 'record.html',
    'time-analysis.html', 'gap-analysis.html', 'suggestions.html', 'guide.html', 'videos.html', 'calculator.html', 'pricing.html',
    'free-trial.html', 'signup.html', 'about.html', 'contact.html', 'terms.html', 'privacy.html'];
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
    '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };

// Proves to Google Search Console that this site is ours. Google checks it again from time to time, so keep it.
const googleProof = 'googleb80fc3bbcb0637ba.html';

// siteUrl: the site's public address, such as https://example.com.
function searchFiles(siteUrl) {
    const origin = new URL(siteUrl).origin;
    return {
        [`/${googleProof}`]: ['text/html; charset=utf-8', `google-site-verification: ${googleProof}`],
        '/sitemap.xml': ['application/xml; charset=utf-8', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
            publicPages.map(page => `  <url><loc>${origin}/${page}</loc></url>`).join('\n')}\n</urlset>\n`],
        // Nothing is blocked: Google must read /api to see the predictions and results on the pages.
        '/robots.txt': ['text/plain; charset=utf-8', `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`]
    };
}

function createSiteStaticHandler(directory, siteUrl = 'http://localhost:5173') {
    const search = searchFiles(siteUrl);
    const root = fs.realpathSync(directory);
    if (!fs.statSync(path.join(root, 'index.html')).isFile()) throw new Error('Build the website before enabling SITE_SERVE_WEB.');
    return async function serveSite(req, res, url) {
        if (!['GET', 'HEAD'].includes(req.method)) return false;
        if (Object.hasOwn(search, url.pathname)) {
            const [type, text] = search[url.pathname];
            res.writeHead(200, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(text), 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' });
            res.end(req.method === 'HEAD' ? undefined : text);
            return true;
        }
        const relative = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
        const asset = /^assets\/[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/.test(relative) && types[path.extname(relative)];
        if (!pages.has(relative) && !asset) return false;
        let content;
        try {
            const resolved = await fs.promises.realpath(path.join(root, relative));
            if (!resolved.startsWith(root + path.sep)) return false;
            content = await fs.promises.readFile(resolved);
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
            res.writeHead(404, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' });
            res.end('Page not found.');
            return true;
        }
        res.writeHead(200, {
            'Content-Type': types[path.extname(relative)],
            'Content-Length': content.length,
            'Cache-Control': asset ? 'public, max-age=31536000, immutable' : 'no-store',
            'X-Content-Type-Options': 'nosniff',
            'X-Frame-Options': 'DENY',
            'Content-Security-Policy': "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
            'Content-Security-Policy-Report-Only': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; font-src 'self' https://fonts.gstatic.com; connect-src 'self'; frame-src https://www.youtube-nocookie.com; form-action 'self'",
            'Referrer-Policy': 'strict-origin-when-cross-origin'
        });
        res.end(req.method === 'HEAD' ? undefined : content);
        return true;
    };
}
module.exports = { createSiteStaticHandler, publicPages, pages };

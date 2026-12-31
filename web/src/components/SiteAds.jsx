import React, { useEffect, useRef, useState } from 'react';
import './site-ads.css';

// Adsterra banners, widest first: the first one that fits the screen is used, so phones get the 320x50 one.
const BANNERS = [
  { minScreen: 560, width: 468, height: 60, key: '700c09849c0cab7da5e4c1382fe2cd55', src: 'https://czernik.org/22/700c09849c0cab7da5e4c1382fe2cd55' },
  { minScreen: 320, width: 320, height: 50, key: 'c7fbd1532b7c73267f65361731007af6', src: 'https://czernik.org/22/c7fbd1532b7c73267f65361731007af6' },
];
// The Social Bar runs in the page itself, because it draws over it. No Popunder: Google allows no AdSense ads beside one.
const PAGE_SCRIPTS = ['https://czernik.org/14/c86f02bbf96e9646afd668b208bf0714'];
const SMARTLINK = 'https://budgetezy.org/4/a7042e1a69bbc62f33231cb9a458819c';
// Reading pages that are free for everyone. The Social Bar loads only here: never add a page where people sign in,
// pay, or write something to us, because it could read or change what is on it.
const READING_PAGES = ['home', 'history', 'football', 'basketball', 'virtual-football', 'virtual-results', 'time-analysis', 'gap-analysis', 'record',
  'about', 'guide', 'calculator', 'suggestions', 'videos'];
// The banner and the link are closed off from the site, so they are on the other free pages too.
// Not on: pricing (an ad there draws away people about to pay), the paid 49ja predictions, login, sign-up, account, automation and the owner's pages.
const AD_PAGES = new Set([...READING_PAGES, 'contact', 'journal', 'analysis', 'free-trial', 'privacy', 'terms']);

// Phones and tablets, either way up: ads over the page get in the way there.
const onPhone = () => window.matchMedia('(max-width: 767px), (pointer: coarse)').matches;
const fit = () => BANNERS.find(banner => window.innerWidth >= banner.minScreen) || null;
const markup = ({ key, src, width, height }) => `<!doctype html><meta charset="utf-8"><style>body{margin:0;overflow:hidden}</style><body>
<script>atOptions=${JSON.stringify({ key, format: 'iframe', height, width, params: {} })};</script><script data-cfasync="false" src="${src}"></script>
<script>const wait=setInterval(()=>{if([...document.body.querySelectorAll('iframe,img,a,ins,div,video')].some(e=>e.offsetWidth>20&&e.offsetHeight>20)){clearInterval(wait);parent.postMessage('ad-shown','*')}},400)</script>`;

export default function SiteAds({ page, session }) {
  const [banner, setBanner] = useState(fit);
  const [shown, setShown] = useState(false);
  const frame = useRef(null);
  // Members see the banner and the link on the free pages too. Not the owner, whose own clicks could close the ad account.
  const show = AD_PAGES.has(page) && !session.checking && !session.admin;
  // Only when the server itself said nobody is signed in: a script in the page can act as whoever is.
  const pageScripts = show && READING_PAGES.includes(page) && session.signedOut === true;
  useEffect(() => {
    if (!pageScripts || onPhone()) return;
    for (const src of PAGE_SCRIPTS) {
      if (document.querySelector(`script[src="${src}"]`)) continue;
      const script = document.createElement('script');
      script.src = src; script.async = true; script.dataset.cfasync = 'false';
      document.body.append(script);
    }
  }, [pageScripts]);
  useEffect(() => {
    const resize = () => setBanner(fit());
    // Nothing is drawn until an ad arrives: some visits get none, or an ad blocker stops it.
    const filled = event => { if (frame.current && event.source === frame.current.contentWindow && event.data === 'ad-shown') setShown(true); };
    window.addEventListener('resize', resize);
    window.addEventListener('message', filled);
    return () => { window.removeEventListener('resize', resize); window.removeEventListener('message', filled); };
  }, []);
  if (!show) return null;
  // The banner runs in a closed box that cannot reach the site. Never add allow-same-origin.
  return <aside className="site-ads" aria-label="Advertisement">
    {shown && <span>Advertisement</span>}
    {banner && <iframe ref={frame} title="Advertisement" sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" width={banner.width} height={banner.height} srcDoc={markup(banner)} />}
    <a href={SMARTLINK} target="_blank" rel="sponsored nofollow noopener">Sponsored link (opens another website)</a>
  </aside>;
}

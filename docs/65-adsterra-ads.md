# Adsterra ads

Code: `web/src/components/SiteAds.jsx`. Shown on every free page, but not on pricing, the paid 49ja predictions, login, sign-up,
account, automation or owner pages.

- The banner and the Smartlink are for everyone on those pages, members included. The owner sees none.
- The Social Bar runs in the page itself, so on a logged-in page it could act as that person, including
  starting automation. It loads only on `READING_PAGES` (not contact, journal, analysis, free trial or legal
  pages), for visitors the server confirms are logged out (`session.signedOut` in `App.jsx`).
- The 468x60 banner runs in a sandboxed frame that cannot reach the site. It needs a 560px screen. For phones, create a
  320x50 banner in Adsterra and add it to `BANNERS`. Its label appears once an ad has arrived.
- Phones and tablets never load the Social Bar, so nothing covers the page there.
- The Smartlink is a plain link marked as sponsored.
- To turn off the Social Bar, remove its address from `PAGE_SCRIPTS`.
- The Popunder was left out on purpose: Google does not allow AdSense ads on a site with popunders.
- Adsterra sent no ad to the local tests, even to its own unboxed tag, so a real banner is still to be seen live.

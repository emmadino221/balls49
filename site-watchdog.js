'use strict';
// The bot sends the website an update every few seconds. When none gets through for a while the website
// is down, and it cannot say so itself, so the bot tells the owner on Telegram, and again once it is back.
//   note(reachable): call after every update the bot tried to send.
function createSiteWatchdog({ send, minutes = 5, now = () => Date.now(), log = console } = {}) {
    const limit = Math.max(1, Number(minutes) || 5) * 60000;
    let failingSince = null, alerted = false, lastTry = -Infinity;
    async function notify(text) {
        log.warn(`[SiteWatchdog] ${text.replace(/<[^>]+>/g, '').replace(/\n/g, ' ')}`);
        try { return await send(text) !== false; }
        catch (error) { log.error('[SiteWatchdog] Alert could not be sent:', error?.message || error); return false; }
    }
    async function note(reachable) {
        const at = now();
        if (reachable) {
            const since = failingSince, tell = alerted;
            failingSince = null; alerted = false; lastTry = -Infinity;
            if (tell) await notify(`✅ <b>The website is back</b>\nIt was unreachable for about ${Math.round((at - since) / 60000)} minutes.`);
            return;
        }
        failingSince ??= at;
        // One message per outage; if Telegram could not be reached either, try again a minute later.
        if (alerted || at - failingSince < limit || at - lastTry < 60000) return;
        lastTry = at; alerted = true;
        const sent = await notify(`⚠️ <b>The website is not answering</b>\nThe bot has not reached it for ${Math.round((at - failingSince) / 60000)} minutes. Check that balls49-site.service is running.`);
        if (!sent && failingSince !== null) alerted = false;
    }
    return { note };
}
module.exports = { createSiteWatchdog };

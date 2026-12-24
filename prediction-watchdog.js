'use strict';
// Tells the owner on Telegram when the website stops receiving new predictions from the worker,
// and again when they come back. One message per stall, so a long outage does not spam.
// It also tells the owner when predictions arrive but every game says SKIP for several draws in a row.
//   noteSnapshot(drawId, hasPick): call on every accepted prediction snapshot from the worker;
//   hasPick is false when every game skipped that draw.
//   check(): call about once a minute.
function createPredictionWatchdog({ send, minutes = 10, skipDraws = 5, now = () => Date.now(), log = console } = {}) {
    const limit = Math.max(1, Number(minutes) || 10) * 60000;
    const startedAt = now();
    let lastSnapshotAt = null, lastDrawId = null, lastNewAt = startedAt, alerted = null;
    let skipped = 0, skipAlerted = false;   // draws in a row without a pick in any game

    function noteSnapshot(drawId, hasPick = true) {
        const at = now(), id = drawId === undefined || drawId === null ? null : String(drawId);
        lastSnapshotAt = at;
        if (id === null || id === lastDrawId) return;
        lastDrawId = id; lastNewAt = at;
        if (alerted) {
            const down = Math.round((at - alerted.since) / 60000);
            alerted = null;
            notify(`✅ <b>Predictions are back</b>\nNew prediction for draw ${id} after about ${down} minutes without one.`);
        }
        noteSkips(id, hasPick);
    }

    function noteSkips(id, hasPick) {
        if (hasPick) {
            if (skipAlerted) notify(`✅ <b>Picks are back</b>\nDraw ${id} has picks again after ${skipped} draws where every game skipped.`);
            skipped = 0; skipAlerted = false;
            return;
        }
        skipped++;
        if (skipAlerted || skipped < skipDraws) return;
        skipAlerted = true;
        notify(`⚠️ <b>Every game is skipping</b>\nThe last ${skipped} draws had no pick in any game (latest: draw ${id}), so members see no 49ja predictions. Draws may be missing: check the balls49-collector and balls49-bot logs.`);
    }

    function check() {
        const at = now();
        if (alerted || at - lastNewAt < limit) return false;
        const quiet = Math.round((at - lastNewAt) / 60000);
        const workerSilent = lastSnapshotAt === null || at - lastSnapshotAt >= limit;
        alerted = { since: lastNewAt };
        notify(workerSilent
            ? `⚠️ <b>No predictions for ${quiet} minutes</b>\nThe website has heard nothing from the prediction worker${lastSnapshotAt === null ? ' since the website started' : ` for ${Math.round((at - lastSnapshotAt) / 60000)} minutes`}. Check that balls49-bot.service is running.`
            : `⚠️ <b>No new prediction for ${quiet} minutes</b>\nThe worker is still sending updates, but the last prediction is for draw ${lastDrawId ?? 'unknown'}. It may be stuck: check the balls49-bot.service log and the collector.`);
        return true;
    }

    function notify(text) {
        log.warn(`[PredictionWatchdog] ${text.replace(/<[^>]+>/g, '').replace(/\n/g, ' ')}`);
        Promise.resolve().then(() => send(text)).catch(error => log.error('[PredictionWatchdog] Alert could not be sent:', error?.message || error));
    }

    return { noteSnapshot, check, state: () => ({ lastSnapshotAt, lastDrawId, lastNewAt, alerted: !!alerted }) };
}

module.exports = { createPredictionWatchdog };

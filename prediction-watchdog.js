'use strict';
// Tells the owner on Telegram when the website stops receiving new predictions from the worker,
// and again when they come back. One message per stall, so a long outage does not spam.
//   noteSnapshot(drawId): call on every accepted prediction snapshot from the worker.
//   check(): call about once a minute.
function createPredictionWatchdog({ send, minutes = 10, now = () => Date.now(), log = console } = {}) {
    const limit = Math.max(1, Number(minutes) || 10) * 60000;
    const startedAt = now();
    let lastSnapshotAt = null, lastDrawId = null, lastNewAt = startedAt, alerted = null;

    function noteSnapshot(drawId) {
        const at = now(), id = drawId === undefined || drawId === null ? null : String(drawId);
        lastSnapshotAt = at;
        if (id === null || id === lastDrawId) return;
        lastDrawId = id; lastNewAt = at;
        if (alerted) {
            const down = Math.round((at - alerted.since) / 60000);
            alerted = null;
            notify(`✅ <b>Predictions are back</b>\nNew prediction for draw ${id} after about ${down} minutes without one.`);
        }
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

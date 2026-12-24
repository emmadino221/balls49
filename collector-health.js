'use strict';
// Writes down why the collector is not getting draws. It asks every 10 seconds, so each problem is
// logged when it starts (or its reason changes), then every 10 minutes, and once when draws return.
//   problem(reason): the request failed or its answer had no draws.
//   answered(newestId, newCount): the game site sent draws; newCount of them were new.
function createCollectorHealth({ now = () => Date.now(), log = console, staleMinutes = 3, repeatMinutes = 10 } = {}) {
    const minute = 60000;
    let lastNewAt = now(), reason = null, loggedAt = 0;

    function report(next) {
        if (next === reason && now() - loggedAt < repeatMinutes * minute) return;
        reason = next; loggedAt = now();
        log.warn(`[Collector] ⚠️ No new draws (last one ${Math.round((now() - lastNewAt) / minute)} min ago): ${next}`);
    }
    return {
        problem: text => report(short(text)),
        answered(newestId, newCount) {
            if (newCount > 0) {
                if (reason) log.log(`[Collector] ✅ Draws are back after ${Math.round((now() - lastNewAt) / minute)} min. The problem was: ${reason}`);
                reason = null; lastNewAt = now();
            } else if (now() - lastNewAt >= staleMinutes * minute) {
                report(`the game site answers but keeps sending old draws (newest ${newestId ?? 'none'})`);
            }
        }
    };
}
// One line, at most 160 characters.
const short = text => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 160);

module.exports = { createCollectorHealth, short };

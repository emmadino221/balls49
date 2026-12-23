'use strict';
// A bet the extension has claimed but not yet reported. It is saved with the session, so a bot restart
// in those few seconds still accepts the extension's report: the bet is counted, its result settles
// the recovery step, and the same draw is not handed out again. A claim nobody reports is cleared by the
// bot's normal clean-up when the next draw is about to close.
function snapshot(session) {
    const claim = session.betExecutionClaim, payload = session.pendingBetPayload;
    if (!claim?.token || payload?.action !== 'EXECUTE_BET' || String(payload.drawId) !== String(claim.drawId)) return null;
    return { claim, payload };
}
function restore(session, saved) {
    const { claim, payload } = saved || {};
    const valid = claim && payload && payload.action === 'EXECUTE_BET' && /^[a-f0-9]{32}$/.test(claim.token || '')
        && String(payload.drawId) === String(claim.drawId) && String(session.lastBetDrawId) !== String(claim.drawId);
    session.betExecutionClaim = valid ? claim : null;
    session.pendingBetPayload = valid ? payload : null;
}
module.exports = { snapshot, restore };

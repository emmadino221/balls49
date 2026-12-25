'use strict';
// Reminds members once before their plan, extension or virtual football licence ends.
// Emails go out only while the owner has them switched on, in the daytime in Nigeria.
const HOUR = 3600000, DAY = 24 * HOUR;
const NOTICE = 3 * DAY, WEEKLY_NOTICE = 1.5 * DAY, RETRY = HOUR, MAX_TRIES = 5;
const nigeria = time => new Date(time + HOUR);

// Everything of this member's that ends within its notice period, soonest first.
function endingSoon(user, licence, now = Date.now()) {
    const items = [], tier = user?.plan?.tier;
    const add = (kind, name, endsAt, notice) => { if (Number(endsAt) > now && endsAt - now <= notice) items.push({ kind, name, endsAt: Number(endsAt) }); };
    if (tier === 'premium' || tier === 'elite') add('plan', tier === 'elite' ? 'Elite plan' : 'Premium plan', user.expiresAt, user.plan.period === 'week' ? WEEKLY_NOTICE : NOTICE);
    add('extension', '49ja extension access', user?.extensionExpiresAt, NOTICE);
    if (licence?.status === 'active') add('virtual', 'virtual football extension licence', licence.expiresAt, NOTICE);
    return items.sort((a, b) => a.endsAt - b.endsAt);
}
// "today", "tomorrow" or "in 3 days", by the calendar in Nigeria.
function when(endsAt, now = Date.now()) {
    const days = Math.floor(nigeria(endsAt) / DAY) - Math.floor(nigeria(now) / DAY);
    return days <= 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
}
const fullDate = endsAt => `${new Date(endsAt).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })} (Nigeria time)`;

function createPlanReminders(db, { users, getUser, licences, email, settings, wait = 600 }) {
    db.exec(`CREATE TABLE IF NOT EXISTS site_plan_reminders (
        account TEXT NOT NULL, kind TEXT NOT NULL, ends_at INTEGER NOT NULL,
        tries INTEGER NOT NULL DEFAULT 0, tried_at INTEGER, sent_at INTEGER,
        PRIMARY KEY(account, kind, ends_at)
    )`);
    const row = db.prepare('SELECT * FROM site_plan_reminders WHERE account=? AND kind=? AND ends_at=?');
    const tried = db.prepare(`INSERT INTO site_plan_reminders(account, kind, ends_at, tries, tried_at) VALUES (?,?,?,1,?)
        ON CONFLICT(account, kind, ends_at) DO UPDATE SET tries=tries+1, tried_at=excluded.tried_at`);
    const sent = db.prepare('UPDATE site_plan_reminders SET sent_at=? WHERE account=? AND kind=? AND ends_at=?');
    const isOn = () => settings.get('plan_reminders') === 'on';
    const licenceOf = account => licences().find(item => item.email === account);
    const ending = (user, now) => (user ? endingSoon(user, licenceOf(user.email), now) : []);
    // Not yet reminded, and far enough from the end for the email to be useful.
    function due(account, now) {
        const user = getUser(account);
        if (!user?.emailVerified || user.planReminders === false) return [];
        return ending(user, now).filter(item => item.endsAt - now > 2 * HOUR && !row.get(account, item.kind, item.endsAt)?.sent_at);
    }
    let running = false;
    async function tick(now = Date.now()) {
        const hour = nigeria(now).getUTCHours();
        if (running || !isOn() || !email.configured || hour < 8 || hour >= 20) return 0;
        running = true;
        let count = 0;
        try {
            for (const { email: account } of users()) {
                if (!isOn()) break;
                // Read again for each member: they may have renewed meanwhile.
                const items = due(account, now).filter(item => { const r = row.get(account, item.kind, item.endsAt); return !r || (r.tries < MAX_TRIES && now - r.tried_at >= RETRY); });
                if (!items.length) continue;
                for (const item of items) tried.run(account, item.kind, item.endsAt, now);
                try {
                    await email.planEnding(account, getUser(account).name, items.map(item => ({ name: item.name, when: when(item.endsAt, now), date: fullDate(item.endsAt) })),
                        items.map(item => `${item.kind}-${item.endsAt}`).join('-'));
                    for (const item of items) sent.run(now, account, item.kind, item.endsAt);
                    count++;
                } catch { console.error('[PlanReminders] A reminder could not be sent; it will be tried again in an hour.'); }
                if (wait) await new Promise(done => setTimeout(done, wait));   // the email service accepts two a second
            }
        } finally { running = false; }
        return count;
    }
    return {
        tick, ending,
        view(now = Date.now()) {
            const failed = db.prepare('SELECT COUNT(DISTINCT account) AS n FROM site_plan_reminders WHERE sent_at IS NULL AND ends_at > ?').get(now).n;
            const month = db.prepare('SELECT COUNT(DISTINCT account || sent_at) AS n FROM site_plan_reminders WHERE sent_at > ?').get(now - 30 * DAY).n;
            return { on: isOn(), configured: email.configured, waiting: users().filter(user => due(user.email, now).length).length, sent: month, failed };
        },
        set(on) { settings.set('plan_reminders', on ? 'on' : 'off'); },
        forget(account) { db.prepare('DELETE FROM site_plan_reminders WHERE account=?').run(account); },
        start() { const run = () => tick().catch(error => console.error('[PlanReminders]', error.message)); setInterval(run, 10 * 60000).unref(); setTimeout(run, 60000).unref(); }
    };
}
module.exports = { createPlanReminders, endingSoon, when };

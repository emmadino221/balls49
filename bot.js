const retiredMarkets = require('./retired-markets');
const gapEntry = require('./automation-gap-entry');
const tipFollow = require('./tip-follow');
const logicFilter = require('./logic-filter');
const resultsRecord = require('./results-record');
const { createAutomationReports } = require('./automation-reports');
const automationStrategy = require('./automation-strategy');
const automationControl = require('./automation-control');
const bestAgainstLuck = require('./best-against-luck');
const betzeroRollover = require('./betzero-rollover');
const tradingRuns = require('./trading-runs');
const dailyLossLimit = require('./daily-loss-limit');
const predictionOptimizer = require('./prediction-optimizer');
const ownerHold = require('./owner-hold');
const memberMoney = require('./member-money');
const betzeroSingle = require('./betzero-single');
const { createAutomationBridge } = require('./automation-bridge');
const { createSiteEmail } = require('./site-email');
const { createFootballService } = require('./football-service');
const { createBasketballService } = require('./basketball-service');
const { createVirtualFootball } = require('./virtual-football');
const { createDailyStreakArchive } = require('./daily-streak-archive');
const { historySuggestions, savedRecords, youtubeId } = require('./site-content');
const { createSafestPlans } = require('./safest-plans');
const { predictBet49, predictBet49SmallestAdd10, bet49Numbers } = require('./bet49');
const ownDrawStatistics = require('./own-draw-statistics');
const bet49Tracker = require('./bet49-tracker').createBet49Tracker(require('path').join(__dirname, 'bet49_tracker.json'));
const ownPicks = require('./own-picks');
const adaptiveRules = require('./adaptive-rules');
const stayStatistics = require('./stay-statistics');
const logicTracker = require('./logic-tracker');
const logicPlay = require('./logic-play');
const winFollow = require('./win-follow');
const liveLogic = require('./live-logic');
const learnedPicks = require('./learned-picks');
const warningPause = require('./warning-pause');
const { overlayPicks } = require('./overlay-picks');
const { createTimeHistory } = require('./time-history');
const colorCounts = require('./color-counts');
const { createLossReview, worstByRule } = require('./loss-review');
const { createTradeJournal } = require('./trade-journal');
const { luckChances } = require('./luck-baseline');
const { createPredictionWatchdog } = require('./prediction-watchdog');
const { createSiteWatchdog } = require('./site-watchdog');
const { createSupportMessages } = require('./support-messages');
const { createPasswordReset } = require('./password-reset');
const betInFlight = require('./bet-in-flight');
const planRenewal = require('./plan-renewal');
const { createPlanReminders, when: endsWhen } = require('./plan-reminders');
﻿'use strict';

const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');
const crypto = require('crypto');
const { authorizeExtensionRequest } = require('./extension-access');
const { analyzeMarket } = require('./prediction-analysis');
const { buildPresetHistory, presetSessionBusy } = require('./preset-history');
const { createSiteStaticHandler } = require('./site-static');
const { disabledManagedSessions } = require('./extension-key-store');
const { DatabaseSync } = require('node:sqlite');
const {
    getPublicSummaryLabel, buildPublicSummaryModel, getPublicSummaryLabelForMarket,
    getRecordSummaryModel, calculateSummaryLossStats
} = require('./summary-stats');
const {
    SUMMARY_MODEL_MARKETS, makeDefaultSummaryModelMarkets, normalizeSummaryModelTargets,
    getSummaryGateTarget, summaryGateAllows, getIssuedSummaryLabels, applySummaryGateConfig
} = require('./summary-gate');
const { getTotalColorOutcome, totalColor3WayPrediction, getTotalColorTargets, totalColorWins, totalColorName } = require('./total-color');
const { predictHighLowFromMinmax } = require('./high-low');
const { nigeriaMidnightBoundary } = require('./daily-reset');
const { predictionBlock, resultBlock, resultLegend } = require('./telegram-layout');
const { getStrategyResults, getSelectedStrategy, calculateStrategyStats } = require('./adaptive-strategies');

const TC1Staking = require('./balls49-extension/tc1-staking');
const Bet49Staking = require('./balls49-extension/bet49-staking');
const accumulatingProfit = require('./accumulating-profit');
const { singleColorPrediction, singleColorWins } = require('./total-color');

const TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const CHANNEL_CHAT_ID = process.env.TELEGRAM_CHANNEL_ID || '';
if (!TOKEN) console.warn('[WARNING] TELEGRAM_BOT_TOKEN is not set; Telegram features are disabled.');
if (TOKEN && !CHANNEL_CHAT_ID) console.warn('[WARNING] TELEGRAM_CHANNEL_ID is not set; prediction broadcasts are disabled.');

const GAME_ID = 11000;
const POLL_SEC = 5;

const GOOGLE_SHEET_URL = process.env.GOOGLE_SHEET_URL || '';
const SESSION_STATE_FILE = path.join(__dirname, 'session_state.json');
const SITE_USERS_FILE = path.join(__dirname, 'site_users.json');
const SITE_DATABASE_FILE = path.resolve(process.env.SITE_DB_PATH || path.join(__dirname, 'site_users.sqlite'));
const SITE_ADMIN_KEY = process.env.SITE_ADMIN_KEY || '';
fs.mkdirSync(path.dirname(SITE_DATABASE_FILE), { recursive: true });
const siteDb = new DatabaseSync(SITE_DATABASE_FILE);
siteDb.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS site_users (
        email TEXT PRIMARY KEY,
        user_json TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS site_sessions (
        token_hash TEXT PRIMARY KEY,
        session_json TEXT NOT NULL,
        expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS site_sessions_expiry_idx ON site_sessions(expires_at);
    CREATE TABLE IF NOT EXISTS site_email_verifications (
        email TEXT PRIMARY KEY,
        token_hash TEXT NOT NULL UNIQUE,
        pending_name TEXT,
        expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS site_email_verifications_expiry_idx ON site_email_verifications(expires_at);
    CREATE TABLE IF NOT EXISTS public_prediction_feed (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        current_json TEXT,
        clock_json TEXT NOT NULL,
        history_json TEXT NOT NULL,
        history_hash TEXT NOT NULL,
        updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS public_prediction_history (
        draw_id TEXT PRIMARY KEY,
        sort_draw_id INTEGER NOT NULL,
        record_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS public_prediction_history_sort_idx ON public_prediction_history(sort_draw_id DESC);
    CREATE TABLE IF NOT EXISTS site_videos (
        id TEXT PRIMARY KEY, youtube_id TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
        description TEXT NOT NULL, position INTEGER NOT NULL, created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS site_settings (
        setting_key TEXT PRIMARY KEY,
        setting_value TEXT NOT NULL
    );
`);
const footballService = createFootballService(siteDb);
const basketballService = createBasketballService(siteDb);
// Time Analysis keeps 30 days of per-draw outcomes; the public history is cleared every midnight.
const timeHistory = createTimeHistory(siteDb);
// What each colour did in the draw after, for the Rainbow pages.
const colorMemory = require('./color-memory').createColorMemory(siteDb);
// Every live prediction's and every logic's highest losing streak, day by day (owner only).
const dailyLogicStreaks = require('./daily-logic-streaks').createDailyLogicStreaks(siteDb, timeHistory);
// Live predictions that follow the logic with the lowest average daily losing streak, as the owner chose.
const lowestDaily = require('./lowest-daily').createLowestDaily(siteDb, dailyLogicStreaks, data => require('./extension-subscriptions').request(data, PREDICTION_INGEST_SECRET));
// Losing streak warning for each 49ja prediction, from the last 30 days of results.
const streakWarnings = require('./streak-warning').createStreakWarning(timeHistory);
// Why each pick lost: the situation before the draw and what the draw did (loss-review.js).
const lossReview = createLossReview(siteDb);
// Each member's own betting journal.
const tradeJournal = createTradeJournal(siteDb);
// Messages from the Contact page, and "Forgot password?" links.
const supportMessages = createSupportMessages(siteDb);
const passwordReset = createPasswordReset(siteDb);
// The 49ja free trial: sign in, one market per draw, five picks every three hours.
const { createTrialMarkets, hasPick } = require('./trial-market');
const trialMarkets = createTrialMarkets(siteDb);
let timeHistoryBackfilled = false;
function publicOutcomes(p) {
    return { betzero: p.result?.betzero || 'SKIP', bet49: p.result?.bet49 || 'SKIP',
        betzeroSingle: betzeroSingle.outcome(betzeroSingle.recordPick(p), p.result),
        rainbow: p.result?.rainbow || 'SKIP', totalColor: p.result?.totalColor || 'SKIP',
        totalColor1: p.result?.totalColor1 || 'SKIP', hilo: p.result?.hilo || 'SKIP' };
}
// Whether the owner has the live prediction of this market on Learning (or BetZero on Highest) now.
const learningIsLive = (market, rule = learnedPicks.LEARNED) => !!(lastPrediction?.logicStats || ownerBoards.logic)?.markets?.[market]?.some(l => l.rule === rule && l.live);
function rememberTimeHistory(records) {
    try {
        // The first save after a start also stores the history already loaded (today's draws).
        if (!timeHistoryBackfilled) { timeHistoryBackfilled = true; records = [...predictionLog, ...records]; }
        for (const p of records) if (p?.result && typeof p.result === 'object') timeHistory.remember(p, publicOutcomes(p), luckChances(p));
    } catch (error) { console.error('[TimeHistory] Could not save draw outcomes:', error.message); }
    try { colorMemory.remember(records); } catch (error) { console.error('[ColorMemory] Could not save draw colours:', error.message); }
    try {
        const ballsById = new Map(predictionLog.filter(p => Array.isArray(p?.result?.balls)).map(p => [Number(p.drawId), p.result.balls.map(Number)]));
        for (const p of records) if (p?.result && typeof p.result === 'object') lossReview.remember(p, publicOutcomes(p), ballsById);
    } catch (error) { console.error('[LossReview] Could not save loss reasons:', error.message); }
}
const virtualFootball = createVirtualFootball(siteDb);
const { createVirtualAutomation } = require('./virtual-automation');
const siteVault = require('./site-vault').createSiteVault(process.env.SITE_VAULT_KEY_FILE || `${SITE_DATABASE_FILE}.security-key`);
const virtualAutomation = createVirtualAutomation(siteDb, siteVault);
const automationBridge = createAutomationBridge(siteDb, SITE_ADMIN_KEY, siteVault);
const ownerSecurity = require('./owner-security').createOwnerSecurity(siteDb, siteVault, SITE_ADMIN_KEY);

function migrateLegacySiteUsers() {
    if (siteDb.prepare("SELECT 1 FROM site_settings WHERE setting_key = 'legacy_users_migrated'").get()) return;
    const userCount = siteDb.prepare('SELECT COUNT(*) AS count FROM site_users').get().count;
    if (userCount > 0 || !fs.existsSync(SITE_USERS_FILE)) return;
    const legacyUsers = JSON.parse(fs.readFileSync(SITE_USERS_FILE, 'utf8'));
    if (!legacyUsers || typeof legacyUsers !== 'object' || Array.isArray(legacyUsers)) {
        throw new Error('site_users.json has an invalid format; it was left unchanged and was not imported.');
    }
    const insertUser = siteDb.prepare('INSERT INTO site_users(email, user_json) VALUES (?, ?)');
    siteDb.exec('BEGIN IMMEDIATE');
    try {
        for (const [email, user] of Object.entries(legacyUsers)) {
            if (!/^\S+@\S+\.\S+$/.test(email) || !user || typeof user !== 'object' || user.email !== email) {
                throw new Error('site_users.json contains an invalid account record; it was left unchanged and was not imported.');
            }
            insertUser.run(email, JSON.stringify(user));
        }
        siteDb.exec('COMMIT');
        if (Object.keys(legacyUsers).length) console.log(`[SiteAuth] Imported ${Object.keys(legacyUsers).length} existing account(s) into SQLite.`);
    } catch (error) {
        siteDb.exec('ROLLBACK');
        throw error;
    }
}
migrateLegacySiteUsers();
const getSiteUserStatement = siteDb.prepare('SELECT user_json FROM site_users WHERE email = ?');
const listSiteUsersStatement = siteDb.prepare('SELECT user_json FROM site_users ORDER BY email');
const saveSiteUserStatement = siteDb.prepare(`
    INSERT INTO site_users(email, user_json) VALUES (?, ?)
    ON CONFLICT(email) DO UPDATE SET user_json = excluded.user_json
`);
const deleteEmailVerificationStatement = siteDb.prepare('DELETE FROM site_email_verifications WHERE email = ?');
const getPublicPredictionFeedStatement = siteDb.prepare('SELECT * FROM public_prediction_feed WHERE id = 1');
const getSiteSettingStatement = siteDb.prepare('SELECT setting_value FROM site_settings WHERE setting_key = ?');
const setSiteSettingStatement = siteDb.prepare(`
    INSERT INTO site_settings(setting_key, setting_value) VALUES (?, ?)
    ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value
`);
const aiAssistant = require('./ai-assistant').createAssistant(siteDb, {
    getSetting: key => getSiteSettingStatement.get(key)?.setting_value,
    setSetting: (key, value) => setSiteSettingStatement.run(key, value)
});
const listPublicPredictionHistoryStatement = siteDb.prepare('SELECT record_json FROM public_prediction_history ORDER BY sort_draw_id DESC, draw_id DESC');
const upsertPublicPredictionHistoryStatement = siteDb.prepare(`
    INSERT INTO public_prediction_history(draw_id, sort_draw_id, record_json) VALUES (?, ?, ?)
    ON CONFLICT(draw_id) DO UPDATE SET sort_draw_id = excluded.sort_draw_id, record_json = excluded.record_json
`);
const savePublicPredictionFeedStatement = siteDb.prepare(`
    INSERT INTO public_prediction_feed(id, current_json, clock_json, history_json, history_hash, updated_at)
    VALUES (1, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
        current_json = excluded.current_json,
        clock_json = excluded.clock_json,
        history_json = excluded.history_json,
        history_hash = excluded.history_hash,
        updated_at = excluded.updated_at
`);
const siteSessions = {
    create(token, session) {
        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        siteDb.prepare('INSERT OR REPLACE INTO site_sessions(token_hash, session_json, expires_at) VALUES (?, ?, ?)')
            .run(tokenHash, JSON.stringify(session), session.expiresAt);
    },
    get(token) {
        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        const row = siteDb.prepare('SELECT session_json, expires_at FROM site_sessions WHERE token_hash = ?').get(tokenHash);
        if (!row) return null;
        if (row.expires_at <= Date.now()) {
            siteDb.prepare('DELETE FROM site_sessions WHERE token_hash = ?').run(tokenHash);
            return null;
        }
        return JSON.parse(row.session_json);
    },
    update(token, session) {
        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        siteDb.prepare('UPDATE site_sessions SET session_json = ?, expires_at = ? WHERE token_hash = ?')
            .run(JSON.stringify(session), session.expiresAt, tokenHash);
    },
    delete(token) {
        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        siteDb.prepare('DELETE FROM site_sessions WHERE token_hash = ?').run(tokenHash);
    }
};
siteDb.prepare('DELETE FROM site_sessions WHERE expires_at <= ?').run(Date.now());
const siteAuthRateLimits = new Map();
let lastContactAlertAt = 0;
const siteMarkets = ['betzero', 'bet49', 'rainbow', 'totalColor', 'totalColor1', 'hilo'];
// Public hosting should expose only the account and read-only website API routes.
const SITE_PUBLIC_MODE = process.env.SITE_PUBLIC_MODE === 'true';
// The owner's own Telegram chat, for alerts about the service.
const OWNER_ALERT_CHAT_ID = String(process.env.TELEGRAM_ALERT_CHAT_ID || process.env.TELEGRAM_OWNER_CHAT_ID || '').trim();
const sendOwnerAlert = async text => TOKEN && OWNER_ALERT_CHAT_ID ? sendTelegramToChat(OWNER_ALERT_CHAT_ID, 'owner alert', text) : false;
// Worker only: message the owner when the website has not accepted an update for SITE_DOWN_ALERT_MINUTES (default 5).
const siteWatchdog = SITE_PUBLIC_MODE ? null : createSiteWatchdog({ minutes: process.env.SITE_DOWN_ALERT_MINUTES, send: sendOwnerAlert });
// Website only: message the owner on Telegram when no new prediction arrives from the worker for
// PREDICTION_STALL_ALERT_MINUTES (default 10), and again when predictions come back.
const predictionWatchdog = (() => {
    if (!SITE_PUBLIC_MODE) return null;
    if (!TOKEN || !OWNER_ALERT_CHAT_ID) console.warn('[PredictionWatchdog] TELEGRAM_BOT_TOKEN or TELEGRAM_OWNER_CHAT_ID is not set; stalls are only logged.');
    const watchdog = createPredictionWatchdog({
        minutes: process.env.PREDICTION_STALL_ALERT_MINUTES,
        send: sendOwnerAlert
    });
    setInterval(() => watchdog.check(), 60000).unref();
    return watchdog;
})();
const SITE_SERVE_WEB = process.env.SITE_SERVE_WEB === 'true';
if (SITE_SERVE_WEB && !SITE_PUBLIC_MODE) throw new Error('SITE_SERVE_WEB requires SITE_PUBLIC_MODE=true.');
const PORT = Number.parseInt(process.env.PORT || '3001', 10) || 3001;
const PREDICTION_INGEST_URL = process.env.PREDICTION_INGEST_URL || '';
const PREDICTION_INGEST_SECRET = process.env.PREDICTION_INGEST_SECRET || '';
if (SITE_PUBLIC_MODE && Buffer.byteLength(PREDICTION_INGEST_SECRET) < 32) {
    throw new Error('PREDICTION_INGEST_SECRET must be at least 32 bytes in public mode.');
}
if (!SITE_PUBLIC_MODE && PREDICTION_INGEST_URL && Buffer.byteLength(PREDICTION_INGEST_SECRET) < 32) {
    throw new Error('PREDICTION_INGEST_SECRET must be at least 32 bytes when prediction publishing is enabled.');
}
if (!SITE_PUBLIC_MODE && PREDICTION_INGEST_URL) {
    const ingestUrl = new URL(PREDICTION_INGEST_URL);
    if (ingestUrl.protocol !== 'https:' || ingestUrl.username || ingestUrl.password || ingestUrl.search || ingestUrl.hash) {
        throw new Error('PREDICTION_INGEST_URL must be an HTTPS URL without credentials, query, or fragment.');
    }
}
// Follow best against luck (best-against-luck.js): the worker reads the website's history, the same
// one the Statistics Analysis page uses, from the website it publishes to (or BEST_LUCK_SITE_URL).
const BEST_LUCK_SITE_URL = process.env.BEST_LUCK_SITE_URL
    || (PREDICTION_INGEST_URL ? PREDICTION_INGEST_URL.replace(/\/internal\/prediction-snapshot\/?$/, '/') : '');
const bestLuckFeed = !SITE_PUBLIC_MODE && BEST_LUCK_SITE_URL
    ? bestAgainstLuck.createFeed({ origin: BEST_LUCK_SITE_URL, log: message => console.warn(message) }) : null;
// Each rule's worst losing streak, for the overlay's rule tags. The website keeps the draw records, so the
// worker reads it from there at most once a minute; the last answer is kept if a read fails.
const ruleWorst = (() => {
    let value = null, lastTry = 0, inFlight = false;
    return { current() {
        if (!SITE_PUBLIC_MODE && BEST_LUCK_SITE_URL && !inFlight && Date.now() - lastTry > 60000) {
            lastTry = Date.now(); inFlight = true;
            bestAgainstLuck.getJson(BEST_LUCK_SITE_URL, '/public-rule-worst')
                .then(body => { if (body && typeof body === 'object') value = body; })
                .catch(error => console.warn(`[RuleTags] Could not read the worst losing streaks: ${error.message}`))
                .finally(() => { inFlight = false; });
        }
        return value;
    } };
})();
// The last days of saved results, for testing a plan (plan-test.js). Read when a plan is tested and kept for ten
// minutes. Null when the website does not answer in time: the page then says the plan could not be tested.
const olderDraws = (() => {
    let value = null, at = 0, inFlight = null;
    // After midnight the log here starts again, so the saved draws must reach up to where it begins.
    const joined = () => {
        const first = predictionLog.reduce((least, record) => record?.result ? Math.min(least, Number(record.drawId)) : least, Infinity);
        return first === Infinity || Number(value.at(-1)?.drawId) >= first - 1;
    };
    return { latest() { this.read().catch(() => {}); return value && joined() ? value : null; }, async read() {
        if (!BEST_LUCK_SITE_URL || (value && Date.now() - at < 600000 && joined())) return value;
        inFlight ||= bestAgainstLuck.getJson(BEST_LUCK_SITE_URL, '/public-time-history?days=15')
            .then(body => { value = savedRecords(body, 15).sort((a, b) => Number(a.drawId) - Number(b.drawId)); at = Date.now(); })
            .catch(error => console.warn(`[PlanTest] Could not read the older draws: ${error.message}`))
            .finally(() => { inFlight = null; });
        let timer;
        await Promise.race([inFlight, new Promise(resolve => { timer = setTimeout(resolve, 6000); })]);
        clearTimeout(timer);
        return value;
    } };
})();
const SITE_ALLOWED_ORIGINS = new Set((process.env.SITE_ALLOWED_ORIGINS || (SITE_PUBLIC_MODE ? '' : 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173,https://logigames.bet9ja.com'))
    .split(',').map(origin => origin.trim()).filter(Boolean));
const RESEND_API_KEY = process.env.RESEND_API_KEY || '';
const SITE_EMAIL_FROM = process.env.SITE_EMAIL_FROM || '';
const SITE_PUBLIC_URL = process.env.SITE_PUBLIC_URL || [...SITE_ALLOWED_ORIGINS][0] || 'http://localhost:5173';
const serveWebsite = SITE_SERVE_WEB ? createSiteStaticHandler(path.join(__dirname, 'web', 'dist'), SITE_PUBLIC_URL) : null;
let parsedSitePublicUrl;
try {
    parsedSitePublicUrl = new URL(SITE_PUBLIC_URL);
    if (!['http:', 'https:'].includes(parsedSitePublicUrl.protocol) || parsedSitePublicUrl.username || parsedSitePublicUrl.password
        || parsedSitePublicUrl.pathname !== '/' || parsedSitePublicUrl.search || parsedSitePublicUrl.hash
        || (SITE_PUBLIC_MODE && parsedSitePublicUrl.protocol !== 'https:')) {
        throw new Error();
    }
} catch {
    throw new Error('SITE_PUBLIC_URL must be an HTTPS site origin in public mode.');
}
siteDb.prepare('DELETE FROM site_email_verifications WHERE expires_at <= ?').run(Date.now());
if (SITE_PUBLIC_MODE && SITE_ALLOWED_ORIGINS.size === 0) {
    throw new Error('SITE_ALLOWED_ORIGINS must contain the deployed website origin when SITE_PUBLIC_MODE=true.');
}
const PUBLIC_SITE_ROUTES = new Set([
    'GET /account/automation', 'POST /account/automation/link', 'POST /account/automation/command', 'POST /account/automation/key',
    'GET /account/virtual-automation', 'POST /account/virtual-automation/link', 'POST /account/virtual-automation/command', 'POST /account/virtual-automation/unlink', 'POST /account/virtual-automation/key',
    'GET /admin/virtual-licences', 'POST /admin/virtual-licence', 'GET /admin/virtual-monitor', 'POST /admin/virtual-monitor-command',
    'GET /public-suggestions-status', 'GET /public-suggestions', 'GET /public-safest-plans', 'GET /public-videos', 'POST /admin/videos',
    'GET /admin/stay-statistics', 'GET /admin/logic-statistics', 'GET /admin/daily-losing-streaks', 'GET /admin/live-logic', 'POST /admin/live-logic', 'GET /public-daily-streaks', 'GET /public-streak-averages', 'GET /public-streak-warnings', 'GET /public-history', 'GET /public-color-counts', 'GET /public-total-color', 'GET /public-betzero-learning', 'GET /public-learning', 'GET /public-time-history', 'GET /public-loss-review', 'GET /public-rule-worst', 'GET /public-current-prediction', 'GET /public-optimizer', 'GET /public-record', 'GET /public-clock',
    'POST /internal/prediction-snapshot', 'POST /internal/virtual-football-snapshot',
    'POST /auth/forgot-password', 'POST /auth/reset-password', 'POST /public-contact', 'GET /admin/messages', 'POST /admin/messages',
    'POST /auth/signup', 'POST /auth/login', 'GET /auth/me', 'POST /auth/logout',
    'GET /auth/verification-status', 'POST /auth/verify-email', 'POST /auth/resend-verification',
    'POST /account/plan-reminders', 'GET /admin/plan-reminders', 'POST /admin/plan-reminders',
    'GET /account/stake-plans', 'POST /account/stake-plan', 'GET /account/analysis',
    'GET /account/journal', 'POST /account/journal', 'POST /account/journal/delete', 'POST /account/journal/clear',
    'GET /account/assistant', 'POST /account/assistant', 'GET /account/assistant/tip', 'GET /account/loss-runs', 'GET /admin/assistant', 'POST /admin/assistant',
    'GET /admin/security', 'POST /admin/security', 'POST /admin/session', 'GET /admin/users', 'GET /admin/automation-overview', 'POST /admin/automation-pause', 'POST /admin/approve', 'POST /admin/delete-user', 'POST /admin/reset-market-stats',
    'GET /public-football-combinations', 'POST /admin/football-combinations/delete', 'GET /public-football', 'GET /public-basketball', 'GET /public-basketball-combinations', 'POST /admin/basketball-combinations/delete', 'GET /public-crest', 'GET /public-virtual-football', 'GET /public-virtual-football-history', 'GET /admin/football', 'GET /admin/rule-periods', 'GET /admin/preview', 'POST /admin/preview', 'POST /admin/logout', 'POST /admin/reset-history-streaks'
]);

function isAllowedApiOrigin(origin) {
    return SITE_ALLOWED_ORIGINS.has(origin)
        || (!SITE_PUBLIC_MODE && /^chrome-extension:\/\/[a-p]{32}$/.test(origin));
}

function saveSiteUser(user) {
    saveSiteUserStatement.run(user.email, JSON.stringify(user));
}
function getSiteUser(email) {
    const row = getSiteUserStatement.get(email);
    return row ? JSON.parse(row.user_json) : null;
}
function getSiteUsers() {
    return listSiteUsersStatement.all().map(row => JSON.parse(row.user_json));
}
const siteEmail = createSiteEmail(siteDb, { apiKey: RESEND_API_KEY, from: SITE_EMAIL_FROM, publicUrl: SITE_PUBLIC_URL });
const automationReports = createAutomationReports(siteDb, automationBridge, getSiteUser, siteEmail);
const planReminders = createPlanReminders(siteDb, { users: getSiteUsers, getUser: getSiteUser, licences: () => virtualAutomation.licences(), email: siteEmail,
    settings: { get: key => getSiteSettingStatement.get(key)?.setting_value, set: (key, value) => setSiteSettingStatement.run(key, value) } });
// Large JSON responses are gzipped when the browser accepts it:
// about ten times smaller, so slow connections finish before the page's refresh timeout.
function sendJson(res, status, data) {
    const body = JSON.stringify(data);
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Accept-Encoding' };
    if (body.length >= 8192 && /gzip/.test(String(res.req?.headers?.['accept-encoding'] || ''))) {
        const zipped = require('node:zlib').gzipSync(body, { level: 6 });
        res.writeHead(status, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': zipped.length });
        return res.end(zipped);
    }
    res.writeHead(status, headers);
    res.end(body);
}
function readRequestJson(req) {
    return new Promise((resolve, reject) => {
        let body = '';
        req.on('data', chunk => { body += chunk; if (body.length > 16384) req.destroy(); });
        req.on('end', () => { try { resolve(JSON.parse(body || '{}')); } catch (error) { reject(error); } });
        req.on('error', reject);
    });
}
function readRequestText(req, maxBytes) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let totalBytes = 0;
        let tooLarge = false;
        req.on('data', chunk => {
            totalBytes += chunk.length;
            if (totalBytes > maxBytes) {
                tooLarge = true;
                req.destroy();
                reject(new Error('Request body too large.'));
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            if (!tooLarge) resolve(Buffer.concat(chunks).toString('utf8'));
        });
        req.on('error', error => { if (!tooLarge) reject(error); });
    });
}
function sessionToken(req) {
    const cookies = String(req.headers.cookie || '').split(';');
    const sessionCookie = cookies.find(cookie => cookie.trim().startsWith('balls49_session='));
    if (sessionCookie) {
        try { return decodeURIComponent(sessionCookie.trim().slice('balls49_session='.length)); }
        catch { return ''; }
    }
    // Bearer compatibility is restricted to local development; public sessions stay HttpOnly.
    if (!SITE_PUBLIC_MODE) return /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '')?.[1] || '';
    return '';
}
function siteSession(req) {
    const token = sessionToken(req);
    const session = token && siteSessions.get(token);
    if (!session || session.expiresAt <= Date.now()) return null;
    if (session.admin && session.ownerVersion !== ownerSecurity.version()) return null;
    if (!session.admin) {
        const user = getSiteUser(session.email);
        if (!user || user.emailVerified === false) return null;
    }
    return session;
}
function setSessionCookie(res, token, maxAgeSeconds) {
    const attributes = [
        `balls49_session=${encodeURIComponent(token)}`,
        'Path=/', 'HttpOnly', `SameSite=${SITE_PUBLIC_MODE ? 'None' : 'Lax'}`, `Max-Age=${maxAgeSeconds}`
    ];
    if (SITE_PUBLIC_MODE || process.env.NODE_ENV === 'production' || process.env.SESSION_COOKIE_SECURE === 'true') attributes.push('Secure');
    res.setHeader('Set-Cookie', attributes.join('; '));
}
function clearSessionCookie(res) {
    const attributes = ['balls49_session=', 'Path=/', 'HttpOnly', `SameSite=${SITE_PUBLIC_MODE ? 'None' : 'Lax'}`, 'Max-Age=0'];
    if (SITE_PUBLIC_MODE || process.env.NODE_ENV === 'production' || process.env.SESSION_COOKIE_SECURE === 'true') attributes.push('Secure');
    res.setHeader('Set-Cookie', attributes.join('; '));
}
function allowSiteAuthAttempt(req, res, rules) {
    const now = Date.now();
    const ip = require('./request-security').clientAddress(req);
    const keys = rules.map(rule => ({ ...rule, key: `${rule.scope}:${rule.identity || ip}` }));
    if (siteAuthRateLimits.size + keys.filter(rule => !siteAuthRateLimits.has(rule.key)).length > 10000) {
        for (const [key, bucket] of siteAuthRateLimits) {
            if (bucket.resetAt <= now) siteAuthRateLimits.delete(key);
        }
        if (siteAuthRateLimits.size + keys.filter(rule => !siteAuthRateLimits.has(rule.key)).length > 10000) {
            sendJson(res, 503, { error: 'Authentication is temporarily busy. Please try again shortly.' });
            return false;
        }
    }
    let retryAfter = 0;
    for (const rule of keys) {
        const bucket = siteAuthRateLimits.get(rule.key);
        if (bucket && bucket.resetAt > now && bucket.count >= rule.limit) {
            retryAfter = Math.max(retryAfter, Math.ceil((bucket.resetAt - now) / 1000));
        }
    }
    if (retryAfter) {
        res.setHeader('Retry-After', String(retryAfter));
        sendJson(res, 429, { error: 'Too many attempts. Please wait before trying again.' });
        return false;
    }
    for (const rule of keys) {
        const bucket = siteAuthRateLimits.get(rule.key);
        if (!bucket || bucket.resetAt <= now) {
            siteAuthRateLimits.set(rule.key, { count: 1, resetAt: now + rule.windowMs });
        } else {
            bucket.count += 1;
        }
    }
    if (siteAuthRateLimits.size > 5000) {
        for (const [key, bucket] of siteAuthRateLimits) {
            if (bucket.resetAt <= now) siteAuthRateLimits.delete(key);
        }
    }
    return true;
}
// The connected tools a member has been given (now or before), so the site shows links only to them.
const memberToolRows = {
    betting: siteDb.prepare('SELECT 1 FROM site_automation_links WHERE account = ?'),
    virtual: siteDb.prepare('SELECT 1 FROM site_virtual_licences WHERE account = ? UNION SELECT 1 FROM site_virtual_automation_links WHERE account = ?')
};
function memberTools(email, user) {
    return {
        betting: Boolean(user?.extensionExpiresAt || memberToolRows.betting.get(email)),
        virtual: Boolean(memberToolRows.virtual.get(email, email))
    };
}
function publicAccount(session) {
    if (!session || session.admin) return null;
    const user = getSiteUser(session.email);
    const plan = user?.expiresAt > Date.now() ? user.plan : { tier: 'trial', games: [], expiresAt: null, telegram: false };
    return {
        email: session.email, name: user?.name || '',
        expiresAt: Number(user?.expiresAt) || null,
        approvalStatus: user?.expiresAt > Date.now() ? 'approved' : user?.expiresAt > 0 ? 'expired' : 'pending',
        extensionExpiresAt: user?.extensionExpiresAt || null,
        endingSoon: planReminders.ending(user).map(item => ({ ...item, when: endsWhen(item.endsAt) })),
        planReminders: user?.planReminders !== false,
        tools: memberTools(session.email, user),
        plan
    };
}
// Every market's published pick for a live prediction (the bot's in-memory prediction object).
function publicLivePicks(live) {
    return {
        betzero: live.betzeroStatus === 'ACTIVE' && Array.isArray(live.unlikely4)
            ? live.unlikely4.map(item => Number(item.number)).filter(number => Number.isInteger(number) && number >= 1 && number <= 49)
            : [],
        bet49: bet49Numbers(live.bet49Pick),
        betzeroSingle: betzeroSingle.pick(live.betzeroSinglePick),
        rainbow: live.rainbowStatus === 'ACTIVE' ? live.topColor?.name || 'SKIP' : 'SKIP',
        ...(live.rainbowStatus !== 'ACTIVE' && live.rainbowSkip49 === true && { rainbowSkip: '49' }),   // why it skips
        totalColor: {
            status: live.totalColorPred?.status === 'ACTIVE' ? 'ACTIVE' : 'SKIP',
            topColors: Array.isArray(live.totalColorPred?.topColors) ? live.totalColorPred.topColors : [],
            noWinColor: live.totalColorPred?.noWinColor || null
        },
        totalColor1: {
            status: live.totalColor1Pred?.status === 'ACTIVE' ? 'ACTIVE' : 'SKIP',
            top1: Array.isArray(live.totalColor1Pred?.top1) ? live.totalColor1Pred.top1 : []
        },
        hilo: live.hiloStatus === 'ACTIVE' ? live.sumRange || 'SKIP' : 'SKIP'
    };
}
// Whether any game has a pick in a live prediction (false: every game says SKIP).
function hasAnyPick(live) {
    if (!live) return false;
    const p = publicLivePicks(live);
    return p.betzero.length > 0 || p.bet49.length > 0 || Number.isInteger(p.betzeroSingle) || p.rainbow !== 'SKIP'
        || p.totalColor.status === 'ACTIVE' || p.totalColor1.status === 'ACTIVE' || p.hilo !== 'SKIP';
}
// Markets whose live picks this signed-in session may see: the owner and Elite get all; Premium gets
// its chosen games (BetZero Single comes with Bet49, as on the predictions page).
const ASSISTANT_MARKETS = ['betzero', 'bet49', 'betzeroSingle', 'rainbow', 'totalColor', 'totalColor1', 'hilo'];
function assistantPlanMarkets(session) {
    if (session?.admin) return ASSISTANT_MARKETS;
    const plan = publicAccount(session)?.plan;
    if (plan?.tier === 'elite') return ASSISTANT_MARKETS;
    if (plan?.tier !== 'premium') return [];
    const games = Array.isArray(plan.games) ? plan.games : [];
    return ASSISTANT_MARKETS.filter(m => games.includes(m) || (m === 'betzeroSingle' && games.includes('bet49')));
}
// The draw being played now, for the assistant: for each market in the member's plan, the pick in
// plain words and the assistant's own PLAY / WAIT call (from assistant-insights, not AI Optimize).
// Nothing live for markets outside the plan. markets: the markets to include.
// The games the member picked in the chat: a list, or one comma-separated string. Empty = all games.
// 'vfootball' is Virtual Football: its own picks and record, not a Balls49 market.
const VFOOTBALL = 'vfootball';
// The Virtual Football markets the member picked in the chat (win, over, ...); empty = all.
function footballFocus(value) {
    const wanted = (Array.isArray(value) ? value : String(value || '').split(',')).map(v => String(v).trim());
    return virtualFootball.MARKETS.filter(market => wanted.includes(market));
}
const FOOTBALL_NAMES = { win: 'Win', over: 'Over 1.5', over25: 'Over 2.5', under: 'Under 1.5', gg: 'GG', ng: 'NG' };
// The football part of an auto tip: the open round's picks for the member's markets and their record.
function footballTip(markets) {
    try {
        const facts = virtualFootball.assistantFacts(Date.now(), markets);
        if (facts.feed !== 'live' || !facts.round) return null;
        return { round: facts.round.id, week: facts.round.week, markets: markets.map(m => FOOTBALL_NAMES[m]), picks: facts.picks,
            record: Object.fromEntries(Object.entries(facts.record).map(([name, r]) => [name, { rounds: r.rounds, winRate: r.winRate, now: r.currentLosingRun, worst: r.worstLosingRun }])) };
    } catch (error) { console.warn('[assistant] football tip:', error.message); return null; }
}
function assistantFocus(value) {
    // In the order the member sent them (the chat's button order), each game once.
    const wanted = (Array.isArray(value) ? value : String(value || '').split(',')).map(v => String(v).trim());
    return [...new Set(wanted)].filter(market => ASSISTANT_MARKETS.includes(market) || market === VFOOTBALL);
}
function savedTips(drawId) {
    return tipFollow.clean(predictionLog.find(record => String(record?.drawId) === String(drawId))?.tip);
}
// A member's automation as the chat's tip card needs it: running, Follow the auto tip mode and
// enabled games. Asked of the worker at most every 30 seconds per member.
const assistantAutomationCache = new Map();
async function assistantAutomation(account) {
    const hit = assistantAutomationCache.get(account);
    if (hit && Date.now() - hit.at < 30000) return hit.value;
    let value = null;
    try {
        const status = await Promise.race([automationBridge.status(account), new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000))]);
        const control = status?.linked ? status.control : null;
        // A suggested plan in use bets by its own rules, not by the tip.
        if (control) value = { running: control.running === true && !(control.suggestionStrategy && !control.suggestionStrategy.needsReview), warningPause: control.settings?.warningPause === true, mode: tipFollow.normalizeMode(control.settings?.tipFollow), enabled: control.settings?.enabledGames || {}, stakes: control.settings?.stakes || {},
            pause: control.settings?.tipPause === true, logicPlay: control.settings?.logicPlay || {}, winFollow: winFollow.normalize(control.settings?.winFollow), lossFollow: winFollow.normalizeLosses(control.settings?.lossFollow) };
    } catch { /* not linked or worker unavailable */ }
    assistantAutomationCache.delete(account);
    assistantAutomationCache.set(account, { at: Date.now(), value });
    if (assistantAutomationCache.size > 1000) assistantAutomationCache.delete(assistantAutomationCache.keys().next().value);
    return value;
}
const aiAssistantPick = (market, pick) => require('./ai-assistant').pickParts(market, pick);
function assistantLiveDraw(session, insights, markets = ASSISTANT_MARKETS) {
    const clockFresh = publicClock.observedAt && Date.now() - publicClock.observedAt <= POLL_SEC * 3000;
    const live = lastPrediction?.pred;
    if (!clockFresh || !live || String(lastPrediction.drawId) !== String(publicClock.drawId)) {
        return { status: 'The prediction for the current draw is not out yet. Ask again in a few seconds.' };
    }
    const secondsLeft = Math.max(0, publicClock.timeLeftSeconds - Math.floor((Date.now() - publicClock.observedAt) / 1000));
    const picks = publicLivePicks(live), permitted = assistantPlanMarkets(session);
    const saved = savedTips(lastPrediction.drawId);
    const out = {};
    for (const market of markets) {
        if (!permitted.includes(market)) { out[market] = { in_plan: false }; continue; }
        const play = require('./ai-assistant').playText(market, picks[market]);
        // The call saved with the draw (what Follow the auto tip bets on); worked out here only for older draws.
        const tip = saved?.[market];
        const own = tip ? { call: tip.call, score: tip.score, reasons: tip.call === 'PLAY' ? tip.why : [], against: tip.call === 'WAIT' ? tip.why : [] }
            : insights?.markets?.[market]?.ownCall;
        out[market] = { in_plan: true, play: play || 'No pick for this draw (SKIP)',
            call: play ? own?.call || 'WAIT' : 'WAIT', score: play ? own?.score ?? 0 : null, why: play ? own?.reasons || [] : ['no pick this draw'], against: play ? own?.against || [] : [] };
    }
    return { draw: Number(lastPrediction.drawId), next_draw: Number(lastPrediction.drawId) + 1, seconds_left: secondsLeft, markets: out };
}
function latestSettledPredictionDrawId() {
    return predictionLog.reduce((latestId, record) => {
        const drawId = Number(record?.drawId);
        return record?.result && typeof record.result === 'object' && Number.isSafeInteger(drawId)
            ? Math.max(latestId, drawId)
            : latestId;
    }, 0);
}
function reconcilePredictionStakePlans(user) {
    const plans = user.predictionStakePlans && typeof user.predictionStakePlans === 'object'
        ? user.predictionStakePlans
        : {};
    let changed = false;
    for (const market of siteMarkets) {
        const plan = plans[market];
        if (!plan || plan.locked !== true || !Number.isSafeInteger(plan.step) || !Number.isFinite(Number(plan.baseAmount))) continue;
        const lastProcessedDrawId = Number(plan.lastProcessedDrawId) || 0;
        const settledPredictions = predictionLog
            .filter(record => record?.result && typeof record.result === 'object'
                && Number.isSafeInteger(Number(record.drawId))
                && Number(record.drawId) > lastProcessedDrawId
                && ['WIN', 'LOSS', 'SKIP'].includes(record.result[market]))
            .sort((left, right) => Number(left.drawId) - Number(right.drawId));
        for (const record of settledPredictions) {
            const outcome = record.result[market];
            if (outcome === 'WIN') plan.step = 1;
            else if (outcome === 'LOSS') plan.step = Math.min(Number.MAX_SAFE_INTEGER, plan.step + 1);
            plan.lastProcessedDrawId = String(record.drawId);
            changed = true;
        }
    }
    if (changed || !user.predictionStakePlans) {
        user.predictionStakePlans = plans;
        saveSiteUser(user);
    }
    return plans;
}
let globalTracker = { 
    u4: { step: 1 },
    bet49: { step: 1, target: null, targetSinceDrawId: null },
    color: { step: 1 },
    sum: { step: 1 },
    totalColor: { step: 1 },
    totalColor2: { step: 1 },
    totalColor1: { step: 1 },
    unified: { step: 1 }
};
const SNIPER_SETTING_MARKETS = ['betzero', 'bet49', 'rainbow', 'hilo', 'totalColor', 'totalColor1'];
const SNIPER_TRACKERS = ['u4', 'bet49', 'color', 'sum', 'totalColor', 'totalColor1'];
const TRACKER_TO_SNIPER_MARKET = { u4: 'betzero', bet49: 'bet49', color: 'rainbow', sum: 'hilo', totalColor: 'totalColor', totalColor2: 'totalColor2', totalColor1: 'totalColor1', unified: 'unified' };
const makeDefaultSniperSettings = () => Object.fromEntries(SNIPER_SETTING_MARKETS.map(market => [market, { enabled: false, step: 0, resetLosses: 0 }]));
const makeDefaultSniperState = () => Object.fromEntries(SNIPER_TRACKERS.map(tracker => [tracker, { losses: 0, waitingForTarget: false }]));

function getSniperSettings(config, trackerKey) {
    const market = TRACKER_TO_SNIPER_MARKET[trackerKey];
    // Markets without a sniper control must not inherit legacy global gates.
    if (!market) return { enabled: false, step: 0, resetLosses: 0 };
    const saved = config.sniperSettings?.[market];
    if (saved) return saved;
    if (market === 'bet49') return { enabled: false, step: 0, resetLosses: 0 };
    return { enabled: !!config.sniperMode, step: config.sniperStep || 0, resetLosses: config.sniperResetLosses || 0 };
}

function sniperAllowsEntry(session, trackerKey) {
    const suggested = automationStrategy.allows(session, trackerKey);
    if (suggested !== null) return suggested;
    const settings = getSniperSettings(session.config, trackerKey);
    if (!settings.enabled || settings.step < 1 || settings.resetLosses < 1) return true;

    const currentGlobalStep = globalTracker[trackerKey]?.step || 1;
    const state = session.sniperState[trackerKey] || (session.sniperState[trackerKey] = { losses: 0, waitingForTarget: false });
    if (state.waitingForTarget) {
        if (currentGlobalStep !== settings.step) return false;
        state.waitingForTarget = false;
    }
    return currentGlobalStep >= settings.step;
}
let lastDrawId = null, predSentForId = null, lastPrediction = null;
let lastGlobalDrawId = null; 
let publicClock = { drawId: null, timeLeftSeconds: null, drawDate: null, observedAt: null };
let globalDefaultStakes = { u4: 0, bet49: 0, color: 0, sum: 0, totalColor: 0, totalColor2: 0, totalColor1: 0 };

const processedDrawIds = new Set();
const userSessions = {};

function getSession(clientId) {
    if (!userSessions[clientId]) {
        userSessions[clientId] = {
            userTracker: { 
                u4: { step: 1 }, 
                bet49: { step: 1 },
                color: { step: 1 }, 
                sum: { step: 1 },
                totalColor: { step: 1 },
                totalColor2: { step: 1 },
                totalColor1: { step: 1 },
                unified: { step: 1 },
                lastPredDrawId: null
            },
            wallets: {
                u4: { name: 'BetZero Wallet', bankroll: 0, odds: 1.65 },
                bet49: { name: 'Bet49 Wallet', bankroll: 0, odds: 7.80 },
                color: { name: 'Rainbow Wallet', bankroll: 0, odds: 1.50 },
                sum: { name: 'High/Low Wallet', bankroll: 0, odds: 2.00, multiplier: 1.40 },
                totalColor: { name: 'TC (3-Way) Wallet', bankroll: 0, odds: 3.8 },
                totalColor2: { name: 'TC (2-Way) Wallet', bankroll: 0, odds: 3.8 },
                totalColor1: { name: 'Winning Color Wallet', bankroll: 0, odds: 3.8 }
            },
            martingaleState: {
                u4: { active: false, localStep: 1, isRollover: false, rolloverStake: 0, inShadowMode: false },
                bet49: { active: false, localStep: 1, isRollover: false, rolloverStake: 0, inShadowMode: false },
                color: { active: false, localStep: 1, isRollover: false, rolloverStake: 0, inShadowMode: false },
                sum: { active: false, localStep: 1, isRollover: false, rolloverStake: 0, lastStandardStake: 0, inShadowMode: false },
                totalColor: { active: false, localStep: 1, isRollover: false, rolloverStake: 0, rolloverStage: 0, inShadowMode: false },
                totalColor2: { active: false, localStep: 1, inShadowMode: false },
                totalColor1: { active: false, localStep: 1, inShadowMode: false }
            },
            masterState: {
                active: false,
                step: 1,
                deficit: 0,
                lastGamePlayed: null,
                lastStake: 0,
                inShadowMode: false
            },
            // Follow best against luck: one shared shortfall across markets (best-against-luck.js).
            bestLuck: bestAgainstLuck.fresh(),
            cooldowns: { u4: 0, bet49: 0, color: 0, sum: 0, totalColor: 0, totalColor2: 0, totalColor1: 0, unified: 0 },
            sniperState: makeDefaultSniperState(),
            config: {
                initialStakes: { u4: 0, bet49: 0, color: 0, sum: 0, totalColor: 0, totalColor2: 0, totalColor1: 0 },
                maxSteps: { u4: 0, bet49: 0, color: 0, sum: 0, totalColor: 0, totalColor2: 0, totalColor1: 0 },
                enabledGames: { u4: false, bet49: false, color: false, sum: false, totalColor: false, totalColor2: false, totalColor1: false },
                takeProfit: 0, stopLoss: 0,
                schedule: { stopTime: '', active: false },
                step1Only: false, flatBetting: false,
                sniperMode: false, sniperStep: 0, sniperResetLosses: 0,
                sniperSettings: makeDefaultSniperSettings(),
                summaryModelMarkets: makeDefaultSummaryModelMarkets(),
                summaryModelTargets: normalizeSummaryModelTargets(),
                strategyFilters: { u4: 'follow', color: 'follow' },
                dynamicStakePercent: 0, cbMaxLosses: 0, cbCooldown: 0,
                dailyLossLimit: false,
                optimizerGate: predictionOptimizer.normalizeGate(),
                optimizerLossPlay: predictionOptimizer.normalizeLossPlay(),
                tipFollow: 'off',
                tipPause: false, warningPause: false,
                winFollow: winFollow.normalize(),
                lossFollow: winFollow.normalizeLosses(),
                logicFilter: {},
                logicPlay: null,
                unifiedMode: false,
                bzRbRollover: false,
                hiloRollover: false,
                tc3Rollover: false,
                tc3RolloverTarget: 3,
                shadowMode: false,
                weightedStaking: false,
                followBestLuck: false,
                hiloMultiplier: 2.0,
                telegramChatId: null
            },
            stats: {
                startTime: Date.now(),
                betsPlaced: 0, wins: 0, losses: 0,
                currentWinStreak: 0, maxWinStreak: 0,
                currentLossStreak: 0, maxLossStreak: 0,
                totalReturned: 0, lastResult: null, lastStake: 0, lastOdds: 1.65,
                isHalted: false, haltReason: "",
                liveAccountBalance: 0,
                virtualBalance: 0,
                initialVirtualBalance: null
            },
            pendingBetPayload: null,
            betExecutionClaim: null,
            lastBetDrawId: null,
            lastBetDetails: null,
            balanceVerification: {
                pendingWinSync: false,
                balanceBeforeWin: 0,
                skippedDraw: null,
                refreshClicked: false
            },
            failedBetRecovery: null
        };
        restoreSession(userSessions[clientId], clientId);
    }
    const session = userSessions[clientId];
    session.wallets.totalColor1 ||= { name: 'Winning Color Wallet', bankroll: 0, odds: 3.8 };
    session.martingaleState.totalColor1 ||= { active: false, localStep: 1, inShadowMode: false };
    // The multi-number Bet49 recovery is gone; a saved one continues as the single-number cycle.
    if (session.martingaleState.bet49?.cycleTarget !== undefined) {
        delete session.martingaleState.bet49.cycleTarget;
        session.martingaleState.bet49.cycleMode = Bet49Staking.mode(session.martingaleState.bet49.cycleMode || session.config.bet49ProfitMode);
    }
    session.userTracker.totalColor1 ||= { step: 1 };
    session.config.initialStakes.totalColor1 ??= 0;
    session.config.maxSteps.totalColor1 ??= 0;
    session.config.enabledGames.totalColor1 ??= false;
    session.config.tc1ProfitMode = TC1Staking.mode(session.config.tc1ProfitMode);
    session.config.bet49ProfitMode = Bet49Staking.mode(session.config.bet49ProfitMode);
    return session;
}

function syncSessionFromParams(session, params) {
    const u4Stake = params.get('u4Stake');
    const colorStake = params.get('colorStake');
    const sumStake = params.get('sumStake');
    const tcStake = params.get('tcStake');
    const tc2Stake = params.get('tc2Stake');
    const tc1Stake = params.get('tc1Stake');
    if (u4Stake !== null) session.config.initialStakes.u4 = parseInt(u4Stake, 10) || 0;
    if (colorStake !== null) session.config.initialStakes.color = parseInt(colorStake, 10) || 0;
    if (sumStake !== null) session.config.initialStakes.sum = parseInt(sumStake, 10) || 0;
    if (tcStake !== null) session.config.initialStakes.totalColor = parseInt(tcStake, 10) || 0;
    if (tc2Stake !== null) session.config.initialStakes.totalColor2 = parseInt(tc2Stake, 10) || 0;
    if (tc1Stake !== null) session.config.initialStakes.totalColor1 = parseInt(tc1Stake, 10) || 0;
}

function isTimeUp(schedule) {
    if (!schedule || !schedule.active || !schedule.stopTime) return false;
    const now = new Date();
    const currentMins = now.getHours() * 60 + now.getMinutes();
    const [tH, tM] = schedule.stopTime.split(':').map(Number);
    return currentMins >= (tH * 60 + tM);
}

const DAILY_PENDING_FILE = path.join(__dirname, 'daily_pending_settlements.json');
const FOLLOW_TAIL_FILE = path.join(__dirname, 'follow_tail.json');
const PREDICTIONS_FILE = path.join(__dirname, 'predictions.json');
const LAST_PRED_FILE = path.join(__dirname, 'last_prediction.json');
// Each market's rule and its losing runs of the last 100 draws (adaptive-rules.js); survives restarts and midnight.
const ADAPTIVE_RULES_FILE = path.join(__dirname, 'adaptive_rules.json');
const LIVE_LOGIC_FILE = path.join(__dirname, 'live_logic.json');
// The last 2,000 draws, kept through Nigeria midnight for BetZero's Fast and Slow rules (stay-statistics.js).
const DRAW_ARCHIVE_FILE = path.join(__dirname, 'draw_archive.json');
// Fast and Slow's picks for every draw and their results, for the owner page (stay-statistics.js track()).
const STAY_TRACKER_FILE = path.join(__dirname, 'stay_tracker.json');
// Every logic's pick for every draw and its results (logic-tracker.js).
const LOGIC_TRACKER_FILE = path.join(__dirname, 'logic_tracker.json');
const TELEGRAM_PREDICTION_OUTBOX_FILE = path.join(__dirname, 'telegram_prediction_outbox.json');
const STREAKS_FILE = path.join(__dirname, 'streaks.json');
const WIN_STEPS_FILE = path.join(__dirname, 'win_steps.json');
const ML_STREAKS_FILE = path.join(__dirname, 'ml_streaks.json');
const ML_RETRAIN_FILE = path.join(__dirname, 'ml_retraining_model.json');
const ML_RETRAINER_SCRIPT = path.join(__dirname, 'ml_retrainer.py');

let modelRefreshMarkers = { 10: 0, 50: 0, 100: 0 };

function loadJSON(file, fallback) {
    let contents;
    try {
        contents = fs.readFileSync(file, 'utf8');
    } catch (error) {
        if (error.code === 'ENOENT') return fallback;
        const message = `[Persistence] Failed to read JSON file "${file}": ${error.message || error}`;
        console.error(message);
        throw new Error(message);
    }

    try {
        return retiredMarkets.restoreRanking(JSON.parse(contents));
    } catch (error) {
        if (path.resolve(file) === path.resolve(STREAKS_FILE) && contents.trim() === '') {
            const rebuilt = rebuildStreaksFromPredictionHistory();
            saveJSON(file, rebuilt);
            console.warn(`[Persistence] Rebuilt empty streak history from ${predictionLog.length} saved prediction records.`);
            return rebuilt;
        }
        const message = `[Persistence] Failed to parse JSON file "${file}": ${error.message || error}`;
        console.error(message);
        throw new Error(message);
    }
}

function saveJSON(file, data) {
    let serialized;
    try {
        serialized = JSON.stringify(retiredMarkets.clean(data), null, 2);
        if (serialized === undefined) throw new TypeError('JSON serialization returned no data.');
    } catch (error) {
        const message = `[Persistence] Failed to serialize JSON for "${file}": ${error.message || error}`;
        console.error(message);
        throw new Error(message);
    }
    writeFileAtomically(file, serialized);
}

// The full history is large; only records that can still change are re-serialized (history-writer.js).
const predictionHistoryWriter = require('./history-writer').createHistoryWriter();
function savePredictionLog(log) {
    let serialized;
    try {
        serialized = predictionHistoryWriter.render(log);
    } catch (error) {
        const message = `[Persistence] Failed to serialize JSON for "${PREDICTIONS_FILE}": ${error.message || error}`;
        console.error(message);
        throw new Error(message);
    }
    writeFileAtomically(PREDICTIONS_FILE, serialized);
}

function writeFileAtomically(file, serialized) {
    const temporaryFile = `${file}.${process.pid}.tmp`;
    try {
        fs.writeFileSync(temporaryFile, serialized);
        fs.renameSync(temporaryFile, file);
    } catch (error) {
        try {
            fs.unlinkSync(temporaryFile);
        } catch (cleanupError) {
            if (cleanupError.code !== 'ENOENT') {
                console.error(`[Persistence] Could not remove temporary file "${temporaryFile}": ${cleanupError.message || cleanupError}`);
            }
        }
        const message = `[Persistence] Failed to write JSON file "${file}": ${error.message || error}`;
        console.error(message);
        throw new Error(message);
    }
}

let telegramPredictionOutbox = loadJSON(TELEGRAM_PREDICTION_OUTBOX_FILE, []);
if (!Array.isArray(telegramPredictionOutbox)) {
    throw new Error(`[Persistence] Telegram prediction outbox "${TELEGRAM_PREDICTION_OUTBOX_FILE}" must contain a JSON array; refusing to discard queued predictions.`);
}
let telegramPredictionDeliveryInFlight = false;

const persistedState = SITE_PUBLIC_MODE ? {} : loadJSON(SESSION_STATE_FILE, {});
const persistedSessions = persistedState.sessions || (persistedState.globalTracker ? {} : persistedState);

if (persistedState.globalTracker) {
    for (const key of Object.keys(globalTracker)) {
        if (persistedState.globalTracker[key]) {
            globalTracker[key] = { ...globalTracker[key], ...persistedState.globalTracker[key] };
        }
    }
}
globalTracker.bet49 = {
    step: 1,
    target: null,
    targetSinceDrawId: null,
    ...globalTracker.bet49
};
lastDrawId = persistedState.lastDrawId ?? null;
predSentForId = persistedState.predSentForId ?? null;
lastGlobalDrawId = persistedState.lastGlobalDrawId ?? null;

function snapshotSession(session) {
    return JSON.parse(JSON.stringify({
        automationControl: { controller: automationControl.state(session).controller, revision: automationControl.state(session).revision, resetAt: automationControl.state(session).resetAt || null },
        automationHistory: session.automationHistory || [],
        userTracker: session.userTracker,
        wallets: session.wallets,
        martingaleState: session.martingaleState,
        masterState: session.masterState,
        bestLuck: session.bestLuck || null,
        cooldowns: session.cooldowns,
        sniperState: session.sniperState,
        gapEntryState: session.gapEntryState || {},
        rollover: session.rollover || null,
        ownerHold: session.ownerHold || null,
        balanceHistory: session.balanceHistory || [],
        monitorSession: session.monitorSession || null,
        pastSessions: session.pastSessions || [],
        tradingRun: session.tradingRun || null,
        journalRuns: session.journalRuns || [],
        money: session.money || null,
        config: session.config,
        stats: session.stats,
        lastBetDrawId: session.lastBetDrawId,
        lastBetDetails: session.lastBetDetails,
        betInFlight: betInFlight.snapshot(session),
        balanceVerification: {
            ...session.balanceVerification,
            pendingWinSync: false,
            refreshClicked: false
        }
    }));
}

function persistSessions() {
    const snapshots = {};
    for (const clientId in userSessions) snapshots[clientId] = snapshotSession(userSessions[clientId]);
    saveJSON(SESSION_STATE_FILE, {
        globalTracker,
        lastDrawId,
        predSentForId,
        lastGlobalDrawId,
        sessions: snapshots
    });
}

function restoreSession(session, clientId) {
    const saved = persistedSessions[clientId];
    if (!saved) return;
    session.gapEntryState = saved.gapEntryState || {};
    if (saved.ownerHold && typeof saved.ownerHold === 'object') session.ownerHold = saved.ownerHold;
    if (Array.isArray(saved.balanceHistory)) session.balanceHistory = saved.balanceHistory;
    if (saved.monitorSession && typeof saved.monitorSession === 'object') session.monitorSession = saved.monitorSession;
    if (Array.isArray(saved.pastSessions)) session.pastSessions = saved.pastSessions;
    if (saved.tradingRun && typeof saved.tradingRun === 'object') session.tradingRun = saved.tradingRun;
    if (Array.isArray(saved.journalRuns)) session.journalRuns = saved.journalRuns;
    if (saved.rollover && typeof saved.rollover === 'object') session.rollover = saved.rollover;
    session.automationHistory = Array.isArray(saved.automationHistory) ? saved.automationHistory.slice(0,100) : [];
    session.automationControl = { ...automationControl.state(session), ...saved.automationControl, executorAt: 0, executorToken: "" };

    for (const key of ['userTracker', 'wallets', 'martingaleState', 'masterState', 'cooldowns', 'sniperState', 'config', 'stats', 'balanceVerification']) {
        if (saved[key] && typeof saved[key] === 'object') Object.assign(session[key], saved[key]);
    }
    session.bestLuck = bestAgainstLuck.clean(saved.bestLuck);
    for (const tracker of SNIPER_TRACKERS) {
        const savedState = saved.sniperState?.[tracker];
        session.sniperState[tracker] = {
            losses: Number.isSafeInteger(savedState?.losses) && savedState.losses >= 0 ? savedState.losses : 0,
            waitingForTarget: savedState?.waitingForTarget === true
        };
    }
    if (saved.config && !saved.config.sniperSettings) {
        const legacy = { enabled: !!saved.config.sniperMode, step: saved.config.sniperStep || 0, resetLosses: saved.config.sniperResetLosses || 0 };
        session.config.sniperSettings = Object.fromEntries(SNIPER_SETTING_MARKETS.map(market => [market, market === 'bet49' ? { enabled: false, step: 0, resetLosses: 0 } : { ...legacy }]));
    }
    session.config.summaryModelMarkets = {
        ...makeDefaultSummaryModelMarkets(),
        ...(saved.config?.summaryModelMarkets || {})
    };
    session.config.summaryModelTargets = normalizeSummaryModelTargets(saved.config?.summaryModelTargets);
    session.config.strategyFilters = Object.fromEntries(['u4', 'color'].map(key => [key,
        ['current', 'alternative'].includes(saved.config?.strategyFilters?.[key]) ? saved.config.strategyFilters[key] : 'follow']));
    session.lastBetDrawId = saved.lastBetDrawId || null;
    session.lastBetDetails = saved.lastBetDetails || null;
    betInFlight.restore(session, saved.betInFlight);
    session.failedBetRecovery = null;
    if (saved.money && typeof saved.money === 'object') session.money = saved.money;
    memberMoney.begin(session);
}

if (!SITE_PUBLIC_MODE) {
    setInterval(() => { for (const session of Object.values(userSessions)) automationControl.guard(session); }, 1000);
    setInterval(() => {
        try {
            persistSessions();
        } catch (error) {
            console.error(`[Persistence] Session state was not saved: ${error.message || error}`);
        }
    }, 5000);
    process.on('SIGINT', () => { persistSessions(); process.exit(0); });
    process.on('SIGTERM', () => { persistSessions(); process.exit(0); });
}

function nowISO() { return new Date().toISOString(); }

function getSumRange(s) {
    s = parseInt(s, 10) || 0;
    return s <= 148 ? 'LOW' : s <= 151 ? 'MID' : 'HIGH';
}

function getBallColor(n) {
    if (n === 49) return 'yellow';
    return (n % 3) === 1 ? 'red' : (n % 3) === 2 ? 'blue' : 'green';
}

function getBallEmoji(n) {
    const c = getBallColor(n);
    return c === 'red' ? '🔴' : c === 'blue' ? '🔵' : c === 'green' ? '🟢' : '🟡';
}

let dailyPendingSettlements = SITE_PUBLIC_MODE ? [] : loadJSON(DAILY_PENDING_FILE, []);
// The latest results from before midnight, newest first. The daily reset empties predictionLog, and without
// these a game that Follow losses stopped would forget it and start again inside the same losing run.
let followTail = SITE_PUBLIC_MODE ? [] : loadJSON(FOLLOW_TAIL_FILE, []);
if (!Array.isArray(dailyPendingSettlements)) throw new Error('Invalid daily settlement checkpoint; refusing to discard pending bets.');
let predictionLog = SITE_PUBLIC_MODE ? [] : loadJSON(PREDICTIONS_FILE, []).map(betzeroSingle.enrich);
if (!Array.isArray(predictionLog)) {
    throw new Error(`[Persistence] Prediction history "${PREDICTIONS_FILE}" must contain a JSON array.`);
}
if (!SITE_PUBLIC_MODE) {
    const persisted = loadJSON(LAST_PRED_FILE, null);
    if (persisted && persisted.drawId && persisted.pred) lastPrediction = persisted;

}

if (SITE_PUBLIC_MODE) {
    const feed = getPublicPredictionFeedStatement.get();
    if (feed) {
        try {
            lastPrediction = feed.current_json ? JSON.parse(feed.current_json) : null;
            publicClock = JSON.parse(feed.clock_json);
            predictionLog = listPublicPredictionHistoryStatement.all().map(row => betzeroSingle.enrich(JSON.parse(row.record_json)));
        } catch (error) {
            throw new Error('Stored public prediction feed is invalid; refusing to serve corrupted feed data.');
        }
    }
}

function getBet49HistoricalLossStreaks() {
    const settledRecords = predictionLog
        .filter(record => record.result?.bet49 === 'WIN' || record.result?.bet49 === 'LOSS')
        .slice()
        .sort((left, right) => Number(left.drawId) - Number(right.drawId));
    let current = 0;
    let maximum = 0;
    for (const record of settledRecords) {
        if (record.result.bet49 === 'WIN') {
            current = 0;
        } else {
            current++;
            maximum = Math.max(maximum, current);
        }
    }
    return { current, maximum };
}



if (!SITE_PUBLIC_MODE && !(persistedState.globalTracker && persistedState.globalTracker.bet49)) {
    globalTracker.bet49.step = getBet49HistoricalLossStreaks().current + 1;
}

const lastPublishedHistoryHashes = new Map();
let resultsRecordCache = null;
let optimizerBoardCache = null;     // the AI Optimize scoreboard, rebuilt at most once a minute
let predictionPublishInFlight = false;
let predictionPublishPromise = null;
let lastHistoryReconciliationAt = 0;

function buildPublicFeedHistory() {
    const seenDrawIds = new Set();
    return predictionLog.map(record => ({
        drawId: String(record.drawId ?? ''),
        drawDate: record.drawDate || null,
        timestamp: record.timestamp || null,
        settledAt: record.settledAt || null,
        summaryModel: getRecordSummaryModel(record),
        optimizer: predictionOptimizer.clean(record.optimizer),
        tip: tipFollow.clean(record.tip),
        strategyResults: getStrategyResults(record),
        adaptive: adaptiveRules.cleanRecord(record.adaptive),
        steps: record.steps && typeof record.steps === 'object' ? {
            bet49: safePublicCount(record.steps.bet49)
        } : null,
        predicted: {
            betzero: Array.isArray(record.predicted?.betzero) ? record.predicted.betzero : [],
            bet49: bet49Numbers(record.predicted?.bet49),
            betzeroSingle: betzeroSingle.recordPick(record),
            rainbow: record.predicted?.rainbow || 'SKIP',
            ...(record.predicted?.rainbowSkip === '49' && { rainbowSkip: '49' }),
            totalColor: record.predicted?.totalColor ? {
                status: record.predicted.totalColor.status || 'SKIP',
                topColors: Array.isArray(record.predicted.totalColor.topColors) ? record.predicted.totalColor.topColors : [],
                noWinColor: record.predicted.totalColor.noWinColor || null
            } : null,
            totalColor1: record.predicted?.totalColor1 ? {
                status: record.predicted.totalColor1.status || 'SKIP',
                top1: Array.isArray(record.predicted.totalColor1.top1) ? record.predicted.totalColor1.top1 : []
            } : null,
            hilo: record.predicted?.hilo || 'SKIP'
        },
        result: record.result && typeof record.result === 'object' ? {
            balls: Array.isArray(record.result.balls) ? record.result.balls : [],
            total: record.result.total !== null && record.result.total !== undefined && Number.isFinite(Number(record.result.total))
                ? Number(record.result.total) : null,
            range: record.result.range || null,
            betzero: record.result.betzero || 'SKIP',
            bet49: record.result.bet49 || 'SKIP',
            betzeroSingle: betzeroSingle.outcome(betzeroSingle.recordPick(record), record.result),
            rainbow: record.result.rainbow || 'SKIP',
            totalColor: record.result.totalColor || 'SKIP',
            totalColor1: record.result.totalColor1 || 'SKIP',
            hilo: record.result.hilo || 'SKIP'
        } : null
    })).filter(record => {
        if (!/^[0-9]{1,32}$/.test(record.drawId) || !Number.isSafeInteger(Number(record.drawId))) return false;
        // History is newest-first; preserve the latest entry when old data has duplicate draw IDs.
        if (seenDrawIds.has(record.drawId)) return false;
        seenDrawIds.add(record.drawId);
        return true;
    });
}

const PUBLIC_MARKET_RESULT_KEYS = {
    betzero: 'betzero',
    bet49: 'bet49',
    rainbow: 'rainbow',
    totalColor: 'totalColor',
    totalColor1: 'totalColor1',
    hilo: 'hilo',
    betzeroSingle: 'betzeroSingle'
};

const dailyStreakArchive = createDailyStreakArchive(siteDb, Object.keys(PUBLIC_MARKET_RESULT_KEYS), ['betzeroSingle']);
if (!SITE_PUBLIC_MODE) {
    dailyStreakArchive.recordMany(predictionLog);
    dailyStreakArchive.closeBefore(nigeriaMidnightBoundary());
}

function safePublicCount(value) {
    const count = Number(value);
    return Number.isSafeInteger(count) && count >= 0 ? count : 0;
}

function getMarketStatsResetAt() {
    const raw = getSiteSettingStatement.get('market_stats_reset_at')?.setting_value;
    const value = Number(raw);
    return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function resetMarketStatsTracking() {
    const resetAt = Date.now();
    setSiteSettingStatement.run('market_stats_reset_at', String(resetAt));
    return resetAt;
}

function getDailyHistoryResetAt() {
    return Number(getSiteSettingStatement.get('daily_history_reset_at')?.setting_value) || 0;
}

let colorCountsCache = { at: 0, body: null };
// The draws from before midnight that the "last 100 draws" colour counts still need.
function keptColorDraws() {
    try { return JSON.parse(getSiteSettingStatement.get('color_draws_kept')?.setting_value || '[]'); } catch { return []; }
}

function applyDailyHistoryReset(resetAt) {
    if (!SITE_PUBLIC_MODE) {
        dailyStreakArchive.recordMany(predictionLog);
        dailyStreakArchive.closeBefore(resetAt);
    }
    if (!SITE_PUBLIC_MODE) {
        setSiteSettingStatement.run('daily_reset_pending', String(resetAt));
        for (const clientId of Object.keys(persistedSessions)) getSession(clientId);
        const needed = new Set(Object.values(userSessions).flatMap(session => [
            session.lastBetDrawId, session.betExecutionClaim?.drawId
        ]).filter(Boolean).map(String));
        dailyPendingSettlements = [...new Map([...dailyPendingSettlements,
            ...predictionLog.filter(record => needed.has(String(record.drawId)))
        ].map(record => [String(record.drawId), record])).values()];
        saveJSON(DAILY_PENDING_FILE, dailyPendingSettlements);
        saveJSON(FOLLOW_TAIL_FILE, [...predictionLog, ...followTail].slice(0, 200).map(({ drawId, result }) => ({ drawId, result })));
        saveJSON(PREDICTIONS_FILE, []);
        saveJSON(LAST_PRED_FILE, null);
        telegramPredictionOutbox = [];
        saveJSON(TELEGRAM_PREDICTION_OUTBOX_FILE, []);
        saveJSON(STREAKS_FILE, {});
        saveJSON(WIN_STEPS_FILE, { u4: {}, color: {}, sum: {}, totalColor: {} });
        saveJSON(ML_STREAKS_FILE, Object.fromEntries(['u4', 'color', 'sum', 'totalColor'].map(key => [key, { current: 0, worst: 0, w: 0, l: 0 }])));
        saveJSON(ML_RETRAIN_FILE, { version: 1, updatedAt: null, marketModels: {} });
        modelRefreshMarkers = { 10: 0, 50: 0, 100: 0 };
        globalTracker.bet49.target = null;
        globalTracker.bet49.targetSinceDrawId = null;
        for (const session of Object.values(userSessions)) {
            if (!session.betExecutionClaim) session.pendingBetPayload = null;
        }
        lastPublishedHistoryHashes.clear();
        persistSessions();
    }
    siteDb.exec('BEGIN IMMEDIATE');
    try {
        siteDb.exec('DELETE FROM public_prediction_history; DELETE FROM public_prediction_feed;');
        setSiteSettingStatement.run('color_draws_kept', JSON.stringify(colorCounts.keep(predictionLog, keptColorDraws())));
        setSiteSettingStatement.run('daily_history_reset_at', String(resetAt));
        setSiteSettingStatement.run('daily_reset_checked_boundary', String(resetAt));
        setSiteSettingStatement.run('daily_reset_pending', '0');
        setSiteSettingStatement.run('market_stats_reset_at', String(resetAt));
        setSiteSettingStatement.run('history_streak_cutoff', JSON.stringify({ resetAt, lastDrawId: null }));
        siteDb.exec('COMMIT');
    } catch (error) { siteDb.exec('ROLLBACK'); throw error; }
    followTail = [...predictionLog, ...followTail].slice(0, 200);
    predictionLog = [];
    lastPrediction = null;
    console.log(`[DailyReset] Prediction history cleared for ${new Date(resetAt).toISOString()} (Nigeria midnight).`);
}

function checkDailyHistoryReset() {
    const boundary = nigeriaMidnightBoundary();
    const checked = getSiteSettingStatement.get('daily_reset_checked_boundary');
    // First installation arms the next midnight; it does not erase history immediately.
    if (!checked) {
        setSiteSettingStatement.run('daily_reset_checked_boundary', String(boundary));
        return;
    }
    const pending = Number(getSiteSettingStatement.get('daily_reset_pending')?.setting_value) || 0;
    if (pending || boundary > Number(checked.setting_value)) applyDailyHistoryReset(Math.max(pending, boundary));
}

function getHistoryStreakCutoff() {
    const raw = getSiteSettingStatement.get('history_streak_cutoff')?.setting_value;
    return raw ? JSON.parse(raw) : null;
}

function syncMarketStatsReset(value) {
    const resetAt = Number(value);
    if (Number.isSafeInteger(resetAt) && resetAt > getMarketStatsResetAt() && resetAt <= Date.now() + 60000) {
        setSiteSettingStatement.run('market_stats_reset_at', String(resetAt));
    }
}

function getTrackingStep(market, fallback = 1) {
    const resetAt = getMarketStatsResetAt();
    if (!resetAt) return fallback;
    let losses = 0;
    for (const record of predictionLog) {
        const time = Date.parse(record?.settledAt || record?.timestamp || '');
        if (!Number.isFinite(time) || time <= resetAt) continue;
        const outcome = record.result?.[market];
        if (outcome === 'WIN') break;
        if (outcome === 'LOSS') losses++;
    }
    return losses + 1;
}

function getPublicMarketMaxLosses(records = predictionLog) {
    const runningLosses = Object.fromEntries(Object.keys(PUBLIC_MARKET_RESULT_KEYS).map(market => [market, 0]));
    const maximumLosses = Object.fromEntries(Object.keys(PUBLIC_MARKET_RESULT_KEYS).map(market => [market, 0]));
    const resetAt = getMarketStatsResetAt();

    for (const record of records.slice().reverse()) {
        const recordTime = Date.parse(record?.settledAt || record?.timestamp || '');
        if (resetAt && (!Number.isFinite(recordTime) || recordTime <= resetAt)) continue;
        if (!record?.result || typeof record.result !== 'object') continue;
        for (const [market, resultKey] of Object.entries(PUBLIC_MARKET_RESULT_KEYS)) {
            const outcome = record.result[resultKey];
            if (outcome === 'WIN') {
                runningLosses[market] = 0;
            } else if (outcome === 'LOSS') {
                runningLosses[market] += 1;
                maximumLosses[market] = Math.max(maximumLosses[market], runningLosses[market]);
            }
        }
    }

    return maximumLosses;
}

const longSuggestions = {};
// Every plan, safest first, for the Strategy suggestions page.
const safestPlans = createSafestPlans({ rank: automationStrategy.rank, records: () => predictionLog, revision: () => getSuggestionsRevision(),
    older: () => savedRecords(timeHistory.read({ days: 15 }), 15).sort((a, b) => Number(a.drawId) - Number(b.drawId)) });
function getSuggestionsRevision() {
    const settled = predictionLog.filter(record => record?.result).map(record => [
        record.drawId, record.settledAt, record.result
    ]);
    return crypto.createHash('sha256').update(JSON.stringify([getDailyHistoryResetAt(), settled])).digest('hex');
}

function getPublicMarketCurrentWins(records = predictionLog) {
    const wins = Object.fromEntries(Object.keys(PUBLIC_MARKET_RESULT_KEYS).map(market => [market, 0]));
    const resetAt = getMarketStatsResetAt();
    // Same tracking period and ordering as the shared losing-streak statistics.
    for (const record of records.slice().reverse()) {
        const time = Date.parse(record?.settledAt || record?.timestamp || '');
        if (resetAt && (!Number.isFinite(time) || time <= resetAt)) continue;
        for (const [market, resultKey] of Object.entries(PUBLIC_MARKET_RESULT_KEYS)) {
            const outcome = record?.result?.[resultKey];
            if (outcome === 'WIN') wins[market]++;
            else if (outcome === 'LOSS') wins[market] = 0;
        }
    }
    return wins;
}

function buildPublicMarketStats(currentRecord, records = predictionLog) {
    const currentWins = getPublicMarketCurrentWins(records);
    const maximumLosses = getPublicMarketMaxLosses(records);
    const summaryStats = calculateSummaryLossStats(records, PUBLIC_MARKET_RESULT_KEYS, getMarketStatsResetAt());
    const strategyStats = calculateStrategyStats(records, getMarketStatsResetAt());

    return Object.fromEntries(Object.keys(PUBLIC_MARKET_RESULT_KEYS).map(market => [market, {
        step: getTrackingStep(market, safePublicCount(currentRecord?.steps?.[market])),
        maxLosingStreak: maximumLosses[market],
        currentWinStreak: currentWins[market],
        summaryStats: summaryStats[market],
        strategyStats: strategyStats[market] || null
    }]));
}

function buildPublicFeedCurrent() {
    if (!lastPrediction?.pred || lastPrediction.drawId === undefined || lastPrediction.drawId === null) return null;
    const pred = lastPrediction.pred;
    const currentRecord = predictionLog.find(record => String(record.drawId) === String(lastPrediction.drawId));
    return {
        drawId: String(lastPrediction.drawId),
        marketStatsResetAt: getMarketStatsResetAt(),
        marketStats: buildPublicMarketStats(currentRecord),
        strategies: getStrategyResults(currentRecord || { adaptiveStrategies: pred.adaptiveStrategies }),
        summaryModel: currentRecord ? getRecordSummaryModel(currentRecord) : buildPublicSummaryModel(lastPrediction.summaryModel),
        stayStats: stayBoard(lastPrediction.drawId),   // owner only on the website (/admin/stay-statistics)
        logicStats: logicBoard(lastPrediction),        // owner only on the website (/admin/logic-statistics)
        pred: {
            betzeroStatus: pred.betzeroStatus === 'ACTIVE' && pred.unlikely4.length === 4 ? 'ACTIVE' : 'SKIP',
            unlikely4: Array.isArray(pred.unlikely4) ? pred.unlikely4.map(item => ({ number: Number(item.number) })) : [],
            bet49Pick: bet49Numbers(pred.bet49Pick),
            betzeroSinglePick: betzeroSingle.pick(pred.betzeroSinglePick),
            rainbowStatus: pred.rainbowStatus === 'ACTIVE' ? 'ACTIVE' : 'SKIP',
            rainbowSkip49: pred.rainbowSkip49 === true,
            topColor: pred.topColor?.name ? { name: String(pred.topColor.name) } : null,
            totalColorPred: {
                status: pred.totalColorPred?.status === 'ACTIVE' ? 'ACTIVE' : 'SKIP',
                topColors: Array.isArray(pred.totalColorPred?.topColors) ? pred.totalColorPred.topColors : [],
                noWinColor: pred.totalColorPred?.noWinColor || null
            },
            totalColor1Pred: {
                status: pred.totalColor1Pred?.status === 'ACTIVE' ? 'ACTIVE' : 'SKIP',
                top1: Array.isArray(pred.totalColor1Pred?.top1) ? pred.totalColor1Pred.top1 : []
            },
            hiloStatus: pred.hiloStatus === 'ACTIVE' ? 'ACTIVE' : 'SKIP',
            sumRange: pred.sumRange || 'SKIP'
        }
    };
}

function publishPredictionSnapshot() {
    if (predictionPublishPromise) return predictionPublishPromise;
    predictionPublishPromise = publishPredictionSnapshotOnce().finally(() => { predictionPublishPromise = null; });
    return predictionPublishPromise;
}

async function publishPredictionSnapshotOnce() {
    checkDailyHistoryReset();
    if (SITE_PUBLIC_MODE || !PREDICTION_INGEST_URL || predictionPublishInFlight) return;
    predictionPublishInFlight = true;
    try {
        // Re-send saved records periodically so a restored or replaced website
        // database can recover even when the VPS has not restarted.
        if (Date.now() - lastHistoryReconciliationAt >= 15 * 60 * 1000) {
            lastPublishedHistoryHashes.clear();
            lastHistoryReconciliationAt = Date.now();
        }
        const history = buildPublicFeedHistory();
        const historyUpdates = [];
        const batchHistoryHashes = [];
        for (const record of history) {
            const recordJson = JSON.stringify(record);
            const recordHash = crypto.createHash('sha256').update(recordJson).digest('hex');
            if (lastPublishedHistoryHashes.get(record.drawId) !== recordHash) {
                historyUpdates.push(record);
                batchHistoryHashes.push([record.drawId, recordHash]);
                // Small batches leave room for the current prediction under the
                // receiver's request-size limit. Failed batches remain pending.
                if (historyUpdates.length >= 100) break;
            }
        }
        const timestamp = String(Date.now());
        const snapshot = {
            version: 1,
            snapshotAt: Number(timestamp),
            dailyHistoryResetAt: getDailyHistoryResetAt(),
            dailyStreaks: dailyStreakArchive.batch(),
            marketStatsResetAt: getMarketStatsResetAt(),
            current: buildPublicFeedCurrent(),
            clock: publicClock,
            historyUpdates
        };
        const body = JSON.stringify(snapshot);
        const signature = crypto.createHmac('sha256', PREDICTION_INGEST_SECRET).update(`${timestamp}.${body}`).digest('hex');
        const url = new URL(PREDICTION_INGEST_URL);
        return await new Promise(resolve => {
            const request = https.request({
                hostname: url.hostname,
                port: url.port || 443,
                path: url.pathname,
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Content-Length': Buffer.byteLength(body),
                    'X-Prediction-Timestamp': timestamp,
                    'X-Prediction-Signature': signature
                }
            }, response => {
                response.setEncoding('utf8');
                let responseBody = '';
                response.on('data', chunk => {
                    if (responseBody.length < 8192) responseBody += chunk.slice(0, 8192 - responseBody.length);
                });
                response.on('end', () => {
                    // Any answer from the website itself means it is up; 5xx is the proxy or a crash.
                    siteWatchdog?.note(response.statusCode < 500);
                    if (response.statusCode >= 200 && response.statusCode < 300) {
                        try { syncMarketStatsReset(JSON.parse(responseBody).marketStatsResetAt); } catch { /* Retry synchronization on the next snapshot. */ }
                        for (const [drawId, recordHash] of batchHistoryHashes) lastPublishedHistoryHashes.set(drawId, recordHash);
                        resolve(true);
                    } else {
                        console.error(`[PredictionFeed] Publish failed (HTTP ${response.statusCode || 'unknown'}): ${responseBody || 'no response body'}`);
                        resolve(false);
                    }
                });
            });
            request.setTimeout(10000, () => request.destroy(new Error('Prediction feed request timed out')));
            request.on('error', error => {
                console.error(`[PredictionFeed] Publish failed (${error.code || 'network error'}).`);
                siteWatchdog?.note(false);
                resolve(false);
            });
            request.end(body);
        });
    } finally {
        predictionPublishInFlight = false;
    }
}

function ensureStreaksFile() { if (!fs.existsSync(STREAKS_FILE)) saveJSON(STREAKS_FILE, {}); }
function ensureWinStepsFile() { if (!fs.existsSync(WIN_STEPS_FILE)) saveJSON(WIN_STEPS_FILE, { u4: {}, color: {}, sum: {}, totalColor: {} }); }
function ensureMLStreaksFile() { if (!fs.existsSync(ML_STREAKS_FILE)) saveJSON(ML_STREAKS_FILE, { u4: { current: 0, worst: 0, w: 0, l: 0 }, color: { current: 0, worst: 0, w: 0, l: 0 }, sum: { current: 0, worst: 0, w: 0, l: 0 }, totalColor: { current: 0, worst: 0, w: 0, l: 0 } }); }

function gameResultKeyForML(key) {
    return {
        u4: 'betzero',
        color: 'rainbow',
        sum: 'hilo',
        totalColor: 'totalColor'
    }[key] || key;
}

function getAdaptiveLongRunCalibration(key, history = predictionLog) {
    const resultKey = gameResultKeyForML(key);
    const windows = [
        { size: 10, weight: 0.50 },
        { size: 50, weight: 0.30 },
        { size: 100, weight: 0.20 }
    ];

    let weightedWindowRate = 0;
    let totalWeight = 0;
    let totalWins = 0;
    let totalRecords = 0;

    windows.forEach(window => {
        const slice = Array.isArray(history) ? history.slice(0, window.size) : [];
        let wins = 0;
        let records = 0;

        slice.forEach(entry => {
            const outcome = entry && entry.result ? entry.result[resultKey] : null;
            if (outcome === 'WIN' || outcome === 'LOSS') {
                records++;
                if (outcome === 'WIN') wins++;
            }
        });

        if (records > 0) {
            const winRate = wins / records;
            const reliability = Math.min(1, records / Math.max(1, window.size));
            weightedWindowRate += (winRate - 0.50) * window.weight * reliability;
            totalWeight += window.weight;
            totalWins += wins;
            totalRecords += records;
        }
    });

    let calibrationBias = 0;
    if (totalWeight > 0 && totalRecords >= 5) {
        const observedRate = totalWins / totalRecords;
        const drift = observedRate - 0.50;
        calibrationBias = Math.max(-0.18, Math.min(0.24, drift * 0.34));
        calibrationBias += Math.max(-0.04, Math.min(0.04, (weightedWindowRate / totalWeight) * 0.10));
    }

    const recent = Array.isArray(history) ? history.slice(0, 20) : [];
    const targetResultKey = resultKey;
    const supportKeys = {
        u4: ['color', 'sum', 'totalColor'],
        color: ['u4', 'sum', 'totalColor'],
        sum: ['u4', 'color', 'totalColor'],
        totalColor: ['u4', 'color', 'sum']
    }[key] || [];

    let patternAgreement = 0;
    let patternSamples = 0;
    recent.forEach(entry => {
        if (!entry || !entry.result) return;
        const targetStatus = entry.result[targetResultKey];
        const targetOutcome = targetStatus === 'WIN' ? 1 : (targetStatus === 'LOSS' ? -1 : 0);
        if (targetOutcome === 0) return;

        supportKeys.forEach(otherKey => {
            const map = { u4: 'betzero', color: 'rainbow', sum: 'hilo', totalColor: 'totalColor' };
            const otherResultKey = map[otherKey];
            const otherStatus = entry.result[otherResultKey];
            const otherOutcome = otherStatus === 'WIN' ? 1 : (otherStatus === 'LOSS' ? -1 : 0);
            if (otherOutcome === 0) return;
            patternSamples++;
            if (targetOutcome === otherOutcome) patternAgreement++;
        });
    });

    if (patternSamples > 0) {
        const agreementRate = patternAgreement / patternSamples;
        if (agreementRate >= 0.60) {
            calibrationBias += 0.04;
        } else if (agreementRate <= 0.35) {
            calibrationBias -= 0.04;
        }
    }

    return {
        bias: parseFloat(Math.max(-0.30, Math.min(0.30, calibrationBias)).toFixed(4)),
        sampleCount: totalRecords,
        observedRate: totalRecords ? totalWins / totalRecords : 0
    };
}

function ensureModelStore() {
    if (!fs.existsSync(path.dirname(ML_RETRAIN_FILE))) fs.mkdirSync(path.dirname(ML_RETRAIN_FILE), { recursive: true });
    if (!fs.existsSync(ML_RETRAIN_FILE)) {
        saveJSON(ML_RETRAIN_FILE, {
            version: 1,
            updatedAt: null,
            marketModels: {
                u4: { samples: 0, bias: 0, winRate10: 0.50, winRate50: 0.50, winRate100: 0.50 },
                color: { samples: 0, bias: 0, winRate10: 0.50, winRate50: 0.50, winRate100: 0.50 },
                sum: { samples: 0, bias: 0, winRate10: 0.50, winRate50: 0.50, winRate100: 0.50 },
                totalColor: { samples: 0, bias: 0, winRate10: 0.50, winRate50: 0.50, winRate100: 0.50 }
            }
        });
    }
}

function getMarketResultKey(key) {
    return {
        u4: 'betzero',
        color: 'rainbow',
        sum: 'hilo',
        totalColor: 'totalColor',
        totalColor2: 'totalColor2'
    }[key] || key;
}

function computeWindowRate(history, key, windowSize) {
    const resultKey = getMarketResultKey(key);
    const slice = Array.isArray(history) ? history.slice(0, windowSize) : [];
    let records = 0;
    let wins = 0;
    slice.forEach(entry => {
        const outcome = entry && entry.result ? entry.result[resultKey] : null;
        if (outcome === 'WIN' || outcome === 'LOSS') {
            records++;
            if (outcome === 'WIN') wins++;
        }
    });
    if (records === 0) return 0.50;
    return wins / records;
}

function refreshRetrainingModel(history = predictionLog) {
    ensureModelStore();
    const store = loadJSON(ML_RETRAIN_FILE, { version: 1, updatedAt: null, marketModels: {} });
    const latest = Array.isArray(history) ? history.slice(0, 1000) : [];
    const keys = ['u4', 'color', 'sum', 'totalColor'];

    keys.forEach(key => {
        const sampleSize = Math.min(latest.length, 500);
        if (sampleSize < 10) {
            store.marketModels[key] = store.marketModels[key] || { samples: 0, bias: 0, winRate10: 0.50, winRate50: 0.50, winRate100: 0.50 };
            return;
        }

        const rates = {
            winRate10: computeWindowRate(latest, key, 10),
            winRate50: computeWindowRate(latest, key, 50),
            winRate100: computeWindowRate(latest, key, 100)
        };

        const observedRate = (rates.winRate10 + rates.winRate50 + rates.winRate100) / 3;
        const bias = Math.max(-0.20, Math.min(0.20, (observedRate - 0.50) * 0.30));

        store.marketModels[key] = {
            samples: Math.max(0, sampleSize),
            bias: parseFloat(bias.toFixed(4)),
            winRate10: parseFloat(rates.winRate10.toFixed(4)),
            winRate50: parseFloat(rates.winRate50.toFixed(4)),
            winRate100: parseFloat(rates.winRate100.toFixed(4))
        };
    });

    store.updatedAt = new Date().toISOString();
    saveJSON(ML_RETRAIN_FILE, store);
}

function getRetrainedModelBias(key, predData) {
    ensureModelStore();
    const store = loadJSON(ML_RETRAIN_FILE, { version: 1, updatedAt: null, marketModels: {} });
    const market = store.marketModels && store.marketModels[key];
    if (!market || market.samples < 10) return 0;
    return parseFloat(Math.max(-0.20, Math.min(0.20, market.bias || 0)).toFixed(4));
}

function getShadowFeatureBuckets(key, pred, score, currentStep) {
    const scoreBucket = score < 0.40 ? 'low' : (score < 0.70 ? 'mid' : 'high');
    const stepBucket = currentStep <= 1 ? '1' : (currentStep === 2 ? '2' : '3+');

    if (key === 'u4') {
        const pool = Number(pred?.brainData?.betzero?.poolSize || 0);
        return {
            score: scoreBucket,
            step: stepBucket,
            pool: pool < 12 ? 'under12' : (pool < 15 ? '12to14' : '15plus')
        };
    }
    if (key === 'color') {
        const freq = Number(pred?.brainData?.rainbow?.maxFreq || 0);
        return {
            score: scoreBucket,
            step: stepBucket,
            frequency: freq < 29 ? 'under29' : (freq < 32 ? '29to31' : '32plus')
        };
    }
    if (key === 'sum') {
        const signal = String(pred?.sumRange || '').toUpperCase();
        return {
            score: scoreBucket,
            step: stepBucket,
            signal: ['LOW', 'MID', 'HIGH'].includes(signal) ? signal : 'unknown'
        };
    }
    if (key === 'totalColor') {
        const gap = Number(pred?.totalColorPred?.gap || 0);
        return {
            score: scoreBucket,
            step: stepBucket,
            gap: gap < 0.10 ? 'under010' : (gap < 0.20 ? '010to019' : '20plus')
        };
    }
    return {};
}

function getShadowModelDecision(key, pred, score, currentStep) {
    const active = {
        u4: pred?.betzeroStatus === 'ACTIVE',
        color: pred?.rainbowStatus === 'ACTIVE',
        sum: pred?.hiloStatus === 'ACTIVE',
        totalColor: pred?.totalColorPred?.status === 'ACTIVE'
    }[key];
    if (!active) return { status: 'NO_ACTIVE_PREDICTION', recommendation: null };

    const store = loadJSON(ML_RETRAIN_FILE, { marketModels: {} });
    const model = store.marketModels?.[key];
    if (!model || model.samples < 30) {
        return { status: 'LEARNING', recommendation: null, settledSamples: model?.samples || 0 };
    }

    const candidateBuckets = getShadowFeatureBuckets(key, pred, score, currentStep);
    const supportBuckets = {};
    for (const [feature, value] of Object.entries(candidateBuckets)) {
        const bucket = model.featureBuckets?.[feature]?.[value];
        if (bucket && bucket.samples >= 20 && Number.isFinite(bucket.winRate)) {
            supportBuckets[feature] = { samples: bucket.samples, winRate: bucket.winRate };
        }
    }

    const evidence = Object.values(supportBuckets);
    if (evidence.length < 2) {
        return {
            status: 'INSUFFICIENT_BUCKET_DATA',
            recommendation: null,
            settledSamples: model.samples,
            supportedFeatures: evidence.length
        };
    }

    const shadowScore = evidence.reduce((sum, item) => sum + item.winRate, 0) / evidence.length;
    const baseline = ['winRate10', 'winRate50', 'winRate100']
        .reduce((sum, field) => sum + Number(model[field] || 0.5), 0) / 3;
    return {
        status: 'OBSERVING',
        recommendation: shadowScore >= baseline + 0.03 ? 'ENTER' : 'HOLD',
        score: Number(shadowScore.toFixed(4)),
        baseline: Number(baseline.toFixed(4)),
        settledSamples: model.samples,
        supportBuckets
    };
}

function passesSummaryModelGate(session, key, prediction = lastPrediction) {
    if (getSummaryGateTarget(session.config, key) === null) return true;
    return summaryGateAllows(session.config, key, getIssuedSummaryLabels(prediction, predictionLog));
}

// Follow the auto tip: the enabled games with a pick this draw, and whether this game may bet.
// On a WAIT draw the game places no bet and its step is held, as with AI Optimize entry.
function tipActiveKeys(session, p) {
    if (!p) return [];
    const active = { u4: p.betzeroStatus === 'ACTIVE' && p.unlikely4?.length === 4, bet49: bet49Numbers(p.bet49Pick).length > 0,
        color: p.rainbowStatus === 'ACTIVE', sum: p.hiloStatus === 'ACTIVE', totalColor: p.totalColorPred?.status === 'ACTIVE', totalColor1: p.totalColor1Pred?.status === 'ACTIVE' };
    // A game with no stake cannot bet, so All games never picks it.
    const staked = key => Number(session.config.initialStakes?.[key]) > 0 || (session.config.dynamicStakePercent > 0 && session.wallets?.[key]?.bankroll > 0);
    // Nor can a game whose logic this draw is not ticked.
    return Object.keys(tipFollow.KEY_MARKET).filter(key => session.config.enabledGames?.[key] && active[key] && staked(key) && (logicPlay.ruleFor(session.config, key) || logicFilter.allows(session.config.logicFilter, key, p)));
}
// Between a draw's result and the next prediction there is no current prediction for a few seconds.
// The website keeps the last Fast / Slow and logic boards, so the owner page does not empty each draw.
const ownerBoards = { stay: null, logic: null };
function keepOwnerBoards() {
    if (lastPrediction?.stayStats) ownerBoards.stay = { drawId: lastPrediction.drawId, ...lastPrediction.stayStats };
    if (lastPrediction?.logicStats) ownerBoards.logic = lastPrediction.logicStats;
}
// Play any logic (logic-play.js): the prediction as this session bets it. Games playing a chosen logic
// use that logic's pick; the shared prediction others see stays as it is.
function sessionPred(session, pred, drawId) {
    // A suggested plan is worked out from the live predictions, so it plays those.
    if (automationStrategy.enabled(session)) return pred;
    return logicPlay.apply(pred, session.config, (market, rule) => logicTracker.pickOf(logicState, drawId, market, rule));
}
// The BetZero Single rollover can play one logic of its own instead of the live prediction.
const rolloverLogic = session => betzeroRollover.config(session).logic;
const rolloverPred = (session, pred, drawId) => logicPlay.single.pred(pred, rolloverLogic(session), logicState, drawId);
const rolloverRecords = session => logicPlay.single.records(predictionLog, rolloverLogic(session), logicState);
// Play only the ticked logics (logic-filter.js): other draws place no bet and hold the step.
// A game playing one chosen logic plays it on every draw, so its ticks do not apply.
// A suggested plan decides when to bet, so the entry rules below (logics, tips, Follow wins and losses,
// AI Optimize) are left out while one is in use. They are kept for when it is replaced.
function passesLogicGate(session, key, prediction = lastPrediction) {
    if (automationStrategy.enabled(session)) return true;
    if (logicPlay.ruleFor(session.config, key)) return true;
    return logicFilter.allows(session.config.logicFilter, key, prediction?.pred);
}
function passesTipGate(session, key, prediction = lastPrediction) {
    if (automationStrategy.enabled(session) || !tipFollow.isOn(session.config.tipFollow)) return true;
    const record = predictionLog.find(item => String(item.drawId) === String(prediction?.drawId));
    // A resting game leaves the list first, so All games can pick the next best one.
    return tipFollow.allows(session.config.tipFollow, key, record?.tip, tipActiveKeys(session, prediction?.pred).filter(k => !tipRest(session, k, prediction) && !followWait(session, k, prediction) && !warningRest(session, k, prediction)));
}
// Pause at the usual losses: { lost, usual } while this game waits for a win, else null.
function tipRest(session, key, prediction = lastPrediction) {
    if (automationStrategy.enabled(session) || session.config.tipPause !== true || !tipFollow.isOn(session.config.tipFollow)) return null;
    const record = predictionLog.find(item => String(item.drawId) === String(prediction?.drawId));
    const rule = logicPlay.ruleFor(session.config, key);
    return tipFollow.resting(tipFollow.KEY_MARKET[key], record?.tip, rule, rule ? logicBoard(prediction) : null);
}

// Follow wins and Follow losses (win-follow.js): { won, wins } or { lost, losses } while this game waits
// for its wins or losses in a row (stopped: true when it first needs a win), else null.
// A game playing one chosen logic goes by that logic's own results.
function followWait(session, key, prediction = lastPrediction) {
    const wins = session.config.winFollow?.[key], losses = session.config.lossFollow?.[key];
    if (automationStrategy.enabled(session) || (wins?.on !== true && losses?.on !== true)) return null;
    const market = tipFollow.KEY_MARKET[key], rule = logicPlay.ruleFor(session.config, key), drawId = prediction?.drawId;
    return winFollow.wait(wins, losses, rule ? winFollow.fromLogic(logicState, market, rule, drawId) : winFollow.fromLog([...predictionLog, ...followTail], market, drawId));
}

// Pause on a losing streak warning (warning-pause.js): { lost, from } while this game is held, else null.
// It holds a suggested plan too, which plays the live predictions.
function warningRest(session, key, prediction = lastPrediction) {
    if (session.config.warningPause !== true) return null;
    const rule = automationStrategy.enabled(session) ? null : logicPlay.ruleFor(session.config, key);
    return warningPause.resting(tipFollow.KEY_MARKET[key], { rule, logicState, log: [...predictionLog, ...followTail], drawId: prediction?.drawId });
}

// AI Optimize entry: when ticked for this market, bet only on draws called PLAY (progression is held).
function passesOptimizerGate(session, key, prediction = lastPrediction) {
    if (automationStrategy.enabled(session) || session.config.optimizerGate?.[key] !== true) return true;
    const record = predictionLog.find(item => String(item.drawId) === String(prediction?.drawId));
    return predictionOptimizer.gateAllows(session.config, key, record, predictionLog, prediction?.drawId);
}

function passesStrategyFilter(session, key, prediction = lastPrediction) {
    if (key === 'u4' || key === 'color') return true; // Single-rule markets cannot be blocked by retired strategy filters.
    const market = ({ u4: 'betzero', color: 'rainbow' })[key];
    const filter = session.config.strategyFilters?.[key] || 'follow';
    if (!market || filter === 'follow') return true;
    const issued = prediction?.pred?.adaptiveStrategies
        || predictionLog.find(record => String(record.drawId) === String(prediction?.drawId))?.adaptiveStrategies;
    return issued?.[market]?.selected === filter;
}

function refreshRetrainingModelArtifactFromLog() {
    try {
        const python = process.env.PYTHON_CMD || 'python';
        childProcess.execFileSync(python, [ML_RETRAINER_SCRIPT, PREDICTIONS_FILE, ML_RETRAIN_FILE], {
            cwd: __dirname,
            stdio: 'ignore'
        });
        const model = loadJSON(ML_RETRAIN_FILE, null);
        if (!model?.marketModels) throw new Error('Retrainer completed without writing a valid model artifact.');
        const sampleCounts = Object.entries(model.marketModels)
            .map(([key, market]) => `${key}=${Number(market.samples) || 0}`)
            .join(', ');
        console.log(`[ML] Retraining complete. Settled samples: ${sampleCounts || 'none'}.`);
    } catch (e) {
        console.error(`[ML] Retraining failed: ${e.message || e}. Bot will continue with the last available model.`);
    }
}

function scheduleRetrainingRefresh(historyLength = predictionLog.length) {
    if (!Array.isArray(predictionLog)) return;
    for (const windowSize of [10, 50, 100]) {
        if (historyLength >= windowSize && historyLength % windowSize === 0 && modelRefreshMarkers[windowSize] !== historyLength) {
            modelRefreshMarkers[windowSize] = historyLength;
            refreshRetrainingModelArtifactFromLog();
        }
    }
}

function evaluateMLEntryConfidence(key, currentStep, predData, liveStreaks) {
    const winStepsData = loadJSON(WIN_STEPS_FILE, { u4: {}, color: {}, sum: {}, totalColor: {} });
    const strategyWins = winStepsData[key] || {};
    
    let totalWinsAtStep = strategyWins[String(currentStep)] || 1;
    let totalRecordedWins = Object.values(strategyWins).reduce((a, b) => a + b, 1);
    let stepProbabilityWeight = totalWinsAtStep / totalRecordedWins;

    let baseScore = 0.30 + (stepProbabilityWeight * 0.50);
    let riskPenalty = (currentStep - 1) * 0.05; 
    let confidenceScore = baseScore - riskPenalty;

    const adaptive = getAdaptiveLongRunCalibration(key, predictionLog);
    const retrainBias = getRetrainedModelBias(key, predData);
    confidenceScore += adaptive.bias + retrainBias;

    if (predData && predData.brainData) {
        let currentLossStreak = (liveStreaks && liveStreaks[key]) ? (liveStreaks[key].current || 0) : 0;
        
        if (currentLossStreak >= 2) {
            confidenceScore -= (currentLossStreak * 0.08);
        }

        if (key === 'u4' && predData.brainData.betzero && !['bet49_first_four', 'SMALLEST_ADD10_STEP10_FOUR_V1', 'LAB_STREAK_ONE_EXACT_FOUR_V1', 'LAB_BETZERO_49_V1', ownPicks.BETZERO_STRATEGY].includes(predData.brainData.betzero.strategy)) {
            let poolSize = predData.brainData.betzero.poolSize || 0;
            if (poolSize < 12) confidenceScore -= 0.20; 
            else if (poolSize >= 15) confidenceScore += 0.15; 
        } 
        else if (key === 'color' && predData.brainData.rainbow) {
            let maxFreq = predData.brainData.rainbow.maxFreq || 0;
            if (maxFreq < 29) confidenceScore -= 0.25; 
            else if (maxFreq >= 32) confidenceScore += 0.15; 
        }
        else if (key === 'sum' && predData.brainData.hilo) {
            confidenceScore -= 0.20; 
        }
        else if (key === 'totalColor' && predData.brainData.totalColor) {
            confidenceScore += 0.15;
        }
    }

    confidenceScore = Math.max(0.1, Math.min(1.0, confidenceScore));
    let recommendation = confidenceScore >= 0.40 ? 'ENTER' : 'EXIT_HOLD';
    
    return {
        score: parseFloat(confidenceScore.toFixed(2)),
        recommendation: recommendation,
        adaptiveBias: adaptive.bias,
        modelBias: retrainBias,
        sampleCount: adaptive.sampleCount,
        observedRate: adaptive.observedRate
    };
}

function updateOneStreakByMode(s, key, mode, won) {
    s[key] = { worst: 0, current: 0, winCurrent: 0, played: 0, won: 0, ...s[key] };
    if (!s[key][mode]) s[key][mode] = { worst: 0, current: 0, winCurrent: 0, played: 0, won: 0 };
    s[key].played++; s[key][mode].played++;
    if (won) {
        s[key].won++; s[key][mode].won++;
        s[key].current = 0; s[key][mode].current = 0;
    } else {
        s[key].current++; s[key][mode].current++;
        if (s[key].current > (s[key].worst || 0)) s[key].worst = s[key].current;
        if (s[key][mode].current > (s[key][mode].worst || 0)) s[key][mode].worst = s[key][mode].current;
    }
}

function rebuildStreaksFromPredictionHistory() {
    const streaks = {};
    const markets = [
        ['u4', 'betzero'],
        ['color', 'rainbow'],
        ['totalColor', 'totalColor'],
        ['totalColor2'], ['totalColor1', 'totalColor1'],
        ['sum', 'hilo'],
        ['unified']
    ];

    for (const record of predictionLog.slice().reverse()) {
        for (const [key, resultKey] of markets) {
            const outcome = record.result?.[resultKey];
            if (outcome === 'WIN' || outcome === 'LOSS') {
                updateOneStreakByMode(streaks, key, 'SAFE', outcome === 'WIN');
            }
        }
    }

    streaks.bet49 = { worst: getBet49HistoricalLossStreaks().maximum };
    return streaks;
}

function getBetPayloadExposure(payload) {
    if (!payload || payload.action !== 'EXECUTE_BET') return 0;

    return Math.max(0, Number(payload.stake) || 0) +
        (Math.max(0, Number(payload.bet49Stake) || 0) * bet49Numbers(payload.bet49).length) +
        Math.max(0, Number(payload.colorStake) || 0) +
        Math.max(0, Number(payload.sumStake) || 0) +
        (Math.max(0, Number(payload.tcStake) || 0) * 3) +
        (Math.max(0, Number(payload.tc2Stake) || 0) * 2) + Math.max(0, Number(payload.tc1Stake) || 0) +
        Math.max(0, Number(payload.rolloverStake) || 0);
}

function exceedsStopLossWithPayload(session, payload) {
    if (!session || automationStrategy.warningOnly(session) || session.config.stopLoss >= 0) return false;

    const currentLoss = Math.max(0, -Number(session.stats.totalReturned || 0));
    const nextExposure = getBetPayloadExposure(payload);
    return nextExposure > 0 && currentLoss + nextExposure > Math.abs(session.config.stopLoss);
}

function enforceSessionLimits(session) {
    retiredMarkets.guard(session);
    automationControl.guard(session);
    // Debited stakes are not settled losses: wait for the placed bet's result.
    if (!session.stats.isHalted && !session.lastBetDetails && !automationStrategy.warningOnly(session)) {
        if (session.config.takeProfit > 0 && session.stats.totalReturned >= session.config.takeProfit) {
            session.stats.isHalted = true;
            session.stats.haltReason = `Target Met (N${session.config.takeProfit})`;
        } else if (session.config.stopLoss < 0 && session.stats.totalReturned <= session.config.stopLoss) {
            session.stats.isHalted = true;
            session.stats.haltReason = `Stop Loss Hit (N${session.config.stopLoss})`;
        }
    }
    // Daily loss limit: only when the member ticked it in the extension (off by default).
    // Not while a placed bet is unsettled: its stake has left the balance before the result.
    if (session.config.dailyLossLimit === true && !session.stats.isHalted && !session.lastBetDetails) {
        const dailyStop = dailyLossLimit.reached(session);
        if (dailyStop) { session.stats.isHalted = true; session.stats.haltReason = dailyStop; }
    }
    if (!session.stats.isHalted) return false;
    // Keep claimed payloads available to /ack: the browser may already have
    // submitted a bet. They must still be accounted for, but never resent.
    if (!session.betExecutionClaim) session.pendingBetPayload = null;
    session.failedBetRecovery = null;
    session.balanceVerification.pendingWinSync = false;
    session.balanceVerification.refreshClicked = false;
    return true;
}

function sendSessionDM(session, text) {
    if (enforceSessionLimits(session)) return Promise.resolve();
    return sendPersonalDM(session.config.telegramChatId, text);
}

// Daily loss limit: blocks a bet before placement when it could take today's loss past the limit.
function haltForDailyLossLimit(session, clientId, payload) {
    if (session.config.dailyLossLimit !== true) return false;
    const reason = dailyLossLimit.blocks(session, getBetPayloadExposure(payload));
    if (!reason) return false;
    session.pendingBetPayload = null;
    session.betExecutionClaim = null;
    session.stats.isHalted = true;
    session.stats.haltReason = reason;
    if (session.config.telegramChatId) sendPersonalDM(session.config.telegramChatId, `⏸ <b>Automation paused.</b>
${reason}`).catch(() => {});
    console.log(`[DailyLossLimit] Paused ${clientId}: ${reason}`);
    return true;
}

function haltForPayloadRisk(session, clientId, payload) {
    const currentLoss = Math.max(0, -Number(session.stats.totalReturned || 0));
    const nextExposure = getBetPayloadExposure(payload);
    const stopLossLimit = Math.abs(session.config.stopLoss);

    session.pendingBetPayload = null;
    session.betExecutionClaim = null;
    session.stats.isHalted = true;
    session.stats.haltReason = `Stop Loss Protection: next exposure exceeds limit (N${stopLossLimit.toLocaleString()})`;

    if (session.config.telegramChatId) {
        sendSessionDM(session,
            `Stop Loss Protection activated. Bet blocked before placement.\n` +
            `Current loss: N${currentLoss.toLocaleString()} | Next exposure: N${nextExposure.toLocaleString()} | Limit: N${stopLossLimit.toLocaleString()}\n` +
            `Automation paused for user ${clientId}.`
        ).catch(() => {});
    }
}

function runBacktest(gameKey, capital, basePercent, profile, drawWindow = 1000) {
    if (['unified','totalColor2'].includes(gameKey) || ['unified_sniper','antivol_ghost','highroller_scale'].includes(profile)) return { error: 'This market or profile has been removed.' };
    const meta = {
        betzero: { resultKey: 'betzero', odds: 1.65, costFactor: 1 },
        rainbow: { resultKey: 'rainbow', odds: 1.50, costFactor: 1 },
        hilo: { resultKey: 'hilo', odds: 2.00, costFactor: 1 },
        totalColor: { resultKey: 'totalColor', odds: 3.80, costFactor: 3 },
        totalColor2: { resultKey: 'totalColor2', odds: 3.80, costFactor: 2 }
    }[gameKey] || { resultKey: 'hilo', odds: 2.00, costFactor: 1 };
    const multiplier = gameKey === 'hilo' ? (profile === 'conservative' ? 1.40 : 2.00) : 1;
    const rolloverEnabled = gameKey === 'hilo' && (profile === 'conservative' || profile === 'highroller_scale');
    const baseStake = Math.max(50, Math.round((capital * basePercent / 100) / 50) * 50);
    const historyWindow = predictionLog
        .slice(0, drawWindow)
        .reverse();
    const completedResults = historyWindow
        .map(entry => entry.result && entry.result[meta.resultKey])
        .filter(result => result === 'WIN' || result === 'LOSS');
    const summarizeResults = (entries) => {
        const results = entries
            .map(entry => entry.result && entry.result[meta.resultKey])
            .filter(result => result === 'WIN' || result === 'LOSS');
        const wins = results.filter(result => result === 'WIN').length;
        return {
            records: results.length,
            wins,
            losses: results.length - wins,
            winRate: results.length ? Number(((wins / results.length) * 100).toFixed(2)) : 0
        };
    };
    const splitIndex = Math.ceil(historyWindow.length * 0.70);
    const calibrationResults = summarizeResults(historyWindow.slice(0, splitIndex));
    const validationResults = summarizeResults(historyWindow.slice(splitIndex));
    let currentObservedLosses = 0;
    let observedWorstLosingStreak = 0;
    for (const result of completedResults) {
        if (result === 'LOSS') {
            currentObservedLosses++;
            observedWorstLosingStreak = Math.max(observedWorstLosingStreak, currentObservedLosses);
        } else {
            currentObservedLosses = 0;
        }
    }
    let step = 1;
    let rolloverStake = 0;
    let totalExposure = 0;
    let profit = 0;
    let bets = 0;
    let wins = 0;
    let losses = 0;
    let peakExposure = 0;
    let halted = false;
    let stopReason = '';
    let stoppedAtStep = null;
    let stoppedAtDraw = null;
    let peakProfit = 0;
    let maxDrawdown = 0;
    let largestStake = 0;
    let highestStepReached = 1;
    let rolloverWins = 0;
    let rolloverFailures = 0;
    const resultsByStep = {};

    const getStake = () => {
        if (rolloverStake > 0) return rolloverStake;
        if (gameKey === 'hilo') return Math.round(baseStake * Math.pow(multiplier, step - 1));
        if (step <= 1) return baseStake;

        const targetProfit = baseStake * (meta.odds - 1);
        let totalLost = 0;
        let currentStake = baseStake;
        for (let currentStep = 1; currentStep <= step; currentStep++) {
            if (currentStep > 1) {
                if (gameKey === 'totalColor') currentStake = totalLost / 0.8;
                else if (gameKey === 'totalColor2') currentStake = (totalLost + baseStake) / 1.8;
                else currentStake = (totalLost + targetProfit) / (meta.odds - 1);
            }
            totalLost += currentStake * meta.costFactor;
        }
        return Math.round(currentStake);
    };

    for (const entry of historyWindow) {
        const result = entry.result && entry.result[meta.resultKey];
        if (result !== 'WIN' && result !== 'LOSS') continue;

        const stake = getStake();
        highestStepReached = Math.max(highestStepReached, step);
        const exposure = stake * meta.costFactor;
        const wasRollover = rolloverStake > 0;
        // Stop Loss is based on net P/L, not the total amount wagered over time.
        // A winning bet returns funds, so gross turnover must not consume the
        // entire loss budget by itself.
        if (profit - exposure <= -capital) {
            halted = true;
            stopReason = 'Stop Loss limit reached';
            stoppedAtStep = step;
            stoppedAtDraw = entry.drawId;
            break;
        }

        totalExposure += exposure;
        peakExposure = Math.max(peakExposure, totalExposure);
        largestStake = Math.max(largestStake, stake);
        bets++;
        if (!resultsByStep[step]) resultsByStep[step] = { wins: 0, losses: 0, stake };

        if (result === 'WIN') {
            wins++;
            resultsByStep[step].wins++;
            if (wasRollover) rolloverWins++;
            profit += (stake * meta.odds) - exposure;
            if (rolloverEnabled && rolloverStake === 0) {
                rolloverStake = Math.round(stake * multiplier);
            } else {
                rolloverStake = 0;
                step = 1;
            }
        } else {
            losses++;
            resultsByStep[step].losses++;
            if (wasRollover) rolloverFailures++;
            profit -= exposure;
            rolloverStake = 0;
            step++;
        }
        peakProfit = Math.max(peakProfit, profit);
        maxDrawdown = Math.max(maxDrawdown, peakProfit - profit);
    }

    return {
        game: gameKey,
        profile,
        baseStake,
        basePercent,
        maxSteps: highestStepReached,
        bets,
        wins,
        losses,
        winRate: bets ? Number(((wins / bets) * 100).toFixed(2)) : 0,
        profit: Math.round(profit),
        totalExposure: Math.round(totalExposure),
        peakExposure: Math.round(peakExposure),
        maxDrawdown: Math.round(maxDrawdown),
        largestStake: Math.round(largestStake),
        rolloverWins,
        rolloverFailures,
        resultsByStep,
        remainingRisk: Math.max(0, Math.round(capital - Math.max(0, -profit))),
        halted,
        stopReason,
        stoppedAtStep,
        stoppedAtDraw,
        observedWorstLosingStreak,
        calibration: calibrationResults,
        validation: validationResults,
        requestedDraws: drawWindow,
        availableDraws: historyWindow.length,
        records: completedResults.length
    };
}

function runLiveStyleBacktest(gameKey, capital, basePercent, profile, drawWindow = 1000) {
    if (['unified','totalColor2'].includes(gameKey) || ['unified_sniper','antivol_ghost','highroller_scale'].includes(profile)) return { error: 'This market or profile has been removed.' };
    const meta = {
        u4: { resultKey: 'betzero', scoreKey: 'betzero', odds: 1.65, costFactor: 1 },
        bet49: { resultKey: 'bet49', scoreKey: 'bet49', odds: 7.80, costFactor: 1 },
        color: { resultKey: 'rainbow', scoreKey: 'rainbow', odds: 1.50, costFactor: 1 },
        sum: { resultKey: 'hilo', scoreKey: 'hilo', odds: 2.00, costFactor: 1 },
        totalColor: { resultKey: 'totalColor', scoreKey: 'totalColor', odds: 3.80, costFactor: 3 },
        totalColor2: { resultKey: 'totalColor2', scoreKey: 'totalColor2', odds: 3.80, costFactor: 2 }
    };
    const selectedKey = gameKey === 'betzero' ? 'u4' : gameKey === 'rainbow' ? 'color' : gameKey === 'hilo' ? 'sum' : gameKey;
    const profileConfig = {
        conservative: { unified: false, shadow: true, weighted: false, cbLosses: 2, cooldown: 10, rollover: ['sum'] },
        unified_sniper: { unified: true, shadow: true, weighted: true, cbLosses: 3, cooldown: 10, rollover: [] },
        tc3_aggressive: { unified: false, shadow: true, weighted: false, cbLosses: 3, cooldown: 10, rollover: ['totalColor'] },
        antivol_ghost: { unified: true, shadow: true, weighted: false, cbLosses: 2, cooldown: 5, rollover: [] },
        highroller_scale: { unified: true, shadow: true, weighted: true, cbLosses: 4, cooldown: 5, rollover: ['u4', 'color', 'sum', 'totalColor'] }
    }[profile] || { unified: false, shadow: false, weighted: false, cbLosses: 0, cooldown: 0, rollover: [] };
    const thresholds = { u4: 0.50, bet49: 0, color: 0.65, sum: 0.55, totalColor: 0.45, totalColor2: 0, totalColor1: 0 };
    const baseStake = Math.max(50, Math.round((capital * basePercent / 100) / 50) * 50);
    const historyWindow = predictionLog.slice(0, drawWindow).reverse();
    const states = {};
    const byGame = {};
    Object.keys(meta).forEach(key => {
        states[key] = { step: 1, rolloverStake: 0, losses: 0, cooldownUntil: -1, shadow: false };
        byGame[key] = { bets: 0, wins: 0, losses: 0, profit: 0, largestStake: 0 };
    });

    let profit = 0;
    let totalExposure = 0;
    let peakExposure = 0;
    let peakProfit = 0;
    let maxDrawdown = 0;
    let largestStake = 0;
    let bets = 0;
    let wins = 0;
    let losses = 0;
    let rolloverWins = 0;
    let rolloverFailures = 0;
    let highestStepReached = 1;
    let halted = false;
    let stopReason = '';
    let stoppedAtStep = null;
    let stoppedAtDraw = null;
    const resultsByStep = {};

    const normalizeUnifiedKey = key => key === 'sum' || key === 'hilo' ? 'sum' : key;
    const getStake = (key, state, mlScore) => {
        let stake = state.rolloverStake || baseStake;
        if (!state.rolloverStake && profileConfig.weighted && state.step === 1) {
            if (mlScore >= 0.80) stake *= 2;
            else if (mlScore >= 0.65) stake *= 1.5;
        }
        if (state.rolloverStake || state.step <= 1) return Math.round(stake);
        if (key === 'sum') return Math.round(baseStake * Math.pow(profile === 'conservative' ? 1.40 : 2.00, state.step - 1));

        const game = meta[key];
        const targetProfit = baseStake * (game.odds - 1);
        let totalLost = 0;
        let currentStake = baseStake;
        for (let currentStep = 1; currentStep <= state.step; currentStep++) {
            if (currentStep > 1) {
                if (key === 'totalColor') currentStake = totalLost / 0.8;
                else if (key === 'totalColor2') currentStake = (totalLost + baseStake) / 1.8;
                else currentStake = (totalLost + targetProfit) / (game.odds - 1);
            }
            totalLost += currentStake * game.costFactor;
        }
        return Math.round(currentStake);
    };

    for (const entry of historyWindow) {
        const rawKey = profileConfig.unified ? entry.predicted?.unified?.key : selectedKey;
        const key = normalizeUnifiedKey(rawKey);
        if (!meta[key]) continue;
        const game = meta[key];
        const result = entry.result && entry.result[game.resultKey];
        if (result !== 'WIN' && result !== 'LOSS') continue;

        const score = Number(entry.mlScores?.[game.scoreKey] || 0);
        if (score < thresholds[key]) continue;

        const state = states[key];
        if (state.cooldownUntil >= 0) {
            if (historyWindow.indexOf(entry) <= state.cooldownUntil) continue;
            state.cooldownUntil = -1;
        }
        if (state.shadow) {
            if (result === 'WIN') {
                state.shadow = false;
                state.step = 1;
                state.losses = 0;
            }
            continue;
        }
        const stake = getStake(key, state, score);
        highestStepReached = Math.max(highestStepReached, state.step);
        const exposure = stake * game.costFactor;
        if (profit - exposure <= -capital) {
            halted = true;
            stopReason = 'Stop Loss limit reached';
            stoppedAtStep = state.step;
            stoppedAtDraw = entry.drawId;
            break;
        }

        const wasRollover = state.rolloverStake > 0;
        totalExposure += exposure;
        peakExposure = Math.max(peakExposure, totalExposure);
        largestStake = Math.max(largestStake, stake);
        byGame[key].bets++;
        byGame[key].largestStake = Math.max(byGame[key].largestStake, stake);
        bets++;
        if (!resultsByStep[state.step]) resultsByStep[state.step] = { wins: 0, losses: 0 };

        if (result === 'WIN') {
            wins++;
            byGame[key].wins++;
            byGame[key].profit += (stake * game.odds) - exposure;
            resultsByStep[state.step].wins++;
            if (wasRollover) rolloverWins++;
            profit += (stake * game.odds) - exposure;
            if (profileConfig.rollover.includes(key) && !wasRollover) {
                state.rolloverStake = Math.round(stake * game.odds);
            } else {
                state.rolloverStake = 0;
                state.step = 1;
                state.losses = 0;
            }
        } else {
            losses++;
            byGame[key].losses++;
            byGame[key].profit -= exposure;
            resultsByStep[state.step].losses++;
            if (wasRollover) rolloverFailures++;
            profit -= exposure;
            state.rolloverStake = 0;
            state.step++;
            state.losses++;
            if (profileConfig.cbLosses > 0 && state.losses >= profileConfig.cbLosses) {
                if (profileConfig.shadow) state.shadow = true;
                else state.cooldownUntil = historyWindow.indexOf(entry) + profileConfig.cooldown;
            }
        }
        peakProfit = Math.max(peakProfit, profit);
        maxDrawdown = Math.max(maxDrawdown, peakProfit - profit);
    }

    const validRecords = historyWindow.filter(entry => {
        const key = normalizeUnifiedKey(profileConfig.unified ? entry.predicted?.unified?.key : selectedKey);
        return meta[key] && ['WIN', 'LOSS'].includes(entry.result?.[meta[key].resultKey]);
    });
    let observedLosses = 0;
    let observedWorstLosingStreak = 0;
    for (const entry of validRecords) {
        const key = normalizeUnifiedKey(profileConfig.unified ? entry.predicted?.unified?.key : selectedKey);
        if (entry.result[meta[key].resultKey] === 'LOSS') {
            observedLosses++;
            observedWorstLosingStreak = Math.max(observedWorstLosingStreak, observedLosses);
        } else {
            observedLosses = 0;
        }
    }
    const splitIndex = Math.ceil(historyWindow.length * 0.70);
    const getSegmentRate = entries => {
        const valid = entries.filter(entry => {
            const key = normalizeUnifiedKey(profileConfig.unified ? entry.predicted?.unified?.key : selectedKey);
            return meta[key] && ['WIN', 'LOSS'].includes(entry.result?.[meta[key].resultKey]);
        });
        const segmentWins = valid.filter(entry => {
            const key = normalizeUnifiedKey(profileConfig.unified ? entry.predicted?.unified?.key : selectedKey);
            return entry.result[key === 'sum' ? 'hilo' : meta[key].resultKey] === 'WIN';
        }).length;
        return { records: valid.length, wins: segmentWins, losses: valid.length - segmentWins, winRate: valid.length ? Number((segmentWins / valid.length * 100).toFixed(2)) : 0 };
    };

    return {
        mode: 'live-style', game: gameKey, profile, baseStake, basePercent, maxSteps: highestStepReached,
        requestedDraws: drawWindow, availableDraws: historyWindow.length, records: validRecords.length,
        bets, wins, losses, winRate: bets ? Number((wins / bets * 100).toFixed(2)) : 0,
        profit: Math.round(profit), totalExposure: Math.round(totalExposure), peakExposure: Math.round(peakExposure),
        maxDrawdown: Math.round(maxDrawdown), largestStake: Math.round(largestStake),
        remainingRisk: Math.max(0, Math.round(capital - Math.max(0, -profit))), rolloverWins, rolloverFailures,
        resultsByStep, byGame, observedWorstLosingStreak, stopReason, stoppedAtStep, stoppedAtDraw,
        halted, calibration: getSegmentRate(historyWindow.slice(0, splitIndex)), validation: getSegmentRate(historyWindow.slice(splitIndex))
    };
}

function getMartingaleStake(clientId, key, localStep, mlScore = 0) {
    const session = getSession(clientId);
    const suggested = automationStrategy.stake(session, key);
    if (suggested) return suggested;
    const walletConfig = session.wallets[key];
    let initialBaseUnit = session.config.initialStakes[key] || 0;

    if (session.config.dynamicStakePercent > 0 && session.wallets[key].bankroll > 0) {
        initialBaseUnit = Math.round(session.wallets[key].bankroll * (session.config.dynamicStakePercent / 100));
        if (initialBaseUnit < 50) initialBaseUnit = 50;
    }

    if (session.config.weightedStaking && localStep === 1 && mlScore > 0) {
        if (mlScore >= 0.80) initialBaseUnit = Math.round(initialBaseUnit * 2.0);
        else if (mlScore >= 0.65) initialBaseUnit = Math.round(initialBaseUnit * 1.5);
    }

    if (key === 'sum' && !session.martingaleState.sum.isRollover) {
        session.martingaleState.sum.lastStandardStake = Math.round(initialBaseUnit);
    }

    if ((key === 'u4' || key === 'color' || key === 'sum') && session.martingaleState[key].isRollover) {
        return { stake: session.martingaleState[key].rolloverStake, odds: walletConfig.odds };
    }

    if (key === 'totalColor' && session.martingaleState.totalColor.isRollover) {
        return { stake: session.martingaleState.totalColor.rolloverStake, odds: walletConfig.odds };
    }

    if (key === 'totalColor1' && session.config.flatBetting) return { stake: initialBaseUnit, odds: 3.8 };
    if (key === 'totalColor1') {
        const state = session.martingaleState.totalColor1;
        const base = state.cycleBase || initialBaseUnit;
        const mode = state.cycleMode || session.config.tc1ProfitMode;
        return { stake: TC1Staking.nextStake(base, state.cycleLosses || 0, state.cycleBets || 0, mode), odds: 3.8 };
    }
    if (key === 'bet49' && !session.config.flatBetting) {
        // Bet49 plays exactly one number; its recovery is Bet49Staking (single number, odds 7.8).
        // Four numbers (logic-play.js) stakes each of its 4 numbers so that one coming out recovers all 4 bets.
        const rule = logicPlay.ruleFor(session.config, 'bet49'), four = rule === logicPlay.FOUR;
        if (!rule && bet49Numbers(lastPrediction?.pred?.bet49Pick).length !== 1) return { stake: 0, odds: 7.8 };
        const state = session.martingaleState.bet49;
        return { stake: Bet49Staking.nextStake(state.cycleBase || initialBaseUnit, state.cycleLosses || 0,
            state.cycleBets || 0, state.cycleMode || session.config.bet49ProfitMode, four ? 4 : 1), odds: 7.8 };

    }
    if (!session.config.flatBetting) {
        const accumulated = accumulatingProfit.quote(session, key, initialBaseUnit, walletConfig.odds, localStep);
        if (accumulated) return accumulated;
    }
    if (session.config.flatBetting || localStep <= 1) return { stake: initialBaseUnit, odds: walletConfig.odds };



    if (key === 'sum') {
        const mult = session.config.hiloMultiplier || 2.0;
        const state = session.martingaleState.sum;
        let currentStake = initialBaseUnit * Math.pow(mult, localStep - 1);
        state.lastStandardStake = Math.round(currentStake);
        return { stake: Math.round(currentStake), odds: walletConfig.odds };
    }

    if (key === 'totalColor') {
        let totalLost = 0;
        let currentStake = initialBaseUnit;
        for (let i = 1; i <= localStep; i++) {
            if (i === 1) {
                currentStake = initialBaseUnit;
            } else {
                currentStake = totalLost / 0.8;
            }
            totalLost += (currentStake * 3);
        }
        return { stake: Math.round(currentStake), odds: walletConfig.odds };
    }

    if (key === 'totalColor2') {
        let totalLost = 0;
        let currentStake = initialBaseUnit;
        for (let i = 1; i <= localStep; i++) {
            if (i === 1) {
                currentStake = initialBaseUnit;
            } else {
                currentStake = (totalLost + initialBaseUnit) / 1.8;
            }
            totalLost += (currentStake * 2);
        }
        return { stake: Math.round(currentStake), odds: walletConfig.odds };
    }

    if (walletConfig.multiplier) {
        let currentStake = initialBaseUnit * Math.pow(walletConfig.multiplier, localStep - 1);
        return { stake: Math.round(currentStake), odds: walletConfig.odds };
    }

    let targetProfit = initialBaseUnit * (walletConfig.odds - 1);
    let totalLost = 0.0, currentStake = initialBaseUnit;
    for (let i = 1; i <= localStep; i++) {
        if (i > 1) currentStake = (totalLost + targetProfit) / (walletConfig.odds - 1);
        totalLost += currentStake;
    }
    return { stake: Math.round(currentStake), odds: walletConfig.odds };
}

function getUnifiedMasterStake(clientId, targetGameKey, mlScore = 0) {
    const session = getSession(clientId);
    const suggested = automationStrategy.stake(session, targetGameKey);
    if (suggested) return suggested.stake;
    const odds = session.wallets[targetGameKey].odds;
    let baseUnit = session.config.initialStakes[targetGameKey] || 500;
    const mState = session.masterState;

    if (session.config.weightedStaking && mState.step === 1 && mlScore > 0) {
        if (mlScore >= 0.80) baseUnit = Math.round(baseUnit * 2.0);
        else if (mlScore >= 0.65) baseUnit = Math.round(baseUnit * 1.5);
    }

    if ((session.config.bzRbRollover && (targetGameKey === 'u4' || targetGameKey === 'color'))
        || (session.config.hiloRollover && targetGameKey === 'sum')) {
        const state = session.martingaleState[targetGameKey];
        if (state && state.isRollover) {
            return state.rolloverStake;
        }
    }

    if (session.config.tc3Rollover && targetGameKey === 'totalColor') {
        const state = session.martingaleState.totalColor;
        if (state && state.isRollover) {
            return state.rolloverStake;
        }
    }

    if (session.config.flatBetting || mState.step <= 1 || mState.deficit <= 0) {
        return Math.round(baseUnit);
    }
    
    if (targetGameKey === 'totalColor') {
        return Math.round(mState.deficit / 0.8);
    }

    const baseProfitTarget = baseUnit * (odds - 1);
    const requiredStake = (mState.deficit + baseProfitTarget) / (odds - 1);
    return Math.round(requiredStake);
}

function pushToGoogleSheet(data) {
    if (!GOOGLE_SHEET_URL) return;
    const payload = JSON.stringify(data);
    const url = new URL(GOOGLE_SHEET_URL);
    const req = https.request({
        hostname: url.hostname, path: url.pathname + url.search, method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
    }, (res) => {});
    req.on('error', () => {}); req.write(payload); req.end();
}

function sendTelegram(text) {
    if (!TOKEN || !CHANNEL_CHAT_ID) return Promise.resolve(false);
    return sendTelegramToChat(CHANNEL_CHAT_ID, 'channel', text);
}

function sendTelegramToChat(chatId, label, text) {
    return new Promise((resolve) => {
        const body = JSON.stringify({ chat_id: chatId, text: text, parse_mode: 'HTML' });
        const req = https.request({
            hostname: 'api.telegram.org', path: '/bot' + TOKEN + '/sendMessage', method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
        }, (res) => {
            let responseBody = '';
            res.setEncoding('utf8');
            res.on('data', chunk => { responseBody += chunk; });
            res.on('end', () => {
                let result;
                try { result = JSON.parse(responseBody); } catch (e) {}
                if (res.statusCode < 200 || res.statusCode >= 300 || !result?.ok) {
                    const detail = typeof result?.description === 'string'
                        ? `: ${result.description.replace(/[\r\n]+/g, ' ').slice(0, 240)}`
                        : '';
                    console.error(`[Telegram] Send to ${label} failed (HTTP ${res.statusCode || 'unknown'}${detail}).`);
                    resolve(false);
                    return;
                }
                resolve(result?.ok === true);
            });
        });
        req.setTimeout(10000, () => req.destroy(new Error('Telegram request timed out')));
        req.on('error', (error) => {
            console.error(`[Telegram] Send to ${label} failed (${error.code || 'network error'}).`);
            resolve(false);
        });
        req.write(body); req.end();
    });
}

function persistTelegramPredictionOutbox() {
    saveJSON(TELEGRAM_PREDICTION_OUTBOX_FILE, telegramPredictionOutbox);
    return true;
}

function queueTelegramPrediction(drawId, text) {
    const drawKey = String(drawId);
    const existing = telegramPredictionOutbox.find(item => String(item.drawId) === drawKey);
    if (!existing) telegramPredictionOutbox.push({ drawId: drawKey, text, attempts: 0, nextAttemptAt: 0 });
    return persistTelegramPredictionOutbox();
}

async function flushTelegramPredictionOutbox() {
    if (telegramPredictionDeliveryInFlight || !TOKEN || !CHANNEL_CHAT_ID) return;
    const message = telegramPredictionOutbox.find(item => Number(item.nextAttemptAt) <= Date.now());
    if (!message) return;
    if (!persistTelegramPredictionOutbox()) return;
    telegramPredictionDeliveryInFlight = true;
    try {
        const sent = await sendTelegramToChat(CHANNEL_CHAT_ID, `prediction for draw ${message.drawId}`, message.text);
        if (sent) {
            telegramPredictionOutbox = telegramPredictionOutbox.filter(item => String(item.drawId) !== String(message.drawId));
        } else {
            message.attempts = Math.min(10, (Number(message.attempts) || 0) + 1);
            message.nextAttemptAt = Date.now() + Math.min(300000, 5000 * (2 ** Math.min(message.attempts, 6)));
        }
        persistTelegramPredictionOutbox();
    } finally {
        telegramPredictionDeliveryInFlight = false;
    }
}

function sendPersonalDM(chatId, text) {
    if (!TOKEN || !chatId) return Promise.resolve();
    return new Promise((resolve) => {
        const body = JSON.stringify({ chat_id: String(chatId), text, parse_mode: 'HTML' });
        const req = https.request({
            hostname: 'api.telegram.org', path: '/bot' + TOKEN + '/sendMessage', method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
        }, res => { res.on('data', () => {}); res.on('end', resolve); });
        req.on('error', resolve); req.write(body); req.end();
    });
}

async function sendPrediction(drawId, drawDate, pred) {
    if (lastPrediction && String(lastPrediction.drawId) === String(drawId)) {
        lastPrediction.telegramPredictionQueued = false;
        saveJSON(LAST_PRED_FILE, lastPrediction);
    }
    var cEm = { green: '🟢', red: '🔴', blue: '🔵', yellow: '🟡', SKIP: '⚪', black: '⚫' };
    
    var liveStreaks = loadJSON(STREAKS_FILE, {});
    var mlBz = evaluateMLEntryConfidence('u4', globalTracker.u4.step, pred, liveStreaks);
    var mlRb = evaluateMLEntryConfidence('color', globalTracker.color.step, pred, liveStreaks);
    var mlHl = evaluateMLEntryConfidence('sum', globalTracker.sum.step, pred, liveStreaks);
    var mlTc = evaluateMLEntryConfidence('totalColor', globalTracker.totalColor.step, pred, liveStreaks);
    const mlShadow = {
        u4: getShadowModelDecision('u4', pred, mlBz.score, globalTracker.u4.step),
        color: getShadowModelDecision('color', pred, mlRb.score, globalTracker.color.step),
        sum: getShadowModelDecision('sum', pred, mlHl.score, globalTracker.sum.step),
        totalColor: getShadowModelDecision('totalColor', pred, mlTc.score, globalTracker.totalColor.step)
    };
    const predictionWinStreaks = getPublicMarketCurrentWins();
    const pickBlock = (name, market, tracker, pick, summaryKey = tracker, unifiedKey = null) => predictionBlock({
        name, step: getTrackingStep(market, globalTracker[tracker].step), pick,
        currentWinStreak: predictionWinStreaks[market],
        strategy: getSelectedStrategy(pred.adaptiveStrategies, market, unifiedKey),
        summary: getPublicSummaryLabel(mlShadow[summaryKey]),
        optimizer: predictionRecord.optimizer?.[market]?.call
    });
    // Unified prediction is retired: never select a Unified pick.
    pred.unifiedPick = null;

    const publicSummaryModel = buildPublicSummaryModel(mlShadow, pred.unifiedPick?.key);
    if (lastPrediction && String(lastPrediction.drawId) === String(drawId)) {
        lastPrediction.summaryModel = publicSummaryModel;
        saveJSON(LAST_PRED_FILE, lastPrediction);
    }

    const predictionRecord = {
        drawId, drawDate,
        predicted: {
            betzero: pred.betzeroStatus === 'ACTIVE' && pred.unlikely4.length === 4 ? pred.unlikely4.map(x => x.number) : [],
            bet49: bet49Numbers(pred.bet49Pick),
            betzeroSingle: betzeroSingle.pick(pred.betzeroSinglePick),
            rainbow: pred.rainbowStatus === 'ACTIVE' ? pred.topColor.name : 'SKIP',
            ...(pred.rainbowSkip49 && { rainbowSkip: '49' }),
            totalColor: pred.totalColorPred,
            totalColor1: pred.totalColor1Pred,
            hilo: pred.hiloStatus === 'ACTIVE' ? pred.sumRange : 'SKIP'
        },
        steps: {
            betzero: globalTracker.u4.step,
            bet49: globalTracker.bet49.step,
            rainbow: globalTracker.color.step,
            totalColor: globalTracker.totalColor.step, 
            totalColor1: globalTracker.totalColor1.step,
            hilo: globalTracker.sum.step
        },
        mlScores: { betzero: mlBz.score, rainbow: mlRb.score, hilo: mlHl.score, totalColor: mlTc.score },
        mlShadow,
        summaryModel: publicSummaryModel,
        brainData: pred.brainData,
        adaptiveStrategies: pred.adaptiveStrategies || null,
        adaptive: adaptiveRules.cleanRecord(pred.adaptive),
        result: null, timestamp: new Date().toISOString()
    };
    // AI Optimize: PLAY / WAIT per market, decided now from earlier draws only, and kept with the record.
    predictionRecord.optimizer = predictionOptimizer.optimize(predictionRecord, predictionLog);
    // Auto tip: PLAY / WAIT per market from earlier draws only, kept with the record so the chat's
    // tip and Follow the auto tip read the same call. A failure here never blocks the prediction.
    try { predictionRecord.tip = tipFollow.callsFor(require('./assistant-insights').cachedInsights(predictionLog)); }
    catch (error) { predictionRecord.tip = null; console.warn('Auto tip not saved:', error.message); }
    const betzeroPickText = pred.betzeroStatus === 'ACTIVE' && pred.unlikely4.length === 4
        ? pred.unlikely4.map(x => `${getBallEmoji(x.number)} <b>${x.number}</b>`).join(' · ') : '';
    const rainbowPickText = pred.rainbowStatus === 'ACTIVE'
        ? `${cEm[pred.topColor.name] || '⚪'} <b>${pred.topColor.name.toUpperCase()}</b>` : '';
    const rainbowSkipText = pred.rainbowSkip49 ? '⏭️ Skipped because of 49 (it came out in the last draw)' : '';
    const tcPickText = pred.totalColorPred.status === 'ACTIVE'
        ? getTotalColorTargets(pred.totalColorPred).map(color => `${cEm[color]} <b>${totalColorName(color)}</b>`).join(' + ') : '';
    const hlPickText = pred.hiloStatus === 'ACTIVE'
        ? `${pred.sumRange === 'HIGH' ? '📈' : '📉'} <b>${pred.sumRange}</b>` : '';
    const u4Format = pickBlock('🔵 BETZERO', 'betzero', 'u4', betzeroPickText);
    const bet49Format = pickBlock('🎯 BET49', 'bet49', 'bet49', bet49Numbers(pred.bet49Pick).map(n => `${getBallEmoji(n)} <b>${n}</b>`).join(' '));
    const rainbowFormat = pickBlock('🌈 RAINBOW', 'rainbow', 'color', rainbowPickText || rainbowSkipText);
    const tcFormat = pickBlock('🎨 TOTAL COLOR · 3-WAY', 'totalColor', 'totalColor', tcPickText);
    const tc1Format = pickBlock('🎨 WINNING COLOR', 'totalColor1', 'totalColor1', pred.totalColor1Pred?.status === 'ACTIVE'
        ? pred.totalColor1Pred.top1.map(color => `${cEm[color] || '⚪'} <b>${totalColorName(color)}</b>`).join(' + ') : '');
    const hlFormat = pickBlock('📊 HIGH / LOW', 'hilo', 'sum', hlPickText);

    var lines = [
        `🎯 <b>PICKS · DRAW #${drawId}</b>`,
        `<i>${String(drawDate).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</i>`,
        '', u4Format, '', bet49Format, '', rainbowFormat, '', tcFormat,
        '', tc1Format, '', hlFormat
    ];

    const existingRecord = predictionLog.find(record => String(record.drawId) === String(drawId));
    if (existingRecord) {
        const existingResult = existingRecord.result;
        Object.assign(existingRecord, predictionRecord);
        if (existingResult) existingRecord.result = existingResult;
    } else {
        predictionLog.unshift(predictionRecord);
    }
    savePredictionLog(predictionLog);
    const predictionQueued = !TOKEN || !CHANNEL_CHAT_ID
        ? true
        : queueTelegramPrediction(drawId, lines.join('\n'));
    if (lastPrediction && String(lastPrediction.drawId) === String(drawId)) {
        lastPrediction.telegramPredictionQueued = predictionQueued;
        saveJSON(LAST_PRED_FILE, lastPrediction);
    }
    if (predictionQueued) await flushTelegramPredictionOutbox();
}

// A collector request that never answers would hold the tick forever (and with it every
// prediction), so each request gives up after this long.
const COLLECTOR_TIMEOUT_MS = 20000;
function apiPost(path, body) {
    return new Promise((resolve, reject) => {
        const payload = JSON.stringify(Object.assign({ tmp: nowISO() }, body));
        const req = http.request({
            hostname: '127.0.0.1', port: 3000, path: path, method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
        }, (res) => {
            let data = ''; res.on('data', c => data += c);
            res.on('error', err => reject(err));
            res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { reject(e); } });
        });
        const timer = setTimeout(() => req.destroy(new Error(`Collector request timed out: ${path}`)), COLLECTOR_TIMEOUT_MS);
        req.on('close', () => clearTimeout(timer));
        req.on('error', err => { clearTimeout(timer); reject(err); }); req.write(payload); req.end();
    });
}

function apiGet(path) {
    return new Promise((resolve) => {
        const req = http.get({ hostname: '127.0.0.1', port: 3000, path: path }, (res) => {
            let data = ''; res.on('data', c => data += c);
            res.on('error', () => resolve({ draws: [] }));
            res.on('end', () => { try { resolve(JSON.parse(data)); } catch (e) { resolve({ draws: [] }); } });
        });
        const timer = setTimeout(() => req.destroy(new Error(`Collector request timed out: ${path}`)), COLLECTOR_TIMEOUT_MS);
        req.on('close', () => clearTimeout(timer));
        req.on('error', error => { clearTimeout(timer); console.error(`[Collector] ${path} failed: ${error.message}`); resolve({ draws: [] }); });
    });
}

// Every market's pick, from our own statistics (own-draw-statistics.fromDraws() for the target,
// or null when not calculated). The rules are in own-picks.js.
// Each market's rule (adaptive-rules.js): kept until its losing run beats its longest losing run of
// the last 100 draws, then switched to the rule that lost least on the 100 draws before.
// ADAPTIVE_RULES=off in the worker's environment keeps every market on its default rule (no switches).
const ADAPTIVE_RULES_ON = process.env.ADAPTIVE_RULES !== 'off';
let logicLocks = SITE_PUBLIC_MODE ? {} : liveLogic.clean(loadJSON(LIVE_LOGIC_FILE, {}));   // the owner's fixed logics
let adaptiveState = SITE_PUBLIC_MODE ? null : adaptiveRules.clean(loadJSON(ADAPTIVE_RULES_FILE, null));
// Filled at start from today's prediction history, then from the collector's draws before each prediction.
let drawArchive = SITE_PUBLIC_MODE ? [] : stayStatistics.merge(loadJSON(DRAW_ARCHIVE_FILE, []),
    predictionLog.map(p => ({ id: p.drawId, balls: p?.result?.balls })));
let latestStays = null;   // { drawId, stays } for the owner's Fast / Slow lists
let stayTracker = SITE_PUBLIC_MODE ? null : stayStatistics.cleanTracker(loadJSON(STAY_TRACKER_FILE, null));
let logicState = SITE_PUBLIC_MODE ? null : logicTracker.clean(loadJSON(LOGIC_TRACKER_FILE, null));
// Every logic's pick and record for the owner page, with the ones the live predictions use marked.
// Worked out once per draw and kept: every open overlay asks for it.
let logicBoardCache = { state: null, prediction: null, board: null };
function logicBoard(prediction) {
    if (!logicState || !prediction) return null;
    if (logicBoardCache.state !== logicState || logicBoardCache.prediction !== prediction) logicBoardCache = { state: logicState, prediction,
        board: logicTracker.summary(logicState, prediction.drawId, { ...adaptiveRules.DEFAULT, ...prediction.pred?.adaptive?.rules }, 20, prediction.pred?.after49 === true) };
    return logicBoardCache.board;
}
// Fast and Slow's counts from the logic records, which never start over (the stay tracker keeps 2,000 draws).
function lastingStays() {
    if (!logicState?.draws.length) return {};
    const all = logicTracker.totals(logicState);
    return { fast: all['betzero:FAST_STAY'], slow: all['betzero:SLOW_STAY'], since: logicState.past.since ?? logicState.draws[0][0] };
}
// The owner page's lists: the 5 fastest and 5 slowest numbers. Owner only: when Fast or Slow is
// BetZero's rule, its first 4 numbers are the pick.
function stayBoard(drawId) {
    const s = latestStays && String(latestStays.drawId) === String(drawId) ? latestStays.stays : null;
    if (!s) return null;
    const row = n => ({ number: n, avg: Math.round(s.avg[n - 1] * 10) / 10, stays: s.stays[n - 1], open: s.open[n - 1] });
    return { draws: s.draws, available: s.available, reason: s.reason,
        fastest: stayStatistics.fastest(s).slice(0, 5).map(row), slowest: stayStatistics.slowest(s).slice(0, 5).map(row),
        tracking: stayTracker ? { ...stayStatistics.trackSummary(stayTracker), ...lastingStays() } : null };
}
function rememberDraws(draws) {
    const next = stayStatistics.merge(drawArchive, draws);
    const changed = next.length !== drawArchive.length || next[next.length - 1]?.[0] !== drawArchive[drawArchive.length - 1]?.[0];
    drawArchive = next;
    if (changed) saveJSON(DRAW_ARCHIVE_FILE, drawArchive);
}
if (!SITE_PUBLIC_MODE && !ADAPTIVE_RULES_ON) console.log('[Rules] ADAPTIVE_RULES=off: every market uses its default rule.');
function currentAdaptiveRules(draws, targetDrawId) {
    const locks = liveLogic.rulesOf(logicLocks);
    if (!ADAPTIVE_RULES_ON) return { rules: { ...adaptiveRules.DEFAULT, ...locks }, record: null };
    const seed = !adaptiveState;
    try {
        const results = predictionLog.map(p => ({ drawId: Number(p.drawId),
            outcomes: p.result && typeof p.result === 'object' ? {
                betzero: p.result.betzero, bet49: p.result.bet49, rainbow: p.result.rainbow, hilo: p.result.hilo,
                totalColor: p.result.totalColor, totalColor1: p.result.totalColor1,
                betzeroSingle: betzeroSingle.outcome(betzeroSingle.recordPick(p), p.result) } : null }))
            .filter(r => Number.isSafeInteger(r.drawId) && r.drawId < Number(targetDrawId));
        const { state, switched } = adaptiveRules.update(adaptiveState, results, draws, targetDrawId, { seed, history: drawArchive, locks });
        for (const x of switched) console.log(`[Rules] ${x.market}: ${x.from} -> ${x.to} for draw ${x.drawId} (lost ${x.run} in a row; longest in the last 100 draws was ${x.longest}).`);
        adaptiveState = state;
        saveJSON(ADAPTIVE_RULES_FILE, state);
        return { rules: adaptiveRules.forRecord(state).rules, record: adaptiveRules.forRecord(state, switched, locks) };
    } catch (error) {
        console.error('[Rules] Could not update the rules; keeping the current ones:', error.message);
        const record = adaptiveRules.forRecord(adaptiveState), rules = { ...(record?.rules || adaptiveRules.DEFAULT), ...locks };
        return { rules, record: record && { ...record, rules, ...(Object.keys(locks).length ? { locked: Object.keys(locks) } : {}) } };
    }
}

// The rule behind a market's live pick for the owner: the rule, which draw of it this is (counted from the
// draw it started on), its losing run and the run that would make it switch, and the rule it replaced.
function currentRule(market, logged, drawId) {
    const adaptive = adaptiveRules.cleanRecord(logged?.adaptive), rule = adaptive?.rules?.[market];
    if (!rule) return null;
    const target = Number(drawId), switched = adaptive.switched.find(x => x.market === market);
    const open = lossReview.periods().markets[market]?.periods.slice(-1)[0];
    const startDraw = switched ? target : open && open.rule === rule ? open.startDraw : null;
    const run = adaptive.runs?.[market];
    return { rule, label: adaptiveRules.LABELS[rule], startDraw, fromStart: !switched && !!open?.fromStart,
        startTime: switched ? null : open && open.rule === rule ? open.startTime : null,
        drawOfRule: Number.isSafeInteger(startDraw) && Number.isSafeInteger(target) ? target - startDraw + 1 : null,
        run: Array.isArray(run) ? run[0] : null, locked: !!adaptive.locked?.includes(market), switchAfter: Array.isArray(run) && !adaptive.locked?.includes(market) ? run[1] + 1 : null,
        replaced: switched ? { rule: switched.from, label: adaptiveRules.LABELS[switched.from], run: switched.run } : null };
}

function computePredictions(histRaw, ownStats, targetDrawId, rules = adaptiveRules.DEFAULT) {
    const ownColours = ownStats?.available ? ownStats.colourTotals : null;
    const colorFreqs100 = { red: ownColours ? ownColours.red : 0, blue: ownColours ? ownColours.blue : 0, green: ownColours ? ownColours.green : 0 };
    // Each market uses the rule chosen for this 20-draw block (adaptive-rules.js); without one, its default.
    const rule = market => adaptiveRules.RULES[market].includes(rules?.[market]) ? rules[market] : adaptiveRules.DEFAULT[market];
    const live = adaptiveRules.picks(ownStats, targetDrawId, rules);
    const statsReason = ownPicks.usable(ownStats, targetDrawId);
    const unavailable = statsReason ? `Own statistics unavailable (${statsReason})` : null;
    const noPick = market => unavailable || `${adaptiveRules.LABELS[rule(market)]}: a tie or no pick this draw`;

    // BetZero (4 numbers) and BetZero Single (1 number): numbers expected to stay away.
    const betzeroStatus = live.betzero ? 'ACTIVE' : 'SKIP';
    const unlikely4 = (live.betzero || []).map(number => ({ number }));
    const bzSkipReason = live.betzero ? '' : noPick('betzero');
    const mainBetZero = { status: betzeroStatus, numbers: live.betzero || [], strategy: ownPicks.BETZERO_STRATEGY, rule: rule('betzero'),
        reason: bzSkipReason, sourceDrawId: Number(targetDrawId) - 1,
        conditions: live.betzero ? { rule: rule('betzero'), appearances: live.betzero.map(n => ownStats.numberCounts?.[n - 1] ?? null) } : null };
    const betzeroSinglePick = live.betzeroSingle ?? 'SKIP';

    // Bet49: one number expected to come out.
    const bet49Pick = live.bet49 || [];
    const mainBet49 = { status: live.bet49 ? 'ACTIVE' : 'SKIP', numbers: bet49Pick, strategy: `OWN_${rule('bet49')}_ONE`, rule: rule('bet49'),
        reason: live.bet49 ? '' : noPick('bet49') };

    // Rainbow and Winning Color each have their own rule; Total Color 3-way picks two colours.
    const totals = ownColours ? { red: ownColours.red, blue: ownColours.blue, green: ownColours.green } : null;
    const rainbowStatus = live.rainbow ? 'ACTIVE' : 'SKIP';
    // Rainbow's Last win skips the draw after one with ball 49; the pages and the overlay say so.
    const after49 = adaptiveRules.after49(ownStats, targetDrawId);
    const rainbowSkip49 = !live.rainbow && adaptiveRules.skips49('rainbow', rule('rainbow'), after49);
    const rbSkipReason = live.rainbow ? '' : rainbowSkip49 ? '49 came out in the last draw' : noPick('rainbow');
    const selectedColorName = live.rainbow;
    const rawColorFreq = selectedColorName ? colorFreqs100[selectedColorName] : 0;
    const topColor = { name: selectedColorName, freq: rawColorFreq, freqs: colorFreqs100, weighted: rawColorFreq };
    const pair = live.totalColor;
    // How far the pair sits from the colour left out (in wins), shown as the pick's confidence.
    const gap = totals && pair?.length === 2 ? Math.min(...pair.map(c => Math.abs(totals[c] - totals[['red', 'blue', 'green'].find(x => !pair.includes(x))]))) : 0;
    const colorRanking = pair?.length === 2 ? { status: 'ACTIVE', top2: pair, confidence: gap, gap } : { status: 'SKIP', top2: [], confidence: 0, gap: 0 };
    const totalColorPred = pair ? { ...totalColor3WayPrediction({ status: 'ACTIVE', top2: pair, confidence: gap, gap }), rule: rule('totalColor') }
        : { ...totalColor3WayPrediction(null), skipReason: noPick('totalColor') };
    const totalColor1Pred = live.totalColor1 ? { status: 'ACTIVE', top1: [live.totalColor1], rule: rule('totalColor1') } : { status: 'SKIP', top1: [] };

    // High / Low.
    const side = live.hilo;
    const hiloStatus = side ? 'ACTIVE' : 'SKIP';
    const sumRange = side || 'SKIP';
    const hlSkipReason = side ? '' : noPick('hilo');
    const oppositeStreakLimit = ownStats?.available && side ? ownStats.highLow[side === 'HIGH' ? 'l' : 'h'] : 0;

    const brainData = {
        betzero: { ...mainBetZero, selected: mainBetZero.numbers },
        bet49: mainBet49,
        rainbow: { selected: selectedColorName, freqs: colorFreqs100, maxFreq: rawColorFreq, weightedMax: rawColorFreq, strategy: `OWN_${rule('rainbow')}`, rule: rule('rainbow') },
        hilo: { targetLock: sumRange, oppositeStreakLimit, rule: rule('hilo'), analysis: { method: `OWN_HIGH_LOW_${rule('hilo')}`, counts: ownStats?.highLowCounts || null } },
        totalColor: { status: totalColorPred.status },
        statistics: { source: ownStats?.source || 'OWN_DRAWS', sourceDrawId: ownStats?.sourceDrawId ?? null,
            available: Boolean(ownStats?.available), reason: ownStats ? ownStats.reason : 'NOT_CALCULATED',
            colourWindow: ownColours ? ownColours.windowSize : 0, highLowDraws: ownStats?.highLow?.drawsCounted || 0 }
    };

    return {
        unlikely4, betzeroStatus, bzSkipReason, bet49Pick, betzeroSinglePick,
        topColor, rainbowStatus, rbSkipReason, after49, rainbowSkip49,
        totalColorPred,
        colorRanking,
        totalColor1Pred,
        sumRange, hiloStatus, oppositeStreakLimit, hlSkipReason,
        brainData
    };
}

function processUpdates(pred, actualDraw) {
    if (!pred || !actualDraw) return;
    if (processedDrawIds.has(String(actualDraw.id))) return;
    processedDrawIds.add(String(actualDraw.id));
    if (processedDrawIds.size > 100) {
        const firstKey = processedDrawIds.values().next().value;
        processedDrawIds.delete(firstKey);
    }

    var actualNums = (actualDraw.dr || '').split(',').map(Number).filter(n => n >= 1 && n <= 49);
    var actualSum = parseInt(actualDraw.total, 10) || 0;
    var actualRange = getSumRange(actualSum);

    var actualColorCounts = { red: 0, blue: 0, green: 0 };
    actualNums.forEach(n => {
        if (n !== 49) {
            let c = getBallColor(n);
            if (actualColorCounts[c] !== undefined) actualColorCounts[c]++;
        }
    });
    var maxActualCount = Math.max(actualColorCounts.red, actualColorCounts.blue, actualColorCounts.green);
    var actualTopColors = Object.keys(actualColorCounts).filter(c => actualColorCounts[c] === maxActualCount);
    
    var tcWin = false;
    if (pred.totalColorPred && pred.totalColorPred.status === 'ACTIVE') {
        tcWin = totalColorWins(pred.totalColorPred, actualNums);
    }

    const tc1Win = singleColorWins(pred.totalColor1Pred, actualNums);
    var tc2Win = false;
    if (pred.colorRanking && pred.colorRanking.status === 'ACTIVE') {
        let actualOutcomeId = actualTopColors.length === 1 ? actualTopColors[0].toLowerCase() : 'black';
        tc2Win = pred.colorRanking.top2.includes(actualOutcomeId);
    }

    var u4Win = pred.unlikely4.filter(x => new Set(actualNums).has(x.number)).length === 0;
    var bet49Active = bet49Numbers(pred.bet49Pick).length > 0;
    var bet49Win = bet49Numbers(pred.bet49Pick).some(n => actualNums.includes(n));

    var colorWin = actualNums.filter(n => getBallColor(n) === pred.topColor.name).length >= 2;
    var sumWin = pred.sumRange === actualRange;

    var unifiedWin = false;
    var unifiedStatus = 'SKIP';
    if (pred.unifiedPick) {
        unifiedStatus = 'ACTIVE';
        if (pred.unifiedPick.key === 'u4') unifiedWin = u4Win;
        else if (pred.unifiedPick.key === 'color') unifiedWin = colorWin;
        else if (pred.unifiedPick.key === 'sum') unifiedWin = sumWin;
        else if (pred.unifiedPick.key === 'totalColor') unifiedWin = tcWin;
    }

    const targetItem = predictionLog.find(p => String(p.drawId) === String(actualDraw.id));
    let savedMl = targetItem ? targetItem.mlScores : { betzero: 0, rainbow: 0, hilo: 0, totalColor: 0 };

    if (targetItem) {
        targetItem.result = {
            balls: actualNums, total: actualSum, range: actualRange,
            betzero: pred.betzeroStatus === 'SKIP' ? 'SKIP' : (u4Win ? 'WIN' : 'LOSS'),
            bet49: bet49Active ? (bet49Win ? 'WIN' : 'LOSS') : 'SKIP',
            rainbow: pred.rainbowStatus === 'SKIP' ? 'SKIP' : (colorWin ? 'WIN' : 'LOSS'),
            totalColor: pred.totalColorPred.status === 'SKIP' ? 'SKIP' : (tcWin ? 'WIN' : 'LOSS'),
            totalColor1: pred.totalColor1Pred?.status === 'ACTIVE' ? (tc1Win ? 'WIN' : 'LOSS') : 'SKIP',
            hilo: pred.hiloStatus === 'SKIP' ? 'SKIP' : (sumWin ? 'WIN' : 'LOSS')
        };
        betzeroSingle.enrich(targetItem);
        targetItem.settledAt = new Date().toISOString();
        dailyStreakArchive.recordMany([targetItem]);
        const shadowResultKeys = { u4: 'betzero', color: 'rainbow', sum: 'hilo', totalColor: 'totalColor' };
        for (const [key, resultKey] of Object.entries(shadowResultKeys)) {
            if (targetItem.mlShadow?.[key]) targetItem.mlShadow[key].outcome = targetItem.result[resultKey];
        }
        savePredictionLog(predictionLog);
        scheduleRetrainingRefresh(predictionLog.length);
    }

    var mlStreaks = loadJSON(ML_STREAKS_FILE, { u4: { current: 0, worst: 0, w: 0, l: 0 }, color: { current: 0, worst: 0, w: 0, l: 0 }, sum: { current: 0, worst: 0, w: 0, l: 0 }, totalColor: { current: 0, worst: 0, w: 0, l: 0 } });
    
    const updateMLStreak = (key, score, won, status) => {
        if (status === 'SKIP') return;
        if (score >= 0.40) {
            if (won) {
                mlStreaks[key].w++;
                mlStreaks[key].current = 0;
            } else {
                mlStreaks[key].l++;
                mlStreaks[key].current++;
                if (mlStreaks[key].current > mlStreaks[key].worst) mlStreaks[key].worst = mlStreaks[key].current;
            }
        }
    };

    if (pred.betzeroStatus === 'ACTIVE' && pred.unlikely4.length === 4) updateMLStreak('u4', savedMl.betzero, u4Win, pred.betzeroStatus);
    if (pred.rainbowStatus === 'ACTIVE') updateMLStreak('color', savedMl.rainbow, colorWin, pred.rainbowStatus);
    if (pred.hiloStatus === 'ACTIVE') updateMLStreak('sum', savedMl.hilo, sumWin, pred.hiloStatus);
    if (pred.totalColorPred.status === 'ACTIVE') updateMLStreak('totalColor', savedMl.totalColor, tcWin, pred.totalColorPred.status);

    saveJSON(ML_STREAKS_FILE, mlStreaks);

    var s = loadJSON(STREAKS_FILE, {});
    if (!s.u4) s.u4 = { worst: 0, current: 0, consecutiveLosses: 0, cooldown: 0 };
    if (!s.bet49 || !Number.isSafeInteger(s.bet49.worst)) s.bet49 = { ...(s.bet49 || {}), worst: getBet49HistoricalLossStreaks().maximum };
    if (!s.unified) s.unified = { worst: 0, current: 0, consecutiveLosses: 0, cooldown: 0 };
    if (!s.totalColor) s.totalColor = { worst: 0, current: 0, consecutiveLosses: 0, cooldown: 0 };
    if (!s.totalColor2) s.totalColor2 = { worst: 0, current: 0, consecutiveLosses: 0, cooldown: 0 };
    if (!s.totalColor1) s.totalColor1 = { worst: 0, current: 0, consecutiveLosses: 0, cooldown: 0 };
    
    if (bet49Active) {
        if (bet49Win) globalTracker.bet49.step = 1;
        else globalTracker.bet49.step++;
    }
    if (pred.betzeroStatus === 'ACTIVE' && pred.unlikely4.length === 4) {
        updateOneStreakByMode(s, 'u4', 'SAFE', u4Win);
        if (u4Win) globalTracker.u4.step = 1; else globalTracker.u4.step++; 
    }
    if (pred.rainbowStatus === 'ACTIVE') { 
        updateOneStreakByMode(s, 'color', 'SAFE', colorWin);
        if (colorWin) globalTracker.color.step = 1; else globalTracker.color.step++; 
    }
    if (pred.totalColorPred.status === 'ACTIVE') { 
        updateOneStreakByMode(s, 'totalColor', 'SAFE', tcWin);
        if (tcWin) globalTracker.totalColor.step = 1; else globalTracker.totalColor.step++; 
    }
    if (pred.totalColor1Pred?.status === 'ACTIVE') {
        updateOneStreakByMode(s, 'totalColor1', 'SAFE', tc1Win);
        globalTracker.totalColor1.step = tc1Win ? 1 : globalTracker.totalColor1.step + 1;
    }
    if (pred.colorRanking.status === 'ACTIVE') {
        if (tc2Win) globalTracker.totalColor2.step = 1; else globalTracker.totalColor2.step++; 
    }
    if (pred.hiloStatus === 'ACTIVE') { 
        updateOneStreakByMode(s, 'sum', 'SAFE', sumWin);
        if (sumWin) globalTracker.sum.step = 1; else globalTracker.sum.step++; 
    } 
    if (unifiedStatus === 'ACTIVE') { 
        if (unifiedWin) globalTracker.unified.step = 1; else globalTracker.unified.step++; 
    }

    const applySniperReset = (trackerKey, status, won) => {
        const tracker = globalTracker[trackerKey];
        if (status === 'SKIP') return;

        const outcomeStep = won ? null : tracker.step - 1;
        for (const session of Object.values(userSessions)) {
            const config = session.config;
            const enabledMarket = trackerKey === 'unified'
                ? config.unifiedMode && Object.values(config.enabledGames).some(Boolean)
                : !config.unifiedMode && config.enabledGames[trackerKey];
            const sniper = getSniperSettings(config, trackerKey);
            if (!enabledMarket || !sniper.enabled || sniper.step < 1 || sniper.resetLosses < 1) continue;
            if (String(session.lastBetDrawId) !== String(actualDraw.id)) continue;
            const games = session.lastBetDetails?.games || [];
            const placedMarketBet = trackerKey === 'unified' ? games.length > 0 : games.includes(trackerKey);
            if (!placedMarketBet) continue;

            const state = session.sniperState[trackerKey] || (session.sniperState[trackerKey] = { losses: 0, waitingForTarget: false });
            if (won) {
                state.losses = 0;
                continue;
            }

            if (outcomeStep >= sniper.step) {
                state.losses += 1;
                if (state.losses >= sniper.resetLosses) {
                    state.losses = 0;
                    state.waitingForTarget = true;
                }
            }
        }
    };

    applySniperReset('u4', pred.betzeroStatus, u4Win);
    applySniperReset('color', pred.rainbowStatus, colorWin);
    applySniperReset('totalColor', pred.totalColorPred.status, tcWin);
    applySniperReset('totalColor2', pred.colorRanking.status, tc2Win);
    applySniperReset('totalColor1', pred.totalColor1Pred?.status, tc1Win);
    applySniperReset('sum', pred.hiloStatus, sumWin);
    applySniperReset('unified', unifiedStatus, unifiedWin);

    if (!s.u4) s.u4 = {}; s.u4.worst = Math.max(s.u4.worst || 0, getTrackingStep('betzero', globalTracker.u4.step) - 1);
    if (!s.bet49) s.bet49 = {}; s.bet49.worst = Math.max(s.bet49.worst || 0, getTrackingStep('bet49', globalTracker.bet49.step) - 1);
    if (!s.color) s.color = {}; s.color.worst = Math.max(s.color.worst || 0, getTrackingStep('rainbow', globalTracker.color.step) - 1);
    if (!s.totalColor) s.totalColor = {}; s.totalColor.worst = Math.max(s.totalColor.worst || 0, getTrackingStep('totalColor', globalTracker.totalColor.step) - 1);
    if (!s.totalColor2) s.totalColor2 = {}; s.totalColor2.worst = Math.max(s.totalColor2.worst || 0, getTrackingStep('totalColor2', globalTracker.totalColor2.step) - 1);
    if (!s.totalColor1) s.totalColor1 = {}; s.totalColor1.worst = Math.max(s.totalColor1.worst || 0, getTrackingStep('totalColor1', globalTracker.totalColor1.step) - 1);
    if (!s.sum) s.sum = {}; s.sum.worst = Math.max(s.sum.worst || 0, getTrackingStep('hilo', globalTracker.sum.step) - 1);
    if (!s.unified) s.unified = {}; s.unified.worst = Math.max(s.unified.worst || 0, getTrackingStep('unified', globalTracker.unified.step) - 1);

    saveJSON(STREAKS_FILE, s);

    let umPredStr = 'SKIP';
    if (pred.unifiedPick) {
        let gName = pred.unifiedPick.key === 'u4' ? 'BetZero' : pred.unifiedPick.key === 'color' ? 'Rainbow' : pred.unifiedPick.key === 'totalColor' ? 'TotalColor3W' : 'HiLo';
        let pickVal = pred.unifiedPick.key === 'u4' 
            ? pred.unlikely4.map(x => x.number).join(' ') 
            : pred.unifiedPick.key === 'color' 
                ? pred.topColor.name.toUpperCase() 
                : pred.unifiedPick.key === 'totalColor'
                    ? getTotalColorTargets(pred.totalColorPred).map(totalColorName).join(' & ')
                    : pred.sumRange;
        umPredStr = `${gName}: ${pickVal}`;
    }

    pushToGoogleSheet({
        drawId: actualDraw.id, 
        drawDate: new Date().toISOString(), 
        actualBalls: actualNums.join(','),
        
        bzPred: pred.betzeroStatus === 'SKIP' ? 'SKIP' : pred.unlikely4.map(x => x.number).join(' '),
        bet49Pred: bet49Active ? pred.bet49Pick : 'SKIP',
        rbPred: pred.rainbowStatus === 'SKIP' ? 'SKIP' : pred.topColor.name, 
        tcPred: pred.totalColorPred.status === 'SKIP' ? 'SKIP' : getTotalColorTargets(pred.totalColorPred).map(totalColorName).join(' & '),
        hlPred: pred.hiloStatus === 'SKIP' ? 'SKIP' : pred.sumRange, 
        
        bzStep: globalTracker.u4.step, 
        bet49Step: globalTracker.bet49.step,
        rbStep: globalTracker.color.step, 
        tcStep: globalTracker.totalColor.step, 
        hlStep: globalTracker.sum.step, 
        
        bzResult: pred.betzeroStatus === 'SKIP' ? 'SKIP' : (u4Win ? 'WIN' : 'LOSS'),
        bet49Result: bet49Active ? (bet49Win ? 'WIN' : 'LOSS') : 'SKIP',
        rbResult: pred.rainbowStatus === 'SKIP' ? 'SKIP' : (colorWin ? 'WIN' : 'LOSS'),
        tcResult: pred.totalColorPred.status === 'SKIP' ? 'SKIP' : (tcWin ? 'WIN' : 'LOSS'),
        hlResult: pred.hiloStatus === 'SKIP' ? 'SKIP' : (sumWin ? 'WIN' : 'LOSS'),
        
        bzMLRec: savedMl.betzero >= 0.50 ? 'ENTER' : 'HOLD', 
        bzMLScore: `${(savedMl.betzero * 100).toFixed(0)}%`, 
        bzMLStreak: mlStreaks.u4.current, 
        bzMLWorst: mlStreaks.u4.worst,

        rbMLRec: pred.rainbowStatus === 'ACTIVE' ? 'ENTER' : 'HOLD', 
        rbMLScore: `${(savedMl.rainbow * 100).toFixed(0)}%`, 
        rbMLStreak: mlStreaks.color.current, 
        rbMLWorst: mlStreaks.color.worst,

        hlMLRec: savedMl.hilo >= 0.55 ? 'ENTER' : 'HOLD', 
        hlMLScore: `${(savedMl.hilo * 100).toFixed(0)}%`, 
        hlMLStreak: mlStreaks.sum.current, 
        hlMLWorst: mlStreaks.sum.worst,
        
    });

    const periodMaxLosses = getPublicMarketMaxLosses();
    const periodCurrentWins = getPublicMarketCurrentWins();
    const summaryLossStats = calculateSummaryLossStats(predictionLog, PUBLIC_MARKET_RESULT_KEYS, getMarketStatsResetAt());
    const settledSummaryLabels = getRecordSummaryModel(targetItem);
    const strategyStats = calculateStrategyStats(predictionLog, getMarketStatsResetAt());
    const trackerToPublicMarket = {
        u4: 'betzero',
        bet49: 'bet49',
        color: 'rainbow',
        sum: 'hilo',
        totalColor: 'totalColor',
        totalColor2: 'totalColor2', totalColor1: 'totalColor1',
        unified: 'unified'
    };
    const resultLine = (name, active, won, pick, trackerKey) => {
        const marketKey = trackerToPublicMarket[trackerKey];
        return resultBlock({
            name, active, won, pick,
            step: getTrackingStep(marketKey, globalTracker[trackerKey].step),
            maxLosses: periodMaxLosses[marketKey] || 0,
            currentWinStreak: periodCurrentWins[marketKey],
            strategy: getSelectedStrategy(targetItem?.adaptiveStrategies, marketKey, pred.unifiedPick?.key),
            summary: settledSummaryLabels[marketKey],
            summaryStats: summaryLossStats[marketKey], strategyStats: strategyStats[marketKey]
        });
    };

    const betzeroPick = pred.betzeroStatus === 'ACTIVE' && pred.unlikely4.length === 4
        ? pred.unlikely4.map(item => `${getBallEmoji(item.number)} ${item.number}`).join(' ')
        : '';
    const bet49PickText = bet49Active ? bet49Numbers(pred.bet49Pick).map(n => `${getBallEmoji(n)} ${n}`).join(' ') : '';
    const colorEmojis = { red: '🔴', blue: '🔵', green: '🟢', yellow: '🟡', black: '⚫' };
    const rainbowPick = pred.rainbowStatus === 'ACTIVE'
        ? `${colorEmojis[pred.topColor.name] || '⚪'} ${pred.topColor.name.toUpperCase()}`
        : '';
    const tcPick = pred.totalColorPred.status === 'ACTIVE'
        ? getTotalColorTargets(pred.totalColorPred).map(color => `${colorEmojis[color] || '⚪'} ${totalColorName(color)}`).join(' + ')
        : '';
    const tc2Pick = pred.colorRanking.status === 'ACTIVE'
        ? pred.colorRanking.top2.map(color => `${colorEmojis[color] || '⚪'} ${color.toUpperCase()}`).join(' + ')
        : '';
    const tc1Pick = pred.totalColor1Pred?.status === 'ACTIVE'
        ? pred.totalColor1Pred.top1.map(color => `${colorEmojis[color] || '⚪'} ${totalColorName(color)}`).join(' + ')
        : '';
    const hiloPick = pred.hiloStatus === 'ACTIVE' ? pred.sumRange : '';
    const unifiedName = pred.unifiedPick
        ? ({ u4: 'BetZero', color: 'Rainbow', sum: 'High / Low', totalColor: 'Total Color 3-way' })[pred.unifiedPick.key] || pred.unifiedPick.key
        : '';
    const unifiedPickText = pred.unifiedPick
        ? ({
            u4: betzeroPick,
            color: rainbowPick,
            sum: hiloPick,
            totalColor: tcPick
        })[pred.unifiedPick.key] || ''
        : '';

    var groupReportLines = [
        `🏁 <b>RESULT · DRAW #${actualDraw.id}</b>`,
        `🎱 <b>Numbers:</b> ${actualNums.map(n => getBallEmoji(n) + ' ' + n).join('  ')}`,
        `📊 <b>Total:</b> ${actualSum} · <b>Range:</b> ${actualRange}`,
        '',
        '<b>MARKET RESULTS</b>',
        '',
        resultLine('🔵 BetZero', pred.betzeroStatus === 'ACTIVE' && pred.unlikely4.length === 4, u4Win, betzeroPick, 'u4'),
        '',
        resultLine('🎯 Bet49', bet49Active, bet49Win, bet49PickText, 'bet49'),
        '',
        resultLine('🌈 Rainbow', pred.rainbowStatus === 'ACTIVE', colorWin, rainbowPick, 'color'),
        '',
        resultLine('🎨 Total Color · 3-way', pred.totalColorPred.status === 'ACTIVE', tcWin, tcPick, 'totalColor'),
        '',
        resultLine('🎨 Winning Color', pred.totalColor1Pred?.status === 'ACTIVE', tc1Win, tc1Pick, 'totalColor1'),
        '',
        resultLine('📊 High / Low', pred.hiloStatus === 'ACTIVE', sumWin, hiloPick, 'sum')
    ];
    const strategyMarkets = ['betzero', 'rainbow'].filter(market =>
        getSelectedStrategy(targetItem?.adaptiveStrategies, market));
    groupReportLines.push('', resultLegend(strategyMarkets, groupReportLines.some(line => line.includes('Summary max:'))));
    sendTelegram(groupReportLines.join('\n')).catch(() => {});
}

function evaluateSessionBets(clientId, session, pLogItem) {
    if (!session.lastBetDetails || !session.lastBetDrawId) return;
    if (String(session.lastBetDrawId) !== String(pLogItem.drawId)) return;

    const details = session.lastBetDetails;
    const r = pLogItem.result;
    if (!r) return;
    automationControl.settle(session, pLogItem);
    tradingRuns.observe(session);

    // A game playing its own chosen logic is settled on the pick it placed, not on the shared result:
    // true or false, or null for a game that played the live prediction.
    // (betzeroNumbers: a BetZero test bet placed just before this version.)
    const ownWin = key => logicPlay.won(key, details.ownPicks?.[key] ?? (key === 'u4' ? details.betzeroNumbers : null), r.balls);

    // Pre-midnight bets settle outside processUpdates after their public history is
    // cleared. Still apply their actual outcome to this session's sniper cycle.
    if (dailyPendingSettlements.includes(pLogItem)) {
        const markets = { u4: 'betzero', bet49: 'bet49', color: 'rainbow', sum: 'hilo',
            totalColor: 'totalColor', totalColor2: 'totalColor2', totalColor1: 'totalColor1', unified: 'unified' };
        const trackers = session.config.unifiedMode ? ['unified'] : (details.games || []);
        for (const tracker of trackers) {
            if (tracker === 'bet49') continue; // Settled below using the numbers actually placed.
            const market = markets[tracker];
            const sniper = getSniperSettings(session.config, tracker);
            if (!market || !sniper.enabled || sniper.step < 1 || sniper.resetLosses < 1) continue;
            const state = session.sniperState[tracker] ||= { losses: 0, waitingForTarget: false };
            const own = ownWin(tracker), outcome = own === null ? r[market] : own ? 'WIN' : 'LOSS';
            if (outcome === 'WIN') state.losses = 0;
            else if (outcome === 'LOSS' && Number(pLogItem.steps?.[market]) >= sniper.step) {
                state.losses++;
                if (state.losses >= sniper.resetLosses) {
                    state.losses = 0;
                    state.waitingForTarget = true;
                }
            }
        }
    }

    session.lastBetDrawId = null;
    session.lastBetDetails = null;

    let userHadWin = false;
    const won = (key, market) => ownWin(key) ?? r[market] === 'WIN';
    const u4Win = won('u4', 'betzero'), colorWin = won('color', 'rainbow'), sumWin = won('sum', 'hilo'), tc1Win = won('totalColor1', 'totalColor1');
    const tcWin = details.colorSelections ? details.colorSelections.totalColor.includes(getTotalColorOutcome(r.balls)) : won('totalColor', 'totalColor');
    const tc2Win = details.colorSelections ? (details.colorSelections.totalColor2 || []).includes(getTotalColorOutcome(r.balls)) : r.totalColor2 === 'WIN';
    const placedBet49 = bet49Numbers(details.bet49Numbers ?? pLogItem.predicted.bet49);
    const bet49Hits = placedBet49.filter(n => (r.balls || []).map(Number).includes(n)).length;
    const bet49Win = bet49Hits > 0;
    // Count one settled draw, not one loss per number. Partial placements use
    // their actual numbers; paused/unplayed draws cannot reset this cycle.
    if (!session.config.unifiedMode && details.games?.includes('bet49') && placedBet49.length) {
        const sniper = getSniperSettings(session.config, 'bet49');
        if (sniper.enabled && sniper.step >= 1 && sniper.resetLosses >= 1) {
            const state = session.sniperState.bet49 ||= { losses: 0, waitingForTarget: false };
            if (bet49Win) state.losses = 0;
            else if (++state.losses >= sniper.resetLosses) {
                state.losses = 0;
                state.waitingForTarget = true;
            }
        }
    }


    const creditVirtual = (key, stake, odds) => {
        if (!stake || stake <= 0) return;
        const payout = Math.round(stake * odds);
        session.stats.virtualBalance = Math.round(session.stats.virtualBalance + payout);
    };

    const rolloverWin = !!details.rollover && !(r.balls || []).map(Number).includes(details.rollover.number);
    if ((details.games && details.games.length > 0) || details.rollover) {
        if (rolloverWin) { creditVirtual('rollover', details.rollover.stake, betzeroRollover.ODDS); userHadWin = true; }
        if (details.games.includes('u4') && u4Win) { creditVirtual('u4', details.stakes.u4, details.odds.u4 || 1.65); userHadWin = true; }
        if (details.games.includes('bet49') && bet49Win) { creditVirtual('bet49', details.stakes.bet49 * bet49Hits, details.odds.bet49 || 7.8); userHadWin = true; }
        if (details.games.includes('color') && colorWin) { creditVirtual('color', details.stakes.color, details.odds.color || 1.50); userHadWin = true; }
        if (details.games.includes('sum') && sumWin) { creditVirtual('sum', details.stakes.sum, details.odds.sum || 2.00); userHadWin = true; }
        if (details.games.includes('totalColor') && tcWin) { creditVirtual('totalColor', details.stakes.totalColor, details.odds.totalColor || 3.8); userHadWin = true; }
        if (details.games.includes('totalColor1') && tc1Win) { creditVirtual('totalColor1', details.stakes.totalColor1, 3.8); userHadWin = true; }
        if (details.games.includes('totalColor2') && tc2Win) { creditVirtual('totalColor2', details.stakes.totalColor2, details.odds.totalColor2 || 3.8); userHadWin = true; }

        if (userHadWin) {
            session.stats.currentLossStreak = 0;
            session.stats.currentWinStreak++;
            if (session.stats.currentWinStreak > session.stats.maxWinStreak) session.stats.maxWinStreak = session.stats.currentWinStreak;
        } else {
            session.stats.currentWinStreak = 0;
            session.stats.currentLossStreak++;
            if (session.stats.currentLossStreak > session.stats.maxLossStreak) session.stats.maxLossStreak = session.stats.currentLossStreak;
        }
    }

    if (session.stats.initialVirtualBalance != null) {
        session.stats.totalReturned = Math.round(session.stats.virtualBalance - session.stats.initialVirtualBalance);
    }
    memberMoney.count(session);

    session.balanceVerification.pendingWinSync = false;
    session.balanceVerification.refreshClicked = false;
    enforceSessionLimits(session);

    let progBar = '';
    if (session.config.takeProfit > 0) {
        let pct = Math.max(0, Math.min(100, (session.stats.totalReturned / session.config.takeProfit) * 100));
        let blocks = Math.floor(pct / 10);
        progBar = `\n🎯 <b>Daily Goal:</b> [${'█'.repeat(blocks)}${'░'.repeat(10 - blocks)}] ${pct.toFixed(0)}% (₦${session.stats.totalReturned.toLocaleString()} / ₦${session.config.takeProfit.toLocaleString()})`;
    }
    
    let cbStr = '';
    let highestCb = Math.max(session.cooldowns.unified || 0, session.cooldowns.u4 || 0, session.cooldowns.color || 0, session.cooldowns.sum || 0, session.cooldowns.totalColor || 0, session.cooldowns.totalColor2 || 0);
    if (highestCb > Number(pLogItem.drawId)) {
        let drawsLeft = highestCb - Number(pLogItem.drawId);
        cbStr = `\n🛡️ <b>Circuit Breaker Active:</b> Skipping ${drawsLeft} draws`;
    }

    let displayWins = session.stats.wins + (userHadWin ? 1 : 0);
    let displayLosses = session.stats.losses + (!userHadWin ? 1 : 0);

    const balString = `\n------------------------------------\n📊 <b>Session P/L:</b> ${session.stats.totalReturned >= 0 ? '+' : '-'}₦${Math.abs(session.stats.totalReturned).toLocaleString()}${progBar}\n📈 <b>Record:</b> ${displayWins} Wins | ${displayLosses} Losses${cbStr}\n🔥 <b>Max Win Streak:</b> ${session.stats.maxWinStreak}\n💀 <b>Max Loss Streak:</b> ${session.stats.maxLossStreak}\n\n👤 <b>USER ID:</b> <code>${clientId}</code>\n💳 <b>VIRTUAL BAL:</b> ${session.stats.virtualBalance > 0 ? `₦${session.stats.virtualBalance.toLocaleString()}` : 'Syncing...'} | Live: ₦${(session.stats.liveAccountBalance||0).toLocaleString()}`;

    // Follow best against luck: the one market played this draw settles against the shared shortfall;
    // the market's own steps are not used.
    const bestBet = session.config.followBestLuck === true && session.bestLuck?.pending
        && String(session.bestLuck.pending.drawId) === String(pLogItem.drawId) && details.games?.includes(session.bestLuck.pending.key)
        ? session.bestLuck.pending : null;
    if (bestBet) {
        const bl = session.bestLuck, key = bestBet.key;
        const won = key === 'totalColor1' ? tc1Win : key === 'u4' ? u4Win : key === 'bet49' ? bet49Win : key === 'color' ? colorWin : key === 'sum' ? sumWin : tcWin;
        const unit = Number(details.stakes?.[key]) || 0;
        const count = key === 'bet49' ? Math.max(1, placedBet49.length) : key === 'totalColor' ? (details.colorSelections?.totalColor?.length || 3) : 1;
        const odds = session.wallets[key].odds;
        const { spent, returned } = bestAgainstLuck.settle(bl, { unit, count, odds, won });
        bl.lastKey = key; bl.lastStake = spent; bl.lastDrawId = String(pLogItem.drawId); delete bl.pending;
        if (won) { session.stats.wins++; session.stats.lastResult = 'win'; } else { session.stats.losses++; session.stats.lastResult = 'loss'; }
        session.stats.betsPlaced++; session.stats.lastStake = spent; session.stats.lastOdds = odds;
        if (session.config.telegramChatId) {
            const name = bestAgainstLuck.NAME[key];
            sendSessionDM(session, won
                ? `✅ <b>WIN — ${name}</b> (best against luck)\n💰 Staked ₦${spent.toLocaleString()}, returned ₦${Math.round(returned).toLocaleString()}\n${bl.deficit > 0 ? `📉 Still to recover: <b>₦${bl.deficit.toLocaleString()}</b>` : '🔄 Shortfall cleared: back to base stakes.'}${balString}`
                : `❌ <b>LOSS — ${name}</b> (best against luck)\n💸 Staked ₦${spent.toLocaleString()}\n📉 To recover: <b>₦${bl.deficit.toLocaleString()}</b> | Losses in a row: <b>${bl.step - 1}</b>${balString}`).catch(() => {});
        }
    } else if (session.config.unifiedMode) {
        const mState = session.masterState;
        const playedKey = mState.lastGamePlayed;
        
        if (playedKey) {
            const isWin = playedKey === 'u4' ? u4Win : playedKey === 'color' ? colorWin : playedKey === 'totalColor' ? tcWin : sumWin;
            const playedOdds = session.wallets[playedKey].odds;
            const gLabel = playedKey === 'u4' ? '🎯 BetZero' : playedKey === 'color' ? '🌈 Rainbow' : playedKey === 'totalColor' ? '🎨 TC (3W)' : '📊 Hi/Lo';
            const currentStake = mState.lastStake;
            const displayStake = playedKey === 'totalColor' ? currentStake * 3 : currentStake;

            const state = session.martingaleState[playedKey];
            
            if (isWin && ((session.config.bzRbRollover && (playedKey === 'u4' || playedKey === 'color')) || (session.config.hiloRollover && playedKey === 'sum')) && state && !state.isRollover) {
                state.isRollover = true;
                state.rolloverStake = Math.round(currentStake * playedOdds);
                
                if (session.config.telegramChatId) {
                    sendSessionDM(session, `🔥 <b>UNIFIED WIN! PREPARING ROLLOVER!</b> — ${gLabel}\n💰 Base Stake Won: <b>₦${currentStake.toLocaleString()}</b>\n⏩ Next Stake (Rollover): <b>₦${state.rolloverStake.toLocaleString()}</b>${balString}`).catch(() => {});
                }
            } 
            else if (isWin && playedKey === 'totalColor' && session.config.tc3Rollover) {
                state.rolloverStage = (state.rolloverStage || 0) + 1;
                
                if (state.rolloverStage < session.config.tc3RolloverTarget) {
                    state.isRollover = true;
                    state.rolloverStake = Math.floor((currentStake * playedOdds) / 3);
                    let totalCompoundCost = state.rolloverStake * 3;
                    
                    session.stats.wins++; session.stats.lastResult = 'win';
                    mState.active = false; mState.step = 1; mState.deficit = 0; mState.lastGamePlayed = null;
                    session.userTracker.unified = { step: 1 };

                    if (session.config.telegramChatId) {
                        sendSessionDM(session, `🔥 <b>UNIFIED TC3 WIN! COMPOUND HELD (Stage ${state.rolloverStage}/${session.config.tc3RolloverTarget})</b> — ${gLabel}\n💰 Payout Won: <b>₦${Math.round(currentStake * playedOdds).toLocaleString()}</b>\n⏩ Next Rollover Risk (On Next TC3 Trigger): <b>₦${totalCompoundCost.toLocaleString()}</b>${balString}`).catch(() => {});
                    }
                } else {
                    session.stats.wins++; session.stats.lastResult = 'win';
                    state.isRollover = false; state.active = false; state.localStep = 1; state.rolloverStage = 0;
                    mState.active = false; mState.step = 1; mState.deficit = 0; mState.lastGamePlayed = null;
                    session.userTracker.unified = { step: 1 };
                    
                    if (session.config.telegramChatId) {
                        sendSessionDM(session, `✅ <b>UNIFIED TC3 TARGET SECURED! (Stage ${session.config.tc3RolloverTarget} Hit)</b> — ${gLabel}\n💰 Payout Banked: <b>₦${Math.round(currentStake * playedOdds).toLocaleString()}</b>\n🔄 Resetting to Base Risk!${balString}`).catch(() => {});
                    }
                }
            }
            else if (isWin) {
                session.stats.wins++; session.stats.lastResult = 'win';
                const wasRollover = state ? state.isRollover : false;
                if (state) {
                    state.isRollover = false;
                    if (playedKey === 'totalColor') state.rolloverStage = 0;
                }
                mState.active = false; mState.step = 1; mState.deficit = 0; mState.lastGamePlayed = null;
                session.userTracker.unified = { step: 1 };

                const winMsg = wasRollover ? `✅ <b>UNIFIED ROLLOVER COMPOUND SECURED!</b>` : `✅ <b>UNIFIED WIN!</b>`;

                if (session.config.telegramChatId) {
                    sendSessionDM(session, `${winMsg} — ${gLabel}\n💰 Stake: <b>₦${displayStake.toLocaleString()}</b>\n🔄 Master Deficit Reset to <b>₦0</b>${balString}`).catch(() => {});
                }
            } else {
                const wasRolloverFailure = (state && state.isRollover);
                if (state) {
                    state.isRollover = false;
                    if (playedKey === 'totalColor') state.rolloverStage = 0;
                }

                session.stats.losses++; session.stats.lastResult = 'loss';
                mState.deficit += displayStake; mState.step++; mState.active = true;
                session.userTracker.unified = { step: mState.step };

                if (session.config.cbMaxLosses > 0 && (mState.step - 1) % session.config.cbMaxLosses === 0) {
                    if (session.config.shadowMode) {
                        mState.inShadowMode = true;
                        if (session.config.telegramChatId) {
                            sendSessionDM(session, `🛡️ <b>SHADOW MODE ACTIVATED!</b>\n\n⚠️ Reached <b>${session.config.cbMaxLosses} consecutive losses</b> in Unified Master.\n👻 Live betting suspended. Bot is tracking virtual setups and will resume on the next confirmed win.` + balString).catch(() => {});
                        }
                    } else {
                        session.cooldowns.unified = Number(pLogItem.drawId) + session.config.cbCooldown;
                        if (session.config.telegramChatId) {
                            sendSessionDM(session,
                                `🛡️ <b>CIRCUIT BREAKER TRIGGERED!</b>\n\n` +
                                `⚠️ Reached <b>${session.config.cbMaxLosses} consecutive losses</b> in Unified Master mode.\n` +
                                `⏳ Automation is skipping the next <b>${session.config.cbCooldown} draws</b> to protect your bankroll.\n` +
                                `🕒 Auto-resuming at Draw #${session.cooldowns.unified + 1}` +
                                balString
                            ).catch(() => {});
                        }
                    }
                }

                if (session.config.telegramChatId) {
                    const lossType = wasRolloverFailure ? '❌ <b>UNIFIED ROLLOVER FAILED</b>' : '❌ <b>UNIFIED LOSS</b>';
                    sendSessionDM(session, `${lossType} — ${gLabel}\n💸 Stake: <b>₦${displayStake.toLocaleString()}</b>\n📉 Current Master Deficit: <b>₦${mState.deficit.toLocaleString()}</b> | Next Master Step: <b>Step ${mState.step}</b>${balString}`).catch(() => {});
                }
            }
            session.stats.betsPlaced++; session.stats.lastStake = displayStake; session.stats.lastOdds = playedOdds;
        }
    } else {
        ['u4', 'bet49', 'color', 'sum', 'totalColor', 'totalColor1'].forEach(key => {
            const state = session.martingaleState[key];
            if ((state.active && session.config.enabledGames[key]) || (key === 'totalColor1' && details.games?.includes(key))) {
                if (!details.games?.includes(key)) return;
                const activeWin = key === 'totalColor1' ? tc1Win : key === 'u4' ? u4Win : key === 'bet49' ? bet49Win : key === 'color' ? colorWin : key === 'sum' ? sumWin : key === 'totalColor' ? tcWin : tc2Win;
                
                const own = ownWin(key) !== null;
                if (key === 'u4' && !own && pLogItem.predicted.betzero === 'SKIP') return;
                if (key === 'bet49' && !placedBet49.length) return;
                if (key === 'color' && !own && pLogItem.predicted.rainbow === 'SKIP') return;
                if (key === 'sum' && !own && pLogItem.predicted.hilo === 'SKIP') return;
                if (key === 'totalColor' && !own && pLogItem.predicted.totalColor.status === 'SKIP') return;
                if (key === 'totalColor2' && pLogItem.predicted.totalColor2.status === 'SKIP') return;
                if (key === 'totalColor1' && !own && pLogItem.predicted.totalColor1?.status !== 'ACTIVE') return;

                let calc = getMartingaleStake(clientId, key, state.localStep);
                const displayStake = key === 'bet49' ? Number(details.stakes.bet49 || 0) * placedBet49.length : (key === 'totalColor') ? (calc.stake * 3) : (key === 'totalColor2') ? (calc.stake * 2) : calc.stake;
                const gLabel = key === 'totalColor1' ? 'Winning Color' : key === 'u4' ? '🎯 BetZero' : key === 'bet49' ? '🟠 Bet49' : key === 'color' ? '🌈 Rainbow' : key === 'sum' ? '📊 Hi/Lo' : key === 'totalColor' ? '🎨 TC (3W)' : '🎭 TC (2W)';

                accumulatingProfit.settle(session, key, pLogItem.drawId, activeWin, details.stakes[key]);
                if (key === 'bet49') {
                    if (activeWin) { state.cycleLosses = 0; state.cycleBets = 0; state.cycleBase = null; state.cycleMode = null; }
                    else { state.cycleLosses = (state.cycleLosses || 0) + Number(details.stakes.bet49 || 0) * placedBet49.length; state.cycleBets = (state.cycleBets || 0) + 1; }
                }
                if (key === 'totalColor1') {
                    if (activeWin) {
                        state.cycleLosses = 0; state.cycleBets = 0;
                        state.cycleBase = null; state.cycleMode = null;
                    } else {
                        state.cycleLosses = (state.cycleLosses || 0) + Number(details.stakes.totalColor1 || 0);
                        state.cycleBets = (state.cycleBets || 0) + 1;
                    }
                }
                if (activeWin) {
                    // BetZero / Rainbow rollover covers those two; High / Low has its own setting.
                    if (((key === 'u4' || key === 'color') && session.config.bzRbRollover || key === 'sum' && session.config.hiloRollover) && !state.isRollover) {
                        state.isRollover = true;
                        state.rolloverStake = Math.round(calc.stake * calc.odds);
                        
                        if (session.config.telegramChatId) {
                            sendSessionDM(session, `🔥 <b>WIN! PREPARING ROLLOVER!</b> — ${gLabel}\n💰 Base Stake Won: <b>₦${displayStake.toLocaleString()}</b>\n⏩ Next Stake (Rollover): <b>₦${state.rolloverStake.toLocaleString()}</b>${balString}`).catch(() => {});
                        }
                    } 
                    else if (key === 'totalColor' && session.config.tc3Rollover) {
                        state.rolloverStage = (state.rolloverStage || 0) + 1;
                        
                        if (state.rolloverStage < session.config.tc3RolloverTarget) {
                            state.isRollover = true;
                            state.rolloverStake = Math.floor((calc.stake * calc.odds) / 3);
                            let totalCompoundCost = state.rolloverStake * 3;
                            
                            if (session.config.telegramChatId) {
                                sendSessionDM(session, `🔥 <b>TC3 WIN! FULL COMPOUNDING (Stage ${state.rolloverStage}/${session.config.tc3RolloverTarget})</b> — ${gLabel}\n💰 Payout Won: <b>₦${Math.round(calc.stake * calc.odds).toLocaleString()}</b>\n⏩ Next Total Risk: <b>₦${totalCompoundCost.toLocaleString()}</b>${balString}`).catch(() => {});
                            }
                        } else {
                            session.stats.wins++; session.stats.lastResult = 'win';
                            state.isRollover = false; state.active = false; state.localStep = 1; state.rolloverStage = 0;
                            session.userTracker[key].step = 1;
                            
                            if (session.config.telegramChatId) {
                                sendSessionDM(session, `✅ <b>TC3 TARGET SECURED! (Stage ${session.config.tc3RolloverTarget} Hit)</b> — ${gLabel}\n💰 Payout Banked: <b>₦${Math.round(calc.stake * calc.odds).toLocaleString()}</b>\n🔄 Resetting to Base Risk!${balString}`).catch(() => {});
                            }
                        }
                    } else {
                        session.stats.wins++; session.stats.lastResult = 'win';
                        const wasRollover = state.isRollover;
                        state.isRollover = false; state.active = false; state.localStep = 1; state.rolloverStage = 0;
                        session.userTracker[key].step = 1;

                        const winMsg = wasRollover ? `✅ <b>ROLLOVER COMPOUND SECURED!</b>` : `✅ <b>WIN! TARGET SECURED!</b>`;

                        if (session.config.telegramChatId) {
                            sendSessionDM(session, `${winMsg} — ${gLabel}\n💰 Stake Executed: <b>₦${displayStake.toLocaleString()}</b>\n🔄 Sequence Reset to Step 1!${balString}`).catch(() => {});
                        }
                    }
                } else {
                    const wasRolloverFailure = state.isRollover;
                    if (wasRolloverFailure) {
                        state.isRollover = false; 
                        state.rolloverStage = 0;
                    }
                    
                    session.stats.losses++; session.stats.lastResult = 'loss';
                    state.localStep++;
                    session.userTracker[key].step = state.localStep;

                    let consecutiveLosses = state.localStep - 1;
                    
                    if (session.config.cbMaxLosses > 0 && consecutiveLosses > 0 && (consecutiveLosses % session.config.cbMaxLosses === 0)) {
                        if (session.config.shadowMode) {
                            state.inShadowMode = true;
                            if (session.config.telegramChatId) {
                                sendSessionDM(session, `🛡️ <b>SHADOW MODE ACTIVATED!</b> (${gLabel})\n\n⚠️ Reached <b>${session.config.cbMaxLosses} consecutive losses</b>.\n👻 Live betting suspended. Resuming upon next virtual win.` + balString).catch(() => {});
                            }
                        } else {
                            session.cooldowns[key] = Number(pLogItem.drawId) + session.config.cbCooldown;
                            if (session.config.telegramChatId) {
                                sendSessionDM(session,
                                    `🛡️ <b>CIRCUIT BREAKER TRIGGERED!</b> (${gLabel})\n\n` +
                                    `⚠️ Reached <b>${session.config.cbMaxLosses} consecutive losses</b>.\n` +
                                    `⏳ Automation is skipping the next <b>${session.config.cbCooldown} draws</b> on this market.\n` +
                                    `🕒 Auto-resuming at Draw #${session.cooldowns[key] + 1}` +
                                    balString
                                ).catch(() => {});
                            }
                        }
                    }

                    if (session.config.telegramChatId) {
                        const lossType = wasRolloverFailure ? '❌ <b>ROLLOVER FAILED</b>' : '❌ <b>LOSS</b>';
                        sendSessionDM(session, `${lossType} — ${gLabel}\n💸 Failed Stake: <b>₦${displayStake.toLocaleString()}</b> | Next Local Step: <b>${state.localStep}</b>${balString}`).catch(() => {});
                    }
                }
                session.stats.betsPlaced++; session.stats.lastStake = displayStake; session.stats.lastOdds = calc.odds;
            }
        });
    }
    session.stats.settledDraws = (session.stats.settledDraws || 0) + 1;
    automationStrategy.settle(session, pLogItem, details, predictionLog, automationStrategy.needsOlder(session) ? olderDraws.latest() : null);
}

let tickInProgress = false, tickStartedAt = 0, tickStallLoggedAt = 0;
// A tick that is still running after two minutes is stuck: say so once a minute, so a frozen
// worker shows in the log instead of just going quiet.
setInterval(() => {
    if (!tickInProgress || Date.now() - tickStartedAt < 120000 || Date.now() - tickStallLoggedAt < 60000) return;
    tickStallLoggedAt = Date.now();
    console.error(`[ERROR] Tick has been running for ${Math.round((Date.now() - tickStartedAt) / 1000)}s; predictions are paused until it finishes.`);
}, 15000).unref();
async function tick() {
    if (tickInProgress) return;
    tickInProgress = true;
    tickStartedAt = Date.now();
    try {
        checkDailyHistoryReset();
        for (const id of disabledManagedSessions(Object.keys(userSessions))) {
            userSessions[id].stats.isHalted = true;
            userSessions[id].stats.haltReason = 'Extension access revoked or unavailable';
        }
        flushTelegramPredictionOutbox().catch(error => {
            console.error('[Telegram] Prediction outbox could not be flushed:', error.message || error);
        });
        var tlRaw = await apiPost('/Games/Balls49/TimeLeft', { gameId: GAME_ID }).catch(() => null);
        var nextId = String((tlRaw && tlRaw.data) ? tlRaw.data.id : '');
        var drawDate = ((tlRaw && tlRaw.data) ? tlRaw.data.drawDate : '').replace('T', ' ').slice(0, 16);
        
        var timeLeft = 45;
        if (tlRaw && tlRaw.data && typeof tlRaw.data.timeLeft !== 'undefined') {
            timeLeft = parseInt(tlRaw.data.timeLeft, 10);
        }
        if (isNaN(timeLeft)) timeLeft = 45;

        const authoritativeTimeLeft = Number(tlRaw?.data?.timeLeft);
        if (nextId && Number.isFinite(authoritativeTimeLeft) && authoritativeTimeLeft >= 0) {
            publicClock = {
                drawId: nextId,
                timeLeftSeconds: Math.floor(authoritativeTimeLeft),
                drawDate: tlRaw.data.drawDate || null,
                observedAt: Date.now()
            };
        }

        if (!nextId) return;
        
        for (const clientId in userSessions) {
            const session = userSessions[clientId];
            if (enforceSessionLimits(session)) continue;
            if (session.betExecutionClaim && dailyPendingSettlements.some(record => String(record.drawId) === String(session.betExecutionClaim.drawId))) continue;
            // 🛡️ SHADOW MODE LOGIC (Updated for Deficit Recovery)
            if (session.config.shadowMode) {
                ['u4', 'bet49', 'color', 'sum', 'totalColor', 'totalColor1'].forEach(k => {
                    if (session.martingaleState[k].inShadowMode && globalTracker[k].step === 1) {
                        session.martingaleState[k].inShadowMode = false;
                        
                        if (session.config.telegramChatId) {
                            sendSessionDM(session, 
                                `✅ <b>SHADOW MODE LIFTED!</b> (${k.toUpperCase()})\n\n` +
                                `🚀 Virtual win confirmed. Resuming live execution at <b>Local Step ${session.martingaleState[k].localStep}</b> to recover prior deficit.`
                            ).catch(() => {});
                        }
                    }
                });
                
                if (session.masterState.inShadowMode && globalTracker.unified.step === 1) {
                    session.masterState.inShadowMode = false;
                    
                    if (session.config.telegramChatId) {
                        sendSessionDM(session, 
                            `✅ <b>SHADOW MODE LIFTED!</b> (Unified Master)\n\n` +
                            `🚀 Virtual win confirmed. Resuming live execution at <b>Unified Step ${session.masterState.step}</b> with a live deficit of <b>₦${session.masterState.deficit.toLocaleString()}</b> pending recovery.`
                        ).catch(() => {});
                    }
                }
            }

            if (session.pendingBetPayload && String(session.pendingBetPayload.drawId) === nextId && session.pendingBetPayload.action === "EXECUTE_BET") {
                // Once the extension has claimed this draw it may already have clicked Place Bet
                // and be waiting for Bet9ja to confirm. Keep the instruction so its report is
                // still accepted and the bet is accounted for; it is never sent out again.
                if (timeLeft <= 15 && String(session.betExecutionClaim?.drawId || '') !== nextId) {
                    session.pendingBetPayload = null;
                    session.betExecutionClaim = null;
                    session.failedBetRecovery = null;
                    if (session.config.telegramChatId) {
                        sendSessionDM(session, `🚨 <b>Bet Placement Timeout!</b>\n\nFailed to place bet for Draw #${nextId}. Time dropped below 15 seconds. Bet cancelled to protect sequence.`).catch(()=>{});
                    }
                }
            }
            
            // A claimed instruction whose report never arrived (browser closed mid-placement):
            // give the report most of the following draw to arrive, then let betting resume.
            if (session.pendingBetPayload?.action === "EXECUTE_BET" && nextId && timeLeft <= 15
                && Number(session.pendingBetPayload.drawId) < Number(nextId)
                && !dailyPendingSettlements.some(record => String(record.drawId) === String(session.pendingBetPayload.drawId))) {
                session.pendingBetPayload = null;
                session.betExecutionClaim = null;
                session.failedBetRecovery = null;
            }

            if (session.balanceVerification.pendingWinSync) {
                if (session.stats.liveAccountBalance > session.balanceVerification.balanceBeforeWin) {
                    session.balanceVerification.pendingWinSync = false;
                } else if (timeLeft <= 22 && timeLeft > 15 && !session.balanceVerification.refreshClicked && !session.pendingBetPayload) {
                    session.balanceVerification.refreshClicked = true;
                    session.pendingBetPayload = { action: "REFRESH_BALANCE", drawId: nextId };
                } else if (timeLeft <= 15 && session.balanceVerification.skippedDraw !== nextId) {
                    if (session.config.telegramChatId) {
                        sendSessionDM(session, `⏳ <b>Balance Sync Lag</b>\n\nWaiting for previous win payout. Skipping Draw #${nextId} to protect bankroll.`).catch(()=>{});
                    }
                    session.balanceVerification.skippedDraw = nextId;
                }
            }
        }

        const settlementIds = dailyPendingSettlements.map(record => record.drawId).join(',');
        var drawsData = await apiGet('/draws?settle=' + encodeURIComponent(settlementIds));
        checkDailyHistoryReset();
        var draws = [...(drawsData.draws || []), ...(drawsData.settlementDraws || [])];
        bet49Tracker.observe(draws);

        if (lastPrediction && lastPrediction.telegramPredictionQueued !== true) {
            const hasLegacyPredictionRecord = lastPrediction.telegramPredictionQueued === undefined
                && predictionLog.some(record => String(record.drawId) === String(lastPrediction.drawId));
            if (hasLegacyPredictionRecord) {
                lastPrediction.telegramPredictionQueued = true;
                saveJSON(LAST_PRED_FILE, lastPrediction);
            } else {
                await sendPrediction(lastPrediction.drawId, lastPrediction.drawDate || drawDate, lastPrediction.pred);
            }
        }

        if (draws.length > 0 && (predictionLog.length || dailyPendingSettlements.length)) {
            let updatedLog = false;
            [...predictionLog, ...dailyPendingSettlements].forEach(p => {
                if (!p.result) {
                    const m = draws.find(d => String(d.id) === String(p.drawId));
                    if (m) {
                        var actualNums = (m.dr || '').split(',').map(Number).filter(n => n >= 1 && n <= 49);
                        var actualSum = actualNums.reduce((sum, number) => sum + number, 0);
                        var actualRange = getSumRange(actualSum);

                        var actualColorCounts = { red: 0, blue: 0, green: 0 };
                        actualNums.forEach(n => {
                            if (n !== 49) {
                                let c = getBallColor(n);
                                if (actualColorCounts[c] !== undefined) actualColorCounts[c]++;
                            }
                        });
                        var maxActualCount = Math.max(actualColorCounts.red, actualColorCounts.blue, actualColorCounts.green);
                        var actualTopColors = Object.keys(actualColorCounts).filter(c => actualColorCounts[c] === maxActualCount);

                        var u4Win = (p.predicted.betzero && p.predicted.betzero.length > 0) ? (p.predicted.betzero.filter(x => new Set(actualNums).has(x)).length === 0) : false;
                        var bet49Win = bet49Numbers(p.predicted.bet49).some(n => actualNums.includes(n));
                        var colorWin = (p.predicted.rainbow && p.predicted.rainbow !== 'SKIP') ? (actualNums.filter(n => getBallColor(n) === p.predicted.rainbow).length >= 2) : false;
                        var tcWin = false;
                        if (p.predicted.totalColor && p.predicted.totalColor.status === 'ACTIVE') {
                            tcWin = totalColorWins(p.predicted.totalColor, actualNums);
                        }
                        const tc1Win = singleColorWins(p.predicted.totalColor1, actualNums);
                        var tc2Win = false;
                        if (p.predicted.totalColor2 && p.predicted.totalColor2.status === 'ACTIVE') {
                            let act = actualTopColors.length === 1 ? actualTopColors[0].toLowerCase() : 'black';
                            tc2Win = p.predicted.totalColor2.top2.includes(act);
                        }
                        var sumWin = (p.predicted.hilo && p.predicted.hilo !== 'SKIP') ? (p.predicted.hilo === actualRange) : false;

                        var unifiedWin = false;
                        if (p.predicted.unified) {
                            if (p.predicted.unified.key === 'u4') unifiedWin = u4Win;
                            else if (p.predicted.unified.key === 'color') unifiedWin = colorWin;
                            else if (p.predicted.unified.key === 'sum') unifiedWin = sumWin;
                            else if (p.predicted.unified.key === 'totalColor') unifiedWin = tcWin;
                        }

                        p.result = {
                            balls: actualNums, total: actualSum, range: actualRange,
                            betzero: (!p.predicted.betzero || p.predicted.betzero.length === 0) ? 'SKIP' : (u4Win ? 'WIN' : 'LOSS'),
                            bet49: bet49Numbers(p.predicted.bet49).length > 0 ? (bet49Win ? 'WIN' : 'LOSS') : 'SKIP',
                            rainbow: (!p.predicted.rainbow || p.predicted.rainbow === 'SKIP') ? 'SKIP' : (colorWin ? 'WIN' : 'LOSS'),
                            totalColor: (!p.predicted.totalColor || p.predicted.totalColor.status === 'SKIP') ? 'SKIP' : (tcWin ? 'WIN' : 'LOSS'),
                            totalColor1: p.predicted.totalColor1?.status === 'ACTIVE' ? (tc1Win ? 'WIN' : 'LOSS') : 'SKIP',
                            hilo: (!p.predicted.hilo || p.predicted.hilo === 'SKIP') ? 'SKIP' : (sumWin ? 'WIN' : 'LOSS')
                        };
                        betzeroSingle.enrich(p);
                        p.settledAt = new Date().toISOString();
                        dailyStreakArchive.recordMany([p]);
                        updatedLog = true;
                    }
                }
            });
            if (updatedLog) {
                savePredictionLog(predictionLog);
                saveJSON(DAILY_PENDING_FILE, dailyPendingSettlements);
            }
        }

        if (lastPrediction && draws.length > 0) {
            const matched = draws.find(d => String(d.id) === String(lastPrediction.drawId));
            if (matched) { processUpdates(lastPrediction.pred, matched); lastPrediction = null; try { fs.unlinkSync(LAST_PRED_FILE); } catch (e) {} }
        }

        for (const clientId in userSessions) {
            const session = userSessions[clientId];
            if (session.lastBetDetails && session.lastBetDrawId) {
                const pLogItem = [...predictionLog, ...dailyPendingSettlements].find(p => String(p.drawId) === String(session.lastBetDrawId));
                if (pLogItem && pLogItem.result) {
                    evaluateSessionBets(clientId, session, pLogItem);
                }
            }
        }

        for (const session of Object.values(userSessions)) { automationStrategy.observe(session, predictionLog); gapEntry.observe(session, predictionLog); betzeroRollover.observe(session, rolloverRecords(session)); tradingRuns.check(session); }

        if (lastPrediction && nextId && Number(nextId) >= Number(lastPrediction.drawId) + 2) { lastPrediction = null; try { fs.unlinkSync(LAST_PRED_FILE); } catch (e) {} }

        const stillNeeded = new Set(Object.values(userSessions).flatMap(session => [session.lastBetDrawId, session.betExecutionClaim?.drawId]).filter(Boolean).map(String));
        const remainingSettlements = dailyPendingSettlements.filter(record => stillNeeded.has(String(record.drawId)));
        if (remainingSettlements.length !== dailyPendingSettlements.length) {
            persistSessions();
            dailyPendingSettlements = remainingSettlements;
            saveJSON(DAILY_PENDING_FILE, dailyPendingSettlements);
        }

        if (nextId && nextId !== lastGlobalDrawId && !lastPrediction) {
            var drawsForPred = await apiGet('/draws');
            checkDailyHistoryReset();
            if (getDailyHistoryResetAt() && Number(drawsForPred.resetAt) !== getDailyHistoryResetAt()) return;
            if (!(drawsForPred.draws || []).length) return;

            if (predictionPublishPromise) await predictionPublishPromise;
            await publishPredictionSnapshot();
            // Colour and High/Low statistics are our own, from the collector's draws (own-draw-statistics.js).
            const ownStats = ownDrawStatistics.fromDraws(drawsForPred.draws || [], nextId);
            try { rememberDraws(drawsForPred.draws || []); ownStats.stays = stayStatistics.stays(drawArchive, nextId); latestStays = { drawId: nextId, stays: ownStats.stays };
                stayTracker = stayStatistics.track(stayTracker, nextId, ownStats.stays, drawArchive); saveJSON(STAY_TRACKER_FILE, stayTracker); }
            catch (error) { console.error('[Statistics] Could not update the draw archive:', error.message); }
            // Learning's picks: what the record of past draws gives for this draw (learned-picks.js).
            try { colorMemory.remember(learnedPicks.newRecords(drawArchive, drawsForPred.draws, colorMemory.lastId())); ownStats.learned = learnedPicks.picksFor(colorMemory, nextId); }
            catch (error) { console.error('[Learning] Could not work out the picks:', error.message); }
            try { logicState = logicTracker.track(logicState, nextId, ownStats, drawArchive, drawsForPred.draws || [], stayTracker); saveJSON(LOGIC_TRACKER_FILE, logicState); }
            catch (error) { console.error('[Statistics] Could not update the logic records:', error.message); }
            if (!ownStats.available) console.log(`[Statistics] Own statistics unavailable for draw ${nextId}: ${ownStats.reason}.`);
            const ruleChoice = currentAdaptiveRules(drawsForPred.draws || [], nextId);
            var pred = computePredictions({ data: { draws: drawsForPred.draws || [] } }, ownStats, nextId, ruleChoice.rules);
            pred.adaptive = ruleChoice.record;
            for (const market of ['betzero', 'rainbow']) {
                const strategy = pred.adaptiveStrategies?.[market];
                if (strategy?.switched) console.log(`[Strategy] ${market}: ${strategy.selected} selected for draw ${nextId}; paired samples ${strategy.comparison.pairedDraws}.`);
            }
            
            lastPrediction = { drawId: nextId, pred: pred };
            saveJSON(LAST_PRED_FILE, lastPrediction);

            await sendPrediction(nextId, drawDate, pred);
            lastGlobalDrawId = nextId;
        }

        if (lastPrediction && String(lastPrediction.drawId) === String(nextId)) {
            let pred = lastPrediction.pred;
            let liveStreaks = loadJSON(STREAKS_FILE, {});
            let localMlScores = {
                u4: evaluateMLEntryConfidence('u4', globalTracker.u4.step, pred, liveStreaks).score,
                color: evaluateMLEntryConfidence('color', globalTracker.color.step, pred, liveStreaks).score,
                sum: evaluateMLEntryConfidence('sum', globalTracker.sum.step, pred, liveStreaks).score,
                totalColor: evaluateMLEntryConfidence('totalColor', globalTracker.totalColor.step, pred, liveStreaks).score
            };

            const clearStrandedStates = (sess) => {
                ['u4', 'bet49', 'color', 'sum', 'totalColor', 'totalColor1'].forEach(k => {
                    if (k === 'totalColor1') { sess.martingaleState[k].active = false; return; }
                    sess.martingaleState[k].isRollover = false;
                    sess.martingaleState[k].rolloverStake = 0;
                    sess.martingaleState[k].localStep = 1;
                    sess.martingaleState[k].active = false;
                    sess.martingaleState[k].rolloverStage = 0;
                });
                sess.masterState.active = false;
                sess.masterState.step = 1;
                sess.masterState.deficit = 0;
                sess.masterState.lastGamePlayed = null;
                sess.bestLuck = bestAgainstLuck.fresh();
            };
            // Follow best against luck: refresh the ranking in the background; a missing or stale
            // one means members on that setting skip the draw.
            bestLuckFeed?.poll();
            const bestLuckRanking = bestLuckFeed?.current() || null;

            const sharedPred = pred;
            for (const clientId in userSessions) {
                const session = userSessions[clientId];
                const pred = sessionPred(session, sharedPred, nextId);
                
                if (enforceSessionLimits(session) || session.pendingBetPayload || session.balanceVerification.pendingWinSync) continue;
                if (session.config.suggestionStrategy && (session.lastBetDetails || session.betExecutionClaim)) continue;
                if (session.lastBetDetails && dailyPendingSettlements.some(record => String(record.drawId) === String(session.lastBetDrawId))) continue;
                if (session.lastBetDrawId === String(nextId) || session.balanceVerification.skippedDraw === String(nextId)) continue;
                if (session.failedBetRecovery && String(session.failedBetRecovery.payload?.drawId) === String(nextId)) continue;
                if (timeLeft <= 15) continue;


                // Retired markets: pause instead of switching legacy settings to other games.
                // The old settings are switched off once, so the session can be started again after review;
                // otherwise nothing could clear them and every start would be paused again.
                if (session.config.unifiedMode || session.config.enabledGames?.totalColor2) {
                    session.config.unifiedMode = false;
                    session.config.enabledGames.totalColor2 = false;
                    session.config.initialStakes.totalColor2 = 0;
                    session.stats.isHalted = true;
                    session.stats.haltReason = 'A saved market has been removed. Review supported games and save settings before restarting.';
                    session.pendingBetPayload = session.betExecutionClaim ? session.pendingBetPayload : null;
                    persistSessions();
                    // sendSessionDM sends nothing once a session is halted, so message directly.
                    sendPersonalDM(session.config.telegramChatId, '⏸ <b>Automation paused.</b>\nTotal Color 2-way and Unified have been removed. Review your games and settings, then press Start.').catch(() => {});
                    continue;
                }

                if (gapEntry.enabled(session) && session.config.unifiedMode) continue;
                if (session.config.unifiedMode) {
                    if (session.masterState.inShadowMode) continue;

                    const globalPick = pred.unifiedPick; 

                    if (globalPick && !passesSummaryModelGate(session, globalPick.key)) continue;
                    if (globalPick && !passesStrategyFilter(session, globalPick.key)) continue;
                    
                    let isUnifiedCoolingDown = false;
                    if (session.cooldowns.unified >= Number(nextId)) {
                        isUnifiedCoolingDown = true;
                    } else if (session.cooldowns.unified > 0 && session.cooldowns.unified < Number(nextId)) {
                        session.cooldowns.unified = 0;
                        if (session.config.telegramChatId) {
                            sendSessionDM(session,
                                `✅ <b>CIRCUIT BREAKER EXPIRED!</b>\n\n` +
                                `🚀 Unified Master mode has completed its skip sequence and resumed active market scanning.`
                            ).catch(() => {});
                        }
                    }

                    if (!sniperAllowsEntry(session)) continue;

                    if (globalPick && session.config.enabledGames[globalPick.key] && !isUnifiedCoolingDown
                        && String(session.lastBetDrawId) !== String(nextId)) {
                        
                        let bestGame = globalPick.key;
                        if (bestGame === 'u4' && pred.unlikely4.length !== 4) continue;
                        let bestMlScore = localMlScores[bestGame] || 0;

                        if (!automationStrategy.warningOnly(session) && session.config.maxSteps[bestGame] > 0 && session.masterState.step > session.config.maxSteps[bestGame]) {
                            session.stats.isHalted = true;
                            session.stats.haltReason = `🛑 Max Step Hit (${session.config.maxSteps[bestGame]}) for ${bestGame}`;
                            clearStrandedStates(session);
                            if (session.config.telegramChatId) {
                                sendSessionDM(session, `🛑 <b>Balls49 — Max Step Hit!</b>\n\nUnified sequence breached Step ${session.config.maxSteps[bestGame]} for target ${bestGame}. Automation paused.`).catch(() => {});
                            }
                            continue;
                        }

                        let computedStake = getUnifiedMasterStake(clientId, bestGame, bestMlScore);

                        session.masterState.lastGamePlayed = bestGame;
                        session.masterState.lastStake = computedStake;

                        const emitU4 = bestGame === 'u4' && computedStake > 0 && pred.betzeroStatus === 'ACTIVE' && pred.unlikely4.length === 4;
                        const emitColor = bestGame === 'color' && computedStake > 0 && pred.rainbowStatus === 'ACTIVE';
                        const emitSum = bestGame === 'sum' && computedStake > 0 && pred.hiloStatus === 'ACTIVE';
                        const emitTotalColor = bestGame === 'totalColor' && computedStake > 0 && pred.totalColorPred.status === 'ACTIVE';

                        session.pendingBetPayload = {
                            action: "EXECUTE_BET",
                            drawId: nextId,
                            numbers: emitU4 ? pred.unlikely4.map(x => x.number) : null,
                            stake: emitU4 ? computedStake : 0,
                            color: emitColor ? pred.topColor.name : null,
                            colorStake: emitColor ? computedStake : 0,
                            sumRange: emitSum ? pred.sumRange : null,
                            sumStake: emitSum ? computedStake : 0,
                            hiloRollover: session.martingaleState.sum.isRollover,
                            totalColor: emitTotalColor ? getTotalColorTargets(pred.totalColorPred) : null,
                            tcStake: emitTotalColor ? computedStake : 0,
                            steps: {
                                betzero: session.martingaleState.u4.isRollover ? 'ROLLOVER' : session.masterState.step,
                                rainbow: session.martingaleState.color.isRollover ? 'ROLLOVER' : session.masterState.step,
                                hilo: session.martingaleState.sum.isRollover ? 'ROLLOVER' : session.masterState.step,
                                totalColor: session.martingaleState.totalColor.isRollover ? 'ROLLOVER' : session.masterState.step
                            }
                        };
                        if (exceedsStopLossWithPayload(session, session.pendingBetPayload)) {
                            haltForPayloadRisk(session, clientId, session.pendingBetPayload);
                            continue;
                        }
                        if (haltForDailyLossLimit(session, clientId, session.pendingBetPayload)) continue;
                    }
                } else {
                    let payloadStakes = { u4: 0, bet49: 0, color: 0, sum: 0, totalColor: 0, totalColor2: 0, totalColor1: 0 };
                    let payloadGenerated = false;
                    // Follow best against luck: every game that could play this draw is a candidate;
                    // only the best ranked one is staked, after the loop. A suggested plan wins over it.
                    const followBest = session.config.followBestLuck === true && !session.config.suggestionStrategy;
                    const bestCandidates = [];

                    ['u4', 'bet49', 'color', 'sum', 'totalColor', 'totalColor1'].forEach(key => {
                        if (session.config.enabledGames[key]) {
                            if (!passesStrategyFilter(session, key)) return;
                            const state = session.martingaleState[key];
                            if (state.inShadowMode) return;
                            
                            let isCoolingDown = false;
                            if (session.cooldowns[key] >= Number(nextId)) {
                                isCoolingDown = true;
                            } else if (session.cooldowns[key] > 0 && session.cooldowns[key] < Number(nextId)) {
                                session.cooldowns[key] = 0;
                                if (session.config.telegramChatId) {
                                    sendSessionDM(session,
                                        `✅ <b>CIRCUIT BREAKER EXPIRED!</b> (${key.toUpperCase()})\n\n` +
                                        `🚀 Market cooldown completed. Execution resumed.`
                                    ).catch(() => {});
                                }
                            }

                            if (!sniperAllowsEntry(session, key)) return;
                            if (gapEntry.reason(session, key, nextId)) return;

                            // A suggested plan counts its own steps; steps left from manual bets do not stop it.
                            if (!automationStrategy.enabled(session) && session.config.maxSteps[key] > 0 && state.localStep > session.config.maxSteps[key]) {
                                session.stats.isHalted = true;
                                session.stats.haltReason = `🛑 Max Step Reached (${session.config.maxSteps[key]})`;
                                clearStrandedStates(session);
                                if (session.config.telegramChatId) {
                                    sendSessionDM(session, `🛑 <b>Balls49 — Limits Bound!</b>\n\nMax Step (${session.config.maxSteps[key]}) hit for ${key}. Automation paused.`).catch(() => {});
                                }
                                return;
                            }
                            
                            let isActivePrediction = false;
                            let activeMlScore = 0;
                            if (key === 'u4' && pred.betzeroStatus === 'ACTIVE' && pred.unlikely4.length === 4) { isActivePrediction = true; activeMlScore = localMlScores.u4; }
                            if (key === 'bet49' && bet49Numbers(pred.bet49Pick).length > 0) { isActivePrediction = true; }
                            if (key === 'color' && pred.rainbowStatus === 'ACTIVE') { isActivePrediction = true; activeMlScore = localMlScores.color; }
                            if (key === 'sum' && pred.hiloStatus === 'ACTIVE') { isActivePrediction = true; activeMlScore = localMlScores.sum; }
                            if (key === 'totalColor' && pred.totalColorPred.status === 'ACTIVE') { isActivePrediction = true; activeMlScore = localMlScores.totalColor; }
                            if (key === 'totalColor2' && pred.colorRanking.status === 'ACTIVE') { isActivePrediction = true; activeMlScore = 0; }
                            if (key === 'totalColor1' && pred.totalColor1Pred?.status === 'ACTIVE') { isActivePrediction = true; activeMlScore = 0; }

                            if (isActivePrediction && !passesSummaryModelGate(session, key)) {
                                isActivePrediction = false;
                            }
                            if (isActivePrediction && !passesOptimizerGate(session, key)) {
                                isActivePrediction = false;
                            }
                            if (isActivePrediction && !passesTipGate(session, key)) {
                                isActivePrediction = false;
                            }
                            if (isActivePrediction && !passesLogicGate(session, key)) {
                                isActivePrediction = false;
                            }
                            if (isActivePrediction && (followWait(session, key) || warningRest(session, key))) {
                                isActivePrediction = false;
                            }

                            if (isActivePrediction && !isCoolingDown && followBest) {
                                // Bet49 plays exactly one number, as its own staking does.
                                if (session.config.initialStakes[key] > 0 && (key !== 'bet49' || bet49Numbers(pred.bet49Pick).length === 1)) bestCandidates.push(key);
                                return;
                            }
                            if (isActivePrediction && !isCoolingDown) {
                                if (!state.active) {
                                    state.active = true;
                                }
                                const stakeResult = getMartingaleStake(clientId, key, state.localStep, activeMlScore);
                                if (stakeResult && Number(stakeResult.stake) > 0) {
                                    payloadStakes[key] = stakeResult.stake;
                                    payloadGenerated = true;
                                }
                            } 
                        }
                    });

                    if (followBest) {
                        const bl = session.bestLuck ||= bestAgainstLuck.fresh();
                        const chosen = bestAgainstLuck.choose(bestLuckRanking, bestCandidates);
                        bl.note = !bestLuckRanking ? 'Waiting for the best-against-luck ranking from the website.'
                            : !chosen ? 'None of your games has a pick this draw with enough results to rank.' : null;
                        const maxSteps = chosen ? session.config.maxSteps[chosen.key] : 0;
                        if (chosen && !automationStrategy.warningOnly(session) && maxSteps > 0 && bl.step > maxSteps) {
                            session.stats.isHalted = true;
                            session.stats.haltReason = `🛑 Max Step Reached (${maxSteps}) on Follow best against luck`;
                            if (session.config.telegramChatId) {
                                sendSessionDM(session, `🛑 <b>Balls49 — Limits Bound!</b>\n\nFollow best against luck reached ${bl.step - 1} losses in a row, above Max Step ${maxSteps} for ${chosen.name}, with ₦${bl.deficit.toLocaleString()} still to recover. Automation paused.`).catch(() => {});
                            }
                            clearStrandedStates(session);
                        } else if (chosen) {
                            const stake = bestAgainstLuck.nextStake(chosen.key, { base: session.config.initialStakes[chosen.key], odds: session.wallets[chosen.key].odds, deficit: bl.deficit });
                            if (stake > 0) {
                                payloadStakes[chosen.key] = stake;
                                payloadGenerated = true;
                                bl.pending = { drawId: String(nextId), key: chosen.key, stake, gap: chosen.gap };
                            }
                        }
                    }

                    if (session.stats.isHalted || ownerHold.isPaused(session)) continue; 
                    // BetZero Single Number Rollover: its own run, independent of the other markets.
                    const singleRecords = rolloverRecords(session);
                    betzeroRollover.observe(session, singleRecords);
                    // Follow the auto tip also covers the rollover: on a draw its BetZero Single tip doesn't
                    // match the chosen side, no bet; the draw counts toward a run already playing.
                    const rolloverTipOk = tipFollow.rolloverAllows(session.config.tipFollow, savedTips(nextId));
                    const rolloverBet = String(session.lastBetDrawId) !== String(nextId) ? betzeroRollover.decide(session, nextId, rolloverPred(session, pred, nextId), singleRecords, rolloverTipOk ? null : session.config.tipFollow) : null;
                    if (rolloverBet) payloadGenerated = true;

                    if (payloadGenerated && String(session.lastBetDrawId) !== String(nextId)) {
                        const bzStake = Math.max(0, Number(payloadStakes.u4) || 0);
                        const bet49Stake = Math.max(0, Number(payloadStakes.bet49) || 0);
                        const rbStake = Math.max(0, Number(payloadStakes.color) || 0);
                        const hlStake = Math.max(0, Number(payloadStakes.sum) || 0);
                        const tcStake = Math.max(0, Number(payloadStakes.totalColor) || 0);
                        const tc2Stake = Math.max(0, Number(payloadStakes.totalColor2) || 0);
                        const tc1Stake = Math.max(0, Number(payloadStakes.totalColor1) || 0);

                        const hasBetZero = session.config.enabledGames.u4 && pred.betzeroStatus === 'ACTIVE' && pred.unlikely4.length === 4 && bzStake > 0;
                        const hasBet49 = session.config.enabledGames.bet49 && bet49Numbers(pred.bet49Pick).length > 0 && bet49Stake > 0;
                        const hasRainbow = session.config.enabledGames.color && pred.rainbowStatus === 'ACTIVE' && rbStake > 0;
                        const hasHiLo = session.config.enabledGames.sum && pred.hiloStatus === 'ACTIVE' && hlStake > 0;
                        const hasTotalColor = session.config.enabledGames.totalColor && pred.totalColorPred.status === 'ACTIVE' && tcStake > 0;
                        const hasTotalColor2 = false; // Total Color 2-way is retired.
                        const hasTotalColor1 = session.config.enabledGames.totalColor1 && pred.totalColor1Pred?.status === 'ACTIVE' && tc1Stake > 0;

                        session.pendingBetPayload = {
                            action: "EXECUTE_BET",
                            drawId: nextId,
                            
                            numbers: hasBetZero ? pred.unlikely4.map(x => x.number) : null,
                            stake: hasBetZero ? bzStake : 0,

                            bet49: hasBet49 ? pred.bet49Pick : null,
                            bet49Stake: hasBet49 ? bet49Stake : 0,
                            
                            color: hasRainbow ? pred.topColor.name : null,
                            colorStake: hasRainbow ? rbStake : 0,
                            
                            sumRange: hasHiLo ? pred.sumRange : null,
                            sumStake: hasHiLo ? hlStake : 0,
                            hiloRollover: session.martingaleState.sum.isRollover,
                            
                            totalColor: hasTotalColor ? getTotalColorTargets(pred.totalColorPred) : null,
                            tcStake: hasTotalColor ? tcStake : 0,
                            
                            totalColor2: hasTotalColor2 ? pred.colorRanking.top2 : null,
                            totalColor1: hasTotalColor1 ? pred.totalColor1Pred.top1 : null,
                            tc2Stake: hasTotalColor2 ? tc2Stake : 0,
                            tc1Stake: hasTotalColor1 ? tc1Stake : 0,
                            bet49CycleBase: session.martingaleState.bet49.cycleBase || bet49Stake,
                            bet49CycleMode: session.martingaleState.bet49.cycleMode || session.config.bet49ProfitMode,
                            tc1CycleBase: session.martingaleState.totalColor1.cycleBase || tc1Stake,
                            tc1CycleMode: session.martingaleState.totalColor1.cycleMode || session.config.tc1ProfitMode,
                            rollover: rolloverBet ? rolloverBet.number : null,
                            rolloverStake: rolloverBet ? rolloverBet.stake : 0,
                            // The games playing a chosen logic, so the bet is settled on its own pick.
                            logicPlay: automationStrategy.enabled(session) ? {} : logicPlay.of(session.config),
                            
                            steps: {
                                betzero: session.martingaleState.u4.isRollover ? 'ROLLOVER' : session.martingaleState.u4.localStep,
                                bet49: session.martingaleState.bet49.localStep,
                                rainbow: session.martingaleState.color.isRollover ? 'ROLLOVER' : session.martingaleState.color.localStep,
                                hilo: session.martingaleState.sum.isRollover ? 'ROLLOVER' : session.martingaleState.sum.localStep,
                                totalColor: session.martingaleState.totalColor.isRollover ? 'ROLLOVER' : session.martingaleState.totalColor.localStep,
                                totalColor2: session.martingaleState.totalColor2.localStep,
                                totalColor1: session.martingaleState.totalColor1.localStep
                            }
                        };
                        if (exceedsStopLossWithPayload(session, session.pendingBetPayload)) {
                            haltForPayloadRisk(session, clientId, session.pendingBetPayload);
                            continue;
                        }
                        if (haltForDailyLossLimit(session, clientId, session.pendingBetPayload)) continue;
                    }
                }
            }
        }
    } catch (error) {
        console.error('[ERROR] Tick failed:', error.stack || error.message || error);
    } finally { tickInProgress = false; }
}

async function handleHttpRequest(req, res) {
    checkDailyHistoryReset();
    const origin = req.headers.origin;
    const parsedUrl = new URL(req.url, `http://${req.headers.host}`);
    if (parsedUrl.pathname === '/internal/extension-subscription' && req.method === 'POST') {
        if (SITE_PUBLIC_MODE) return sendJson(res, 404, { error: 'Not found.' });
        try {
            const data = await readRequestJson(req);
            const subscriptions = require('./extension-subscriptions');
            if (!subscriptions.validRequest(req, data, PREDICTION_INGEST_SECRET)) return sendJson(res, 403, { error: 'Unauthorized.' });
            // Owner dashboard: read-only summary of every member's automation session.
            if (data.action === 'automation-pause') {
                const clientId = String(data.clientId || '');
                if (!/^user_[A-Za-z0-9_-]{1,80}$/.test(clientId)) return sendJson(res, 400, { error: 'Choose a member session.' });
                if (clientId === process.env.EXTENSION_CLIENT_ID) return sendJson(res, 400, { error: 'Your own session is not paused from here.' });
                const known = require('./extension-key-store').readStore().users.some(user => user.clientId === clientId);
                if (!known && !userSessions[clientId] && !persistedSessions[clientId]) return sendJson(res, 404, { error: 'That member session no longer exists.' });
                const session = getSession(clientId);
                if (data.paused === true) ownerHold.pause(session, data.note);
                else if (data.paused === false) ownerHold.resume(session);
                else return sendJson(res, 400, { error: 'Choose pause or resume.' });
                persistSessions();
                return sendJson(res, 200, { clientId, paused: ownerHold.isPaused(session), pausedAt: session.ownerHold?.at || null });
            }
            // Owner: lock a market's live prediction to one logic, or put it back to automatic. From the next prediction on.
            if (data.action === 'live-logic') {
                if (data.market !== undefined) {
                    logicLocks = liveLogic.set(logicLocks, data.market, data.rule);
                    saveJSON(LIVE_LOGIC_FILE, logicLocks);
                    console.log(`[Rules] ${data.market}: ${data.rule ? `locked to ${data.rule}` : 'automatic again'} by the owner.`);
                }
                return sendJson(res, 200, { drawId: lastPrediction?.drawId ?? null, ...liveLogic.view(logicLocks, lastPrediction?.pred?.adaptive?.rules) });
            }
            if (data.action === 'automation-overview') {
                return sendJson(res, 200, require('./automation-overview').buildOverview({
                    storeUsers: require('./extension-key-store').readStore().users,
                    live: userSessions, saved: persistedSessions,
                    ownerClientId: process.env.EXTENSION_CLIENT_ID || ''
                }));
            }
            const result = subscriptions.manage(data);
            for (const id of result.revokedClientIds || []) {
                if (userSessions[id]) automationControl.stop(userSessions[id], 'Account deleted by owner');
            }
            if (result.revokedClientIds?.length) persistSessions();
            return sendJson(res, 200, result);
        } catch { return sendJson(res, 400, { error: 'Could not update extension subscription.' }); }
    }
    if (serveWebsite) {
        if (await serveWebsite(req, res, parsedUrl)) return;
        // Same-address browser API requests retain the normal public route/auth checks.
        if (parsedUrl.pathname.startsWith('/api/')) parsedUrl.pathname = parsedUrl.pathname.slice(4);
    }
    const extensionError = authorizeExtensionRequest(req, parsedUrl);
    if (extensionError) return sendJson(res, extensionError.status, { error: extensionError.error });
    const isPredictionIngest = req.method === 'POST' && parsedUrl.pathname === '/internal/prediction-snapshot';
    const isVirtualFootballIngest = req.method === 'POST' && parsedUrl.pathname === '/internal/virtual-football-snapshot';
    if (isPredictionIngest && origin) {
        return sendJson(res, 403, { error: 'Prediction ingestion is server-to-server only.' });
    }
    if (isVirtualFootballIngest && origin) {
        return sendJson(res, 403, { error: 'Virtual football ingestion is server-to-server only.' });
    }
    if (origin && !isAllowedApiOrigin(origin)) {
        return sendJson(res, 403, { error: 'Origin is not allowed.' });
    }
    if (SITE_PUBLIC_MODE && req.method !== 'GET' && req.method !== 'OPTIONS' && !origin && !isPredictionIngest && !isVirtualFootballIngest) {
        return sendJson(res, 403, { error: 'A trusted website origin is required.' });
    }
    if (origin) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', SITE_PUBLIC_MODE ? 'Content-Type' : 'Content-Type, Authorization');
    if (!SITE_PUBLIC_MODE && req.headers['access-control-request-private-network'] === 'true') {
        res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }

    if (req.method === 'OPTIONS') return res.writeHead(204), res.end();

    if (SITE_PUBLIC_MODE && !PUBLIC_SITE_ROUTES.has(`${req.method} ${parsedUrl.pathname}`)) {
        return sendJson(res, 404, { error: 'Not found.' });
    }

    if (parsedUrl.pathname.startsWith('/account/automation')) {
        const login = siteSession(req);
        if (!login) return sendJson(res, 401, { error: 'Sign in to access automation.' });
        const account = login.admin ? '__owner__' : login.email;
        try {
            if (req.method === 'GET' && parsedUrl.pathname === '/account/automation') {
                const status = await automationBridge.status(account);
                if (account !== '__owner__') { try { tradeJournal.importRuns(account, status?.control?.journalRuns); } catch { /* the journal import must not break the dashboard */ } }
                return sendJson(res, 200, { ...status, emailReports: automationReports.view(account) });
            }
            if (req.method === 'POST') {
                if (!allowSiteAuthAttempt(req, res, [{ scope: 'automation-command', identity: account, limit: 60, windowMs: 60000 }])) return;
                const data = await readRequestJson(req);
                if (parsedUrl.pathname === '/account/automation/key') {
                    if (!login.admin && !(getSiteUser(account)?.extensionExpiresAt > Date.now())) return sendJson(res, 403, { error: 'An active extension subscription is required.' });
                    return sendJson(res, 200, { key: automationBridge.credential(account) });
                }
                if (parsedUrl.pathname === '/account/automation/link') return sendJson(res, 200, await automationBridge.link(account, String(data.key || '')));
                if (parsedUrl.pathname === '/account/automation/command' && data.action === 'email-reports') return sendJson(res, 200, { emailReports: await automationReports.configure(account, data) });
                if (parsedUrl.pathname === '/account/automation/command') {
                    const result = await automationBridge.command(account, data);
                    if (data.action === 'unlink') siteDb.prepare('DELETE FROM site_automation_reports WHERE account=?').run(account);
                    return sendJson(res, 200, result);
                }
            }
            return sendJson(res, 404, { error: 'Not found.' });
        } catch (error) { return sendJson(res, error.status || 503, { error: error.status ? error.message : 'Automation service unavailable.' }); }
    }

    if (parsedUrl.pathname.startsWith('/account/virtual-automation')) {
        const login = siteSession(req);
        if (!login) return sendJson(res, 401, { error: 'Sign in to use the virtual football dashboard.' });
        const account = login.admin ? '__owner__' : login.email;
        try {
            if (req.method === 'GET' && parsedUrl.pathname === '/account/virtual-automation') return sendJson(res, 200, { ...await virtualAutomation.status(account), licence: virtualAutomation.licenceSummary(account) });
            if (req.method === 'POST') {
                if (!allowSiteAuthAttempt(req, res, [{ scope: 'virtual-automation', identity: account, limit: 60, windowMs: 60000 }])) return;
                const data = await readRequestJson(req);
                if (parsedUrl.pathname === '/account/virtual-automation/link') return sendJson(res, 200, await virtualAutomation.link(account, data.key));
                if (parsedUrl.pathname === '/account/virtual-automation/unlink') return sendJson(res, 200, virtualAutomation.unlink(account));
                if (parsedUrl.pathname === '/account/virtual-automation/key') {
                    const issued = virtualAutomation.memberKey(account);
                    return issued ? sendJson(res, 200, issued) : sendJson(res, 404, { error: 'No active virtual football licence. Contact the owner to get one.' });
                }
                if (parsedUrl.pathname === '/account/virtual-automation/command') return sendJson(res, 200, await virtualAutomation.command(account, data));
            }
            return sendJson(res, 404, { error: 'Not found.' });
        } catch (error) { return sendJson(res, error.status || 503, { error: error.status ? error.message : 'Virtual automation is unavailable.' }); }
    }

    if (isVirtualFootballIngest && SITE_PUBLIC_MODE) {
        let rawBody;
        try { rawBody = await readRequestText(req, 2 * 1024 * 1024); }
        catch { return sendJson(res, 413, { error: 'Virtual football snapshot is too large or unreadable.' }); }
        try {
            return sendJson(res, 200, virtualFootball.ingest(rawBody, req.headers));
        } catch (error) {
            return sendJson(res, error.status || 400, { error: error.status ? error.message : 'Invalid virtual football snapshot.' });
        }
    }

    if (isPredictionIngest && SITE_PUBLIC_MODE) {
        const timestamp = String(req.headers['x-prediction-timestamp'] || '');
        const signature = String(req.headers['x-prediction-signature'] || '');
        if (!/^\d{13}$/.test(timestamp) || Math.abs(Date.now() - Number(timestamp)) > 60000 || !/^[a-f0-9]{64}$/.test(signature)) {
            return sendJson(res, 401, { error: 'Invalid prediction publisher authentication.' });
        }
        let rawBody;
        try { rawBody = await readRequestText(req, 2 * 1024 * 1024); }
        catch { return sendJson(res, 413, { error: 'Prediction snapshot is too large or unreadable.' }); }
        const expectedSignature = crypto.createHmac('sha256', PREDICTION_INGEST_SECRET)
            .update(`${timestamp}.${rawBody}`).digest();
        const receivedSignature = Buffer.from(signature, 'hex');
        if (receivedSignature.length !== expectedSignature.length || !crypto.timingSafeEqual(receivedSignature, expectedSignature)) {
            return sendJson(res, 401, { error: 'Invalid prediction publisher authentication.' });
        }
        let snapshot;
        try { snapshot = JSON.parse(rawBody); }
        catch { return sendJson(res, 400, { error: 'Invalid prediction snapshot.' }); }
        const snapshotAt = Number(snapshot?.snapshotAt);
        const validClock = snapshot?.clock && typeof snapshot.clock === 'object' && !Array.isArray(snapshot.clock);
        const validCurrent = snapshot?.current === null || (snapshot?.current && typeof snapshot.current === 'object'
            && snapshot.current.pred && typeof snapshot.current.pred === 'object' && snapshot.current.drawId !== undefined);
        if (snapshot?.version !== 1 || !Number.isSafeInteger(snapshotAt) || snapshotAt !== Number(timestamp)
            || !validClock || !validCurrent || (snapshot.clock.drawId !== null
                && (!Number.isFinite(Number(snapshot.clock.timeLeftSeconds)) || Number(snapshot.clock.timeLeftSeconds) < 0 || Number(snapshot.clock.timeLeftSeconds) > 300))) {
            return sendJson(res, 400, { error: 'Invalid prediction snapshot.' });
        }
        if (!Array.isArray(snapshot.historyUpdates) || snapshot.historyUpdates.length > 1000) {
            return sendJson(res, 400, { error: 'Invalid prediction history updates.' });
        }
        const incomingEpoch = Number(snapshot.dailyHistoryResetAt || 0);
        if (!Number.isSafeInteger(incomingEpoch) || incomingEpoch < 0 || incomingEpoch > nigeriaMidnightBoundary()
            || (incomingEpoch && incomingEpoch !== nigeriaMidnightBoundary(incomingEpoch))) {
            return sendJson(res, 400, { error: 'Invalid daily reset boundary.' });
        }
        if (incomingEpoch < getDailyHistoryResetAt()) return sendJson(res, 409, { error: 'Prediction snapshot predates the daily reset.' });
        const updatedDrawIds = new Set();
        const normalizedHistoryUpdates = [];
        for (const record of snapshot.historyUpdates) {
            const drawId = String(record?.drawId ?? '');
            const sortDrawId = Number(drawId);
            if (!/^\d{1,32}$/.test(drawId) || !Number.isSafeInteger(sortDrawId) || updatedDrawIds.has(drawId)
                || !record.predicted || typeof record.predicted !== 'object') {
                return sendJson(res, 400, { error: 'Invalid prediction history update.' });
            }
            updatedDrawIds.add(drawId);
            const safeArray = (value, maximum) => Array.isArray(value) ? value.slice(0, maximum) : [];
            const safeText = (value, maximum = 32) => typeof value === 'string' ? value.slice(0, maximum) : null;
            const result = record.result && typeof record.result === 'object' ? {
                balls: safeArray(record.result.balls, 20).map(Number).filter(value => Number.isInteger(value) && value >= 1 && value <= 49),
                total: Number.isFinite(Number(record.result.total)) && record.result.total !== null ? Number(record.result.total) : null,
                range: safeText(record.result.range),
                betzero: safeText(record.result.betzero), rainbow: safeText(record.result.rainbow),
                bet49: safeText(record.result.bet49),
                totalColor: safeText(record.result.totalColor), totalColor1: safeText(record.result.totalColor1),
                hilo: safeText(record.result.hilo)
            } : null;
            normalizedHistoryUpdates.push({
                drawId,
                sortDrawId,
                record: {
                    drawId,
                    drawDate: safeText(record.drawDate, 64),
                    timestamp: safeText(record.timestamp, 64),
                    settledAt: safeText(record.settledAt, 64),
                    summaryModel: buildPublicSummaryModel(record.summaryModel),
                    optimizer: predictionOptimizer.clean(record.optimizer),
                    tip: tipFollow.clean(record.tip),
                    strategyResults: getStrategyResults({ strategyResults: record.strategyResults }),
                    adaptive: adaptiveRules.cleanRecord(record.adaptive),
                    steps: {
                        bet49: safePublicCount(record.steps?.bet49)
                    },
                    predicted: {
                        betzero: safeArray(record.predicted.betzero, 4).map(Number).filter(value => Number.isInteger(value) && value >= 1 && value <= 49),
                        bet49: bet49Numbers(record.predicted.bet49),
                        betzeroSingle: betzeroSingle.recordPick(record),
                        rainbow: safeText(record.predicted.rainbow),
                        ...(record.predicted.rainbowSkip === '49' && { rainbowSkip: '49' }),
                        totalColor: record.predicted.totalColor && typeof record.predicted.totalColor === 'object' ? {
                            status: safeText(record.predicted.totalColor.status),
                            topColors: safeArray(record.predicted.totalColor.topColors, 3).map(value => String(value).slice(0, 20)),
                            noWinColor: safeText(record.predicted.totalColor.noWinColor)
                        } : null,
                        totalColor1: record.predicted.totalColor1 && typeof record.predicted.totalColor1 === 'object' ? {
                            status: safeText(record.predicted.totalColor1.status),
                            top1: safeArray(record.predicted.totalColor1.top1, 1).map(value => String(value).slice(0, 20))
                        } : null,
                        hilo: safeText(record.predicted.hilo)
                    },
                    result
                }
            });
        }
        try {
            if (incomingEpoch > getDailyHistoryResetAt()) applyDailyHistoryReset(incomingEpoch);
            const currentJson = snapshot.current === null ? null : JSON.stringify(retiredMarkets.clean(snapshot.current));
            const clockJson = JSON.stringify(snapshot.clock);
            siteDb.exec('BEGIN IMMEDIATE');
            try {
                const previousFeed = getPublicPredictionFeedStatement.get();
                if (previousFeed && snapshotAt <= previousFeed.updated_at) {
                    siteDb.exec('ROLLBACK');
                    return sendJson(res, 409, { error: 'A newer prediction snapshot is already stored.' });
                }
                if (snapshot.dailyStreaks !== undefined) dailyStreakArchive.importSummaries(snapshot.dailyStreaks);
                for (const item of normalizedHistoryUpdates) {
                    upsertPublicPredictionHistoryStatement.run(item.drawId, item.sortDrawId, JSON.stringify(retiredMarkets.clean(item.record)));
                }
                savePublicPredictionFeedStatement.run(currentJson, clockJson, '[]', '', snapshotAt);
                syncMarketStatsReset(snapshot.marketStatsResetAt);
                siteDb.exec('COMMIT');
            } catch (error) {
                siteDb.exec('ROLLBACK');
                throw error;
            }
            lastPrediction = snapshot.current;
            keepOwnerBoards();
            publicClock = snapshot.clock;
            predictionWatchdog?.noteSnapshot(snapshot.current?.drawId, hasAnyPick(snapshot.current?.pred));
            if (normalizedHistoryUpdates.length) {
                const historyByDrawId = new Map(predictionLog.map(record => [String(record.drawId), record]));
                for (const item of normalizedHistoryUpdates) historyByDrawId.set(item.drawId, betzeroSingle.enrich(item.record));
                predictionLog = [...historyByDrawId.values()].sort((left, right) => Number(right.drawId) - Number(left.drawId));
                rememberTimeHistory(normalizedHistoryUpdates.map(item => historyByDrawId.get(item.drawId)));
            }
            // The practice predictions show and record the bot's own Learning picks.
            try { learnedPicks.adopt(colorMemory, lastPrediction?.logicStats); } catch (error) { console.error('[Learning] Could not take over the picks:', error.message); }
            try { dailyLogicStreaks.remember(lastPrediction?.logicStats); } catch (error) { console.error('[DailyStreaks] Could not save the logic results:', error.message); }
            return sendJson(res, 200, { ok: true, updatedAt: snapshotAt, marketStatsResetAt: getMarketStatsResetAt() });
        } catch (error) {
            console.error('[PredictionFeed] Could not store an incoming snapshot.');
            return sendJson(res, 500, { error: 'Prediction snapshot could not be stored.' });
        }
    }
    const clientId = parsedUrl.searchParams.get('clientId');

    if (parsedUrl.pathname === '/auth/signup' && req.method === 'POST') {
        try {
            const data = await readRequestJson(req);
            const email = String(data.email || '').trim().toLowerCase();
            const name = String(data.name || '').trim().slice(0, 100);
            if (!allowSiteAuthAttempt(req, res, [
                { scope: 'signup-ip', limit: 10, windowMs: 60 * 60 * 1000 },
                { scope: 'verification-send-email', identity: email.slice(0, 254), limit: 3, windowMs: 60 * 60 * 1000 }
            ])) return;
            if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254 || !name) return sendJson(res, 400, { error: 'Enter your name and a valid email address.' });
            const existing = getSiteUser(email);
            if (existing && existing.emailVerified !== false) return sendJson(res, 409, { error: 'An account with this email already exists. Sign in instead.' });
            // Do not save or overwrite credentials before proof of email ownership.
            const result = await siteEmail.issue(email, name);
            return sendJson(res, 201, result);
        } catch (error) {
            console.error('[SiteAuth] Signup email request failed.');
            return sendJson(res, error.status || 500, { error: error.status ? error.message : 'Signup could not be completed. Please try again.' });
        }
    }

    if (parsedUrl.pathname === '/auth/verification-status' && req.method === 'GET') {
        return sendJson(res, 400, { error: 'Use the code from your latest verification email. Request a new code if you have an older link.' });
    }

    if (parsedUrl.pathname === '/auth/verify-email' && req.method === 'POST') {
        if (!allowSiteAuthAttempt(req, res, [{ scope: 'verify-email-ip', limit: 30, windowMs: 60 * 60 * 1000 }])) return;
        try {
            const data = await readRequestJson(req);
            const password = String(data.password || '');
            const challenge = String(data.challenge || '');
            if (password.length < 10 || password.length > 1024) return sendJson(res, 400, { error: 'Choose a password between 10 and 1024 characters.' });
            const checked = siteEmail.check(challenge, String(data.code || '').trim());
            const salt = crypto.randomBytes(16).toString('hex');
            const passwordHash = await new Promise((resolve, reject) => crypto.scrypt(password, salt, 64,
                (error, key) => error ? reject(error) : resolve(key.toString('hex'))));
            const sessionTokenValue = crypto.randomBytes(32).toString('hex');
            const sessionExpiresAt = Date.now() + 30 * 86400000;
            siteDb.exec('BEGIN IMMEDIATE');
            try {
                // Re-read after hashing in case another request consumed or replaced this code.
                const verification = siteEmail.read(challenge);
                if (!verification || verification.email !== checked.email) {
                    siteDb.exec('ROLLBACK');
                    return sendJson(res, 400, { error: 'This code expired or was replaced. Request a new code.' });
                }
                const existing = getSiteUser(verification.email);
                if (existing && existing.emailVerified !== false) {
                    siteEmail.consume(challenge);
                    siteDb.exec('COMMIT');
                    return sendJson(res, 409, { error: 'Your account is already confirmed. Sign in with your existing password.' });
                }
                const user = existing || {
                    email: verification.email,
                    plan: { tier: 'trial', games: [], expiresAt: null, telegram: false },
                    expiresAt: 0, createdAt: new Date().toISOString()
                };
                Object.assign(user, { name: verification.name, salt, passwordHash, emailVerified: true });
                saveSiteUser(user);
                siteEmail.consume(challenge);
                deleteEmailVerificationStatement.run(user.email);
                siteSessions.create(sessionTokenValue, { email: user.email, expiresAt: sessionExpiresAt });
                siteDb.exec('COMMIT');
            } catch (error) { siteDb.exec('ROLLBACK'); throw error; }
            setSessionCookie(res, sessionTokenValue, 30 * 86400);
            // A delivery failure must not undo a successfully verified account.
            siteEmail.welcome(checked.email, checked.name).catch(() => console.error('[SiteEmail] Welcome email delivery failed.'));
            return sendJson(res, 200, { account: publicAccount({ email: checked.email }), message: 'Your email is verified. Welcome to Emmy-Bet.' });
        } catch (error) {
            return sendJson(res, error.status || 500, { error: error.status ? error.message : 'Email verification could not be completed. Please try again.' });
        }
    }

    if (parsedUrl.pathname === '/auth/resend-verification' && req.method === 'POST') {
        try {
            const data = await readRequestJson(req);
            const email = String(data.email || '').trim().toLowerCase();
            if (!allowSiteAuthAttempt(req, res, [
                { scope: 'resend-verification-ip', limit: 20, windowMs: 60 * 60 * 1000 },
                { scope: 'verification-send-email', identity: email.slice(0, 254), limit: 3, windowMs: 60 * 60 * 1000 }
            ])) return;
            if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) return sendJson(res, 400, { error: 'Enter a valid email address.' });
            const user = getSiteUser(email);
            const pending = siteEmail.pending(email);
            if ((!user || user.emailVerified === false) && (pending || user)) {
                const result = await siteEmail.issue(email, pending?.name || user.name || 'there');
                return sendJson(res, 200, result);
            }
            return sendJson(res, 200, { challenge: crypto.randomBytes(32).toString('hex'), message: 'If this email has a pending signup, a new code will arrive shortly. Otherwise sign up or sign in.' });
        } catch (error) {
            console.error('[SiteAuth] Verification resend failed.');
            return sendJson(res, error.status || 500, { error: error.status ? error.message : 'Verification email could not be sent. Please try again.' });
        }
    }

    if (parsedUrl.pathname === '/auth/login' && req.method === 'POST') {
        try {
            const data = await readRequestJson(req);
            const email = String(data.email || '').trim().toLowerCase();
            if (!allowSiteAuthAttempt(req, res, [
                { scope: 'login-ip', limit: 300, windowMs: 15 * 60 * 1000 },
                { scope: 'login-email', identity: email.slice(0, 254), limit: 10, windowMs: 15 * 60 * 1000 }
            ])) return;
            const user = getSiteUser(email);
            if (!user || !user.salt || !user.passwordHash) return sendJson(res, 401, { error: 'Email or password is incorrect.' });
            const candidate = await new Promise((resolve, reject) => crypto.scrypt(String(data.password || ''), user.salt, 64, (error, key) => error ? reject(error) : resolve(key)));
            if (!crypto.timingSafeEqual(candidate, Buffer.from(user.passwordHash, 'hex'))) return sendJson(res, 401, { error: 'Email or password is incorrect.' });
            if (user.emailVerified === false) {
                return sendJson(res, 403, { error: 'Verify your email before signing in. Open the email verification page to request a code.' });
            }
            const token = crypto.randomBytes(32).toString('hex');
            const expiresAt = Date.now() + 30 * 86400000;
            siteSessions.create(token, { email, expiresAt });
            setSessionCookie(res, token, 30 * 86400);
            return sendJson(res, 200, { account: publicAccount({ email }) });
        } catch { return sendJson(res, 400, { error: 'Invalid login request.' }); }
    }

    // "Forgot password?": emails a link that works once. The answer is the same whether or not the
    // account exists, and it does not wait for the email, so it does not reveal who has an account.
    if (parsedUrl.pathname === '/auth/forgot-password' && req.method === 'POST') {
        let data;
        try { data = await readRequestJson(req); } catch { return sendJson(res, 400, { error: 'The request could not be read.' }); }
        const email = String(data?.email || '').trim().toLowerCase();
        if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) return sendJson(res, 400, { error: 'Enter a valid email address.' });
        if (!siteEmail.configured) return sendJson(res, 503, { error: 'We cannot send emails right now. Please contact support.' });
        if (!allowSiteAuthAttempt(req, res, [
            { scope: 'forgot-ip', limit: 20, windowMs: 60 * 60 * 1000 },
            { scope: 'forgot-email', identity: email, limit: 3, windowMs: 60 * 60 * 1000 }
        ])) return;
        const user = getSiteUser(email);
        if (user && user.emailVerified !== false) {
            siteEmail.passwordReset(email, user.name || 'there', passwordReset.issue(email))
                .catch(() => console.error('[SiteEmail] Password reset email delivery failed.'));
        }
        return sendJson(res, 200, { message: 'If this email has an account, a link to choose a new password is on its way. It works for 30 minutes.' });
    }

    if (parsedUrl.pathname === '/auth/reset-password' && req.method === 'POST') {
        if (!allowSiteAuthAttempt(req, res, [{ scope: 'reset-ip', limit: 20, windowMs: 60 * 60 * 1000 }])) return;
        const oldLink = 'This link has expired or was already used. Ask for a new one.';
        try {
            const data = await readRequestJson(req);
            const password = String(data.password || ''), token = String(data.token || '');
            if (password.length < 10 || password.length > 1024) return sendJson(res, 400, { error: 'Choose a password between 10 and 1024 characters.' });
            if (!passwordReset.email(token)) return sendJson(res, 400, { error: oldLink });
            const salt = crypto.randomBytes(16).toString('hex');
            const passwordHash = await new Promise((resolve, reject) => crypto.scrypt(password, salt, 64,
                (error, key) => error ? reject(error) : resolve(key.toString('hex'))));
            siteDb.exec('BEGIN IMMEDIATE');
            try {
                // Read again after hashing: another request may have used or replaced this link.
                const email = passwordReset.email(token), user = email && getSiteUser(email);
                if (!user) { siteDb.exec('ROLLBACK'); return sendJson(res, 400, { error: oldLink }); }
                saveSiteUser({ ...user, salt, passwordHash });
                passwordReset.forget(email);
                // Signs out every device, in case someone else knew the old password.
                siteDb.prepare("DELETE FROM site_sessions WHERE json_extract(session_json, '$.email') = ? AND COALESCE(json_extract(session_json, '$.admin'), 0) = 0").run(email);
                siteDb.exec('COMMIT');
                siteAuthRateLimits.delete(`login-email:${email}`);
            } catch (error) { siteDb.exec('ROLLBACK'); throw error; }
            return sendJson(res, 200, { ok: true });
        } catch (error) {
            console.error('[SiteAuth] Password reset failed:', error.message);
            return sendJson(res, 500, { error: 'Your password could not be changed. Please try again.' });
        }
    }

    // Contact page. The owner gets a Telegram note without the sender's details, and reads it in Owner Tools.
    if (parsedUrl.pathname === '/public-contact' && req.method === 'POST') {
        let data;
        try { data = await readRequestJson(req); } catch { return sendJson(res, 400, { error: 'The message could not be read.' }); }
        if (!allowSiteAuthAttempt(req, res, [{ scope: 'contact-ip', limit: 10, windowMs: 60 * 60 * 1000 }])) return;
        try {
            const saved = supportMessages.add(data);
            if (!saved.repeated && Date.now() - lastContactAlertAt > 10 * 60000) {
                lastContactAlertAt = Date.now();
                sendOwnerAlert('✉️ <b>New support message</b>\nOpen Messages in Owner Tools on the website to read it.').catch(() => {});
            }
            return sendJson(res, 201, { ok: true });
        } catch (error) {
            if (!error.status) console.error('[Contact] Message could not be saved:', error.message);
            return sendJson(res, error.status || 500, { error: error.status ? error.message : 'Your message could not be sent. Please try again.' });
        }
    }
    if (parsedUrl.pathname === '/admin/messages') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Admin sign-in required.' });
        try {
            if (req.method === 'POST') {
                const data = await readRequestJson(req);
                supportMessages.change(String(data.id || ''), String(data.action || ''));
            }
            return sendJson(res, 200, supportMessages.list());
        } catch (error) { return sendJson(res, error.status || 400, { error: error.status ? error.message : 'The messages could not be updated.' }); }
    }

    if (parsedUrl.pathname === '/auth/me' && req.method === 'GET') {
        const session = siteSession(req);
        if (!session || session.admin) return sendJson(res, 401, { error: 'Sign in to view your plan.' });
        const user = getSiteUser(session.email);
        if (!user) return sendJson(res, 401, { error: 'Sign in to view your plan.' });
        return sendJson(res, 200, { account: publicAccount(session) });
    }

    if (parsedUrl.pathname === '/account/journal' || parsedUrl.pathname.startsWith('/account/journal/')) {
        const session = siteSession(req);
        const user = session && !session.admin ? getSiteUser(session.email) : null;
        if (!user) return sendJson(res, 401, { error: 'Sign in to open your betting journal.' });
        const account = session.email;
        if (parsedUrl.pathname === '/account/journal' && req.method === 'GET') {
            // Bring in automation runs that finished since the last visit (the journal still opens if the worker is down).
            let imported = 0;
            try {
                const status = await Promise.race([automationBridge.status(account), new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000))]);
                imported = tradeJournal.importRuns(account, status?.control?.journalRuns);
            } catch { /* not linked or worker unavailable */ }
            return sendJson(res, 200, { entries: tradeJournal.list(account), imported });
        }
        if (req.method === 'POST') {
            let data;
            try { data = await readRequestJson(req); } catch { return sendJson(res, 400, { error: 'The journal request could not be read. Please try again.' }); }
            if (parsedUrl.pathname === '/account/journal') {
                const saved = tradeJournal.save(account, data?.entry);
                return saved.error ? sendJson(res, saved.status || 400, { error: saved.error }) : sendJson(res, 200, { entry: saved.entry });
            }
            if (parsedUrl.pathname === '/account/journal/delete') {
                const removed = tradeJournal.remove(account, data?.id);
                return removed ? sendJson(res, 200, { ok: true }) : sendJson(res, 404, { error: 'That journal entry no longer exists.' });
            }
            if (parsedUrl.pathname === '/account/journal/clear') {
                if (data?.confirm !== 'DELETE') return sendJson(res, 400, { error: 'Type DELETE to confirm clearing your journal.' });
                return sendJson(res, 200, { ok: true, deleted: tradeJournal.clear(account) });
            }
        }
    }

    // Auto tips: the assistant's own call for the open draw, worked out on the server without Claude,
    // so it is free and does not count towards the daily questions. The chat asks every few seconds
    // while auto tips are on and shows a tip when a new draw opens.
    // Losing runs per game for the Automation page's max-steps warning: usual, the run to be ready
    // for (9 in 10 past losing runs ended by it), worst seen, and what that run costs at a 100 stake.
    if (parsedUrl.pathname === '/account/loss-runs' && req.method === 'GET') {
        const session = siteSession(req);
        const account = session?.admin ? 'owner' : session?.email;
        if (!account) return sendJson(res, 401, { error: 'Sign in first.' });
        if (!allowSiteAuthAttempt(req, res, [{ scope: 'loss-runs', identity: account, limit: 20, windowMs: 60000 }])) return;
        const insights = require('./assistant-insights').cachedInsights(predictionLog);
        const markets = {};
        for (const market of tipFollow.GAME_MARKETS) {
            const m = insights?.markets?.[market];
            if (!m?.completedRuns || !m.badLosingRun) continue;
            const cost = automationStrategy.reserve(market, 100, m.badLosingRun);
            markets[market] = { usual: require('./assistant-insights').usualLosses(m), bad: m.badLosingRun, worst: m.longestLosses, cost100: Number.isFinite(cost) ? cost : null };
        }
        return sendJson(res, 200, { markets });
    }
    if (parsedUrl.pathname === '/account/assistant/tip' && req.method === 'GET') {
        const session = siteSession(req);
        const account = session?.admin ? aiAssistant.OWNER : session?.email;
        if (!account) return sendJson(res, 401, { error: 'Sign in to use the assistant.' });
        if (!aiAssistant.status(account).available) return sendJson(res, 403, { error: 'The assistant is not turned on for your account.' });
        if (!allowSiteAuthAttempt(req, res, [{ scope: 'assistant-tip', identity: account, limit: 40, windowMs: 60000 }])) return;
        const insights = require('./assistant-insights').cachedInsights(predictionLog);
        const names = require('./assistant-insights').MARKET_NAMES;
        // Auto tips are per Balls49 draw: Virtual Football has no tip of its own.
        const picked = aiAssistant.keepTo(account, assistantFocus(parsedUrl.searchParams.get('market')));
        const focus = picked.filter(market => market !== VFOOTBALL);
        const football = picked.includes(VFOOTBALL) ? footballTip(footballFocus(parsedUrl.searchParams.get('football'))) : null;
        if (picked.length && !focus.length) return sendJson(res, 200, { ready: false, football });
        const live = assistantLiveDraw(session, insights, focus.length ? focus : ASSISTANT_MARKETS);
        if (!live.markets) return sendJson(res, 200, { ready: false, football });
        // Losing streaks for the game: now, usual, the one to be ready for (9 in 10 ended by then), worst seen.
        const streakOf = market => {
            const m = insights?.markets?.[market];
            if (!m || !m.completedRuns) return null;
            return { now: m.currentLosses, usual: require('./assistant-insights').usualLosses(m),
                bad: m.badLosingRun, worst: m.longestLosses };
        };
        const livePicks = publicLivePicks(lastPrediction.pred);
        const tip = (market, m) => ({ market, pick: m.in_plan ? aiAssistantPick(market, livePicks[market]) : null, skip: m.in_plan && market === 'rainbow' ? livePicks.rainbowSkip || null : null, name: names[market], inPlan: m.in_plan, play: m.in_plan ? m.play : null,
            call: m.in_plan ? m.call : null, why: m.in_plan ? (m.call === 'PLAY' ? m.why : m.against).slice(0, 2) : [],
            streak: m.in_plan ? streakOf(market) : null });
        let tips;
        if (focus.length) tips = focus.map(market => tip(market, live.markets[market]));   // one per picked game
        else {
            // All games: the PLAY with the highest score, else a WAIT for everything.
            const plays = Object.entries(live.markets).filter(([, m]) => m.in_plan && m.call === 'PLAY').sort((a, b) => b[1].score - a[1].score);
            tips = [plays.length ? tip(plays[0][0], plays[0][1])
                : { market: null, name: 'All games', inPlan: true, play: null, call: 'WAIT', why: ['no game has a clear edge over luck this draw'] }];
        }
        let extension = null;
        // What the member's extension does this draw, when it follows the auto tip and is running.
        const automation = session.admin ? null : await assistantAutomation(account);
        const saved = savedTips(live.draw);
        if (automation?.running && automation.mode !== 'off' && saved) {
            const picks = publicLivePicks(lastPrediction.pred);
            const active = tipFollow.MARKETS.filter(market => automation.enabled[market] === true && Number(automation.stakes[market]) > 0 && require('./ai-assistant').playText(market, picks[market]));
            const resting = Object.fromEntries(active.map(market => [market, automation.pause ? tipFollow.resting(market, saved, automation.logicPlay[market], lastPrediction.logicStats) : null]));
            // Follow wins and Follow losses: a chosen logic goes by its latest results on the board, which is what the website has.
            for (const [key, market] of Object.entries(tipFollow.KEY_MARKET)) {
                if (!active.includes(market)) continue;
                const rule = automation.logicPlay[market];
                const held = automation.warningPause && !rule && warningPause.resting(market, { log: [...predictionLog, ...followTail], drawId: live.draw });
                if (held) resting[market] = { ...held, warning: true };
                if (resting[market]) continue;
                const recent = rule && lastPrediction.logicStats?.markets?.[market]?.find(l => l.rule === rule)?.recent;
                resting[market] = winFollow.wait(automation.winFollow[key], automation.lossFollow[key], rule ? [...(recent || '')].reverse().map(x => ({ W: 'WIN', L: 'LOSS' })[x]) : winFollow.fromLog([...predictionLog, ...followTail], market, live.draw));
            }
            extension = { mode: automation.mode, plays: tipFollow.plays(automation.mode, saved, active.filter(market => !resting[market])).map(market => names[market]),
                resting: active.filter(market => resting[market]).map(market => ({ name: names[market], ...resting[market] })) };
        }
        return sendJson(res, 200, { ready: true, draw: live.draw, secondsLeft: live.seconds_left, tips, extension, football });
    }

    // AI assistant chat. The owner always has it; a member once the owner turns it on for them.
    // The answer streams back as plain text. Chats are not stored here: the browser sends the
    // conversation with each question.
    if (parsedUrl.pathname === '/account/assistant') {
        const session = siteSession(req);
        const account = session?.admin ? aiAssistant.OWNER : session?.email;
        if (!account) return sendJson(res, 401, { error: 'Sign in to use the assistant.' });
        if (req.method === 'GET') return sendJson(res, 200, aiAssistant.status(account));
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
        const access = aiAssistant.status(account);
        if (!access.access) return sendJson(res, 403, { error: 'The assistant is not turned on for your account yet. Ask the owner to turn it on.' });
        if (!access.available) return sendJson(res, 503, { error: 'The assistant is switched off right now. Please check back later.' });
        if (!allowSiteAuthAttempt(req, res, [{ scope: 'assistant', identity: account, limit: 8, windowMs: 60000 }])) return;
        let data;
        try { data = JSON.parse(await readRequestText(req, 65536)); } catch { return sendJson(res, 400, { error: 'Your question could not be read. Please send it again.' }); }
        const cleaned = aiAssistant.cleanMessages(data?.messages);
        if (cleaned.error) return sendJson(res, 400, { error: cleaned.error });
        if (!aiAssistant.claim(account)) return sendJson(res, 429, { error: `You have used all ${access.limit} questions for today. The count starts again at midnight, Nigeria time.` });
        // The facts: prediction history figures, the live draw, and this member's own data.
        let automation;
        try { automation = await Promise.race([automationBridge.status(account), new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000))]); }
        catch { automation = { unavailable: true }; }
        const user = session.admin ? null : getSiteUser(session.email);
        // The member can pick games in the chat; then only those games' figures are sent.
        const focus = aiAssistant.keepTo(account, assistantFocus(data?.markets ?? data?.market));
        const football = focus.includes(VFOOTBALL);
        const ballsFocus = focus.filter(market => market !== VFOOTBALL);
        const focusMarkets = ballsFocus.length ? ballsFocus : football ? [] : ASSISTANT_MARKETS;
        let footballFacts = null;
        const footballMarkets = footballFocus(data?.footballMarkets);
        if (football) { try { footballFacts = virtualFootball.assistantFacts(Date.now(), footballMarkets); } catch (error) { console.warn('[assistant] virtual football facts:', error.message); footballFacts = { feed: 'unavailable' }; } }
        const insights = require('./assistant-insights').cachedInsights(predictionLog);
        // The assistant decides from its own figures: AI Optimize's record is left out.
        const siteFacts = { ...insights, markets: Object.fromEntries(focusMarkets.map(m => {
            const { aiOptimizeRecord, ...rest } = insights.markets[m]; return [m, rest]; })) };
        const covers = aiAssistant.marketsFor(account);
        const context = {
            covers: covers && covers.map(m => m === VFOOTBALL ? 'Virtual Football' : require('./assistant-insights').MARKET_NAMES[m]).join(', '),
            focus: focus.length ? focus.map(m => m === VFOOTBALL ? `Virtual Football (${footballMarkets.length ? footballMarkets.map(k => FOOTBALL_NAMES[k]).join(', ') : 'all markets'})` : require('./assistant-insights').MARKET_NAMES[m]).join(', ') : 'All games',
            football: footballFacts,
            site: siteFacts,
            live: assistantLiveDraw(session, insights, focusMarkets),
            member: require('./ai-assistant').memberSummary({
                automation, journal: session.admin ? [] : tradeJournal.list(account),
                plan: session.admin ? 'owner: every market' : { tier: publicAccount(session)?.plan?.tier || 'trial', live_markets: assistantPlanMarkets(session) },
                firstName: session.admin ? 'Owner' : String(user?.name || '').trim().split(/\s+/)[0] || null }),
            nowLagos: new Date(Date.now() + 3600000).toISOString().slice(0, 16).replace('T', ' ')
        };
        const controller = new AbortController();
        res.on('close', () => { if (!res.writableEnded) controller.abort(); });
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
        let wrote = false;
        try {
            const result = await aiAssistant.answer({ context, messages: cleaned.messages, signal: controller.signal, onText: text => { wrote = true; res.write(text); } });
            aiAssistant.record(account, result.usage);
            if (result.stopReason === 'refusal') res.write(wrote ? '\n\nI had to stop this answer. Please ask in a different way.' : 'I can\'t help with that. Ask me about the predictions, your results or your automation.');
            else if (result.stopReason === 'max_tokens') res.write('\n\n(The answer was cut short. Ask me to continue.)');
        } catch (error) {
            const message = aiAssistant.failure(error);
            if (message) {
                console.error(`Assistant request failed: ${error?.status || ''} ${error?.name || ''}`);
                res.write(wrote ? `\n\n${message}` : message);
            }
        }
        return res.end();
    }

    if (parsedUrl.pathname === '/account/stake-plans' && req.method === 'GET') {
        const session = siteSession(req);
        if (!session || session.admin) return sendJson(res, 401, { error: 'Sign in to manage your personal stake plans.' });
        const user = getSiteUser(session.email);
        if (!user) return sendJson(res, 401, { error: 'Sign in to manage your personal stake plans.' });
        return sendJson(res, 200, { plans: reconcilePredictionStakePlans(user) });
    }

    if (parsedUrl.pathname === '/account/stake-plan' && req.method === 'POST') {
        const session = siteSession(req);
        if (!session || session.admin) return sendJson(res, 401, { error: 'Sign in to manage your personal stake plans.' });
        const user = getSiteUser(session.email);
        if (!user) return sendJson(res, 401, { error: 'Sign in to manage your personal stake plans.' });
        try {
            const data = await readRequestJson(req);
            const market = String(data.market || '');
            const baseAmount = Number(data.baseAmount);
            if (!siteMarkets.includes(market)) return sendJson(res, 400, { error: 'Choose a valid prediction market.' });
            if (!Number.isFinite(baseAmount) || baseAmount < 0.01 || baseAmount > 1_000_000_000) {
                return sendJson(res, 400, { error: 'Enter a base stake of at least ₦0.01 and no more than ₦1,000,000,000.' });
            }
            if (typeof data.locked !== 'boolean') return sendJson(res, 400, { error: 'Choose whether to lock this base stake.' });
            const plans = reconcilePredictionStakePlans(user);
            const existingPlan = plans[market];
            const plan = data.locked
                ? {
                    baseAmount: Math.round(baseAmount * 100) / 100,
                    locked: true,
                    step: 1,
                    lastProcessedDrawId: String(latestSettledPredictionDrawId())
                }
                : {
                    baseAmount: Math.round(baseAmount * 100) / 100,
                    locked: false,
                    step: Number.isSafeInteger(existingPlan?.step) ? existingPlan.step : 1,
                    lastProcessedDrawId: existingPlan?.lastProcessedDrawId || String(latestSettledPredictionDrawId())
                };
            plans[market] = plan;
            user.predictionStakePlans = plans;
            saveSiteUser(user);
            return sendJson(res, 200, { market, plan });
        } catch {
            return sendJson(res, 400, { error: 'The stake plan could not be saved. Please try again.' });
        }
    }

    if (parsedUrl.pathname === '/auth/logout' && req.method === 'POST') {
        const token = sessionToken(req);
        if (token) siteSessions.delete(token);
        clearSessionCookie(res);
        return sendJson(res, 200, { ok: true });
    }

    if (parsedUrl.pathname === '/admin/security') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Admin sign-in required.' });
        if (req.method === 'GET') return sendJson(res, 200, ownerSecurity.status());
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
        if (!allowSiteAuthAttempt(req, res, [{scope:'owner-security',limit:10,windowMs:600000}])) return;
        try {
            const data = await readRequestJson(req);
            if (data.action === 'begin') return sendJson(res, 200, ownerSecurity.begin(data.key));
            if (data.action === 'confirm') {
                const result = ownerSecurity.confirm(data.key, data.code);
                const token = sessionToken(req), session = siteSessions.get(token);
                session.ownerVersion = ownerSecurity.version(); siteSessions.update(token,session);
                return sendJson(res, 200, result);
            }
            if (data.action === 'disable') ownerSecurity.disable(data.key,data.code);
            else if (data.action === 'revoke') ownerSecurity.revoke(data.key,data.code);
            else return sendJson(res, 400, { error: 'Unknown security action.' });
            clearSessionCookie(res);
            return sendJson(res, 200, {ok:true, signedOut:true});
        } catch(error) { return sendJson(res, error.status || 400, {error:error.status ? error.message : 'Security change failed. Refresh setup and try again.'}); }
    }

    if (parsedUrl.pathname === '/admin/session' && req.method === 'POST') {
        if (!allowSiteAuthAttempt(req, res, [{ scope: 'admin-key-ip', limit: 20, windowMs: 60 * 60 * 1000 }])) return;
        if (!SITE_ADMIN_KEY) return sendJson(res, 503, { error: 'Set SITE_ADMIN_KEY in the server environment first.' });
        try {
            const data = await readRequestJson(req);
            ownerSecurity.verify(data.key, data.code);
            const token = crypto.randomBytes(32).toString('hex');
            siteSessions.create(token, { admin: true, ownerVersion: ownerSecurity.version(), previewTier: null, previewGames: [], expiresAt: Date.now() + 8 * 3600000 });
            setSessionCookie(res, token, 8 * 3600);
            return sendJson(res, 200, { ok: true });
        } catch (error) { return sendJson(res, error.status || 400, { error: error.status ? error.message : 'Invalid admin request.' }); }
    }

    if (parsedUrl.pathname === '/public-suggestions-status' && req.method === 'GET') {
        return sendJson(res, 200, { revision: getSuggestionsRevision() });
    }
    if (parsedUrl.pathname === '/public-safest-plans' && req.method === 'GET') {
        try { return sendJson(res, 200, await safestPlans.read(parsedUrl.searchParams.get('base'))); }
        catch (error) {
            if (!error.status) console.error('[SafestPlans]', error.message);
            return sendJson(res, 503, { error: error.status ? error.message : 'Try again in a minute.' });
        }
    }
    if (parsedUrl.pathname === '/public-suggestions' && req.method === 'GET') {
        const range = parsedUrl.searchParams.get('limit'), requested = Number(range) || 100, revision = getSuggestionsRevision();
        // Today is the whole prediction history; the last 7 days come from the saved results. Both are worked out once per draw.
        if (range === 'today' || range === 'week') {
            if (longSuggestions[range]?.revision !== revision) {
                const records = range === 'today' ? predictionLog : savedRecords(timeHistory.read({ days: 7 }), 7);
                const latest = predictionLog.find(record => record?.result);
                longSuggestions[range] = { ...historySuggestions(records, Infinity), requested: null, lastSettledAt: latest?.settledAt || null, revision };
            }
            return sendJson(res, 200, longSuggestions[range]);
        }
        const limit = [50, 100, 200, 500, 1000].includes(requested) ? requested : 100;
        return sendJson(res, 200, { ...historySuggestions(predictionLog, limit), revision });
    }
    if (parsedUrl.pathname === '/public-videos' && req.method === 'GET') {
        return sendJson(res, 200, { videos: siteDb.prepare('SELECT id, youtube_id AS youtubeId, title, description FROM site_videos ORDER BY position, created_at, id').all() });
    }
    if (parsedUrl.pathname === '/admin/videos' && req.method === 'POST') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Admin sign-in required.' });
        try {
            const data = await readRequestJson(req);
            const id = String(data.id || '');
            if (data.action === 'save') {
                const videoId = youtubeId(data.url);
                const title = String(data.title || '').trim();
                const description = String(data.description || '').trim();
                if (!title || title.length > 160 || description.length > 2000) return sendJson(res, 400, { error: 'Add a title up to 160 characters and a description up to 2,000 characters.' });
                if (id) {
                    if (!siteDb.prepare('SELECT id FROM site_videos WHERE id = ?').get(id)) return sendJson(res, 404, { error: 'Video no longer exists. Refresh the list.' });
                    siteDb.prepare('UPDATE site_videos SET youtube_id = ?, title = ?, description = ? WHERE id = ?').run(videoId, title, description, id);
                } else {
                    const position = siteDb.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS next FROM site_videos').get().next;
                    siteDb.prepare('INSERT INTO site_videos VALUES (?, ?, ?, ?, ?, ?)').run(crypto.randomUUID(), videoId, title, description, position, Date.now());
                }
            } else if (data.action === 'delete') {
                siteDb.prepare('DELETE FROM site_videos WHERE id = ?').run(id);
            } else if (data.action === 'move' && ['up', 'down'].includes(data.direction)) {
                const ids = siteDb.prepare('SELECT id FROM site_videos ORDER BY position, created_at, id').all().map(v => v.id);
                const index = ids.indexOf(id), other = index + (data.direction === 'up' ? -1 : 1);
                if (index < 0) return sendJson(res, 404, { error: 'Video no longer exists.' });
                if (other >= 0 && other < ids.length) {
                    [ids[index], ids[other]] = [ids[other], ids[index]];
                    siteDb.exec('BEGIN IMMEDIATE');
                    try {
                        const update = siteDb.prepare('UPDATE site_videos SET position = ? WHERE id = ?');
                        ids.forEach((key, position) => update.run(position, key));
                        siteDb.exec('COMMIT');
                    } catch (error) { siteDb.exec('ROLLBACK'); throw error; }
                }
            } else return sendJson(res, 400, { error: 'Invalid video action.' });
            return sendJson(res, 200, { ok: true });
        } catch (error) {
            return sendJson(res, 400, { error: /UNIQUE/.test(error.message) ? 'This video is already in your library.' : 'Could not save the change. Use a valid HTTPS YouTube video link and try again.' });
        }
    }

    if (parsedUrl.pathname === '/admin/automation-overview' && req.method === 'GET') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Admin sign-in required.' });
        try {
            const overview = await require('./extension-subscriptions').request({ action: 'automation-overview' }, PREDICTION_INGEST_SECRET);
            // Add each member's name from their website account, then hide all but the first
            // three letters of names and email addresses (the owner asked not to see them in full).
            const { maskName, maskEmail } = require('./automation-overview');
            for (const row of overview.rows || []) {
                const user = row.member.includes('@') ? getSiteUser(row.member) : null;
                row.name = user?.name ? maskName(user.name) : null;
                if (row.access !== 'owner') row.member = maskEmail(row.member);
            }
            return sendJson(res, 200, overview);
        } catch { return sendJson(res, 503, { error: 'The betting worker did not answer. Check that it is running, then refresh.' }); }
    }

    if (parsedUrl.pathname === '/admin/automation-pause' && req.method === 'POST') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Admin sign-in required.' });
        let data;
        try { data = await readRequestJson(req); } catch { return sendJson(res, 400, { error: 'The request could not be read.' }); }
        if (typeof data?.paused !== 'boolean') return sendJson(res, 400, { error: 'Choose pause or resume.' });
        try {
            const result = await require('./extension-subscriptions').request({ action: 'automation-pause', clientId: String(data.clientId || ''), paused: data.paused, note: String(data.note || '').slice(0, 200) }, PREDICTION_INGEST_SECRET);
            return sendJson(res, 200, result);
        } catch { return sendJson(res, 503, { error: 'The betting worker did not confirm the change. Refresh to see the current state, then try again.' }); }
    }

    // Owner: who has the assistant, usage and cost, and the on / off switch.
    if (parsedUrl.pathname === '/admin/assistant') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Admin sign-in required.' });
        if (req.method === 'GET') return sendJson(res, 200, aiAssistant.overview());
        if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method not allowed.' });
        let data;
        try { data = await readRequestJson(req); } catch { return sendJson(res, 400, { error: 'The request could not be read.' }); }
        if (data?.action === 'switch') {
            if (typeof data.enabled !== 'boolean') return sendJson(res, 400, { error: 'Choose on or off.' });
            aiAssistant.setEnabled(data.enabled);
            return sendJson(res, 200, aiAssistant.overview());
        }
        const email = String(data?.email || '').trim().toLowerCase();
        if (data?.action === 'grant') {
            if (!getSiteUser(email)) return sendJson(res, 404, { error: 'No account uses this email. The member needs to sign up first.' });
            if (!aiAssistant.grant(email, data.markets ?? null)) return sendJson(res, 400, { error: 'Choose at least one prediction for the assistant.' });
            return sendJson(res, 200, aiAssistant.overview());
        }
        if (data?.action === 'revoke') { aiAssistant.revoke(email); return sendJson(res, 200, aiAssistant.overview()); }
        return sendJson(res, 400, { error: 'Choose turn on, turn off or switch.' });
    }

    if (parsedUrl.pathname === '/admin/users' && req.method === 'GET') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Admin sign-in required.' });
        const users = getSiteUsers().map(({ email, name, createdAt, plan, expiresAt, emailVerified, extensionExpiresAt }) => ({
            email,
            name,
            createdAt,
            plan,
            expiresAt,
            extensionExpiresAt: extensionExpiresAt || null,
            identityStatus: emailVerified === true ? 'confirmed' : emailVerified === false ? 'needs-confirmation' : 'legacy',
            approvalStatus: expiresAt > Date.now() ? 'approved' : expiresAt > 0 ? 'expired' : 'pending'
        })).sort((left, right) => Number(left.approvalStatus === 'approved') - Number(right.approvalStatus === 'approved')
            || left.email.localeCompare(right.email));
        return sendJson(res, 200, { users });
    }

    // Reminder emails before a plan ends: the owner's switch, and each member's own.
    if (parsedUrl.pathname === '/admin/plan-reminders' && ['GET', 'POST'].includes(req.method)) {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Admin sign-in required.' });
        if (req.method === 'POST') {
            let data;
            try { data = await readRequestJson(req); } catch { return sendJson(res, 400, { error: 'The request could not be read.' }); }
            if (typeof data?.on !== 'boolean') return sendJson(res, 400, { error: 'Choose on or off.' });
            planReminders.set(data.on);
            if (data.on) planReminders.tick().catch(error => console.error('[PlanReminders]', error.message));
        }
        return sendJson(res, 200, planReminders.view());
    }
    if (parsedUrl.pathname === '/account/plan-reminders' && req.method === 'POST') {
        const session = siteSession(req);
        if (!session || session.admin || !getSiteUser(session.email)) return sendJson(res, 401, { error: 'Sign in to change your reminders.' });
        let data;
        try { data = await readRequestJson(req); } catch { return sendJson(res, 400, { error: 'The request could not be read.' }); }
        if (typeof data?.on !== 'boolean') return sendJson(res, 400, { error: 'Choose on or off.' });
        const user = getSiteUser(session.email);
        if (!user) return sendJson(res, 401, { error: 'Sign in to change your reminders.' });
        user.planReminders = data.on;
        saveSiteUser(user);
        return sendJson(res, 200, { planReminders: data.on });
    }

    if (parsedUrl.pathname === '/admin/reset-history-streaks' && req.method === 'POST') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Admin sign-in required.' });
        const cutoff = { resetAt: Date.now(), lastDrawId: latestSettledPredictionDrawId() };
        setSiteSettingStatement.run('history_streak_cutoff', JSON.stringify(cutoff));
        return sendJson(res, 200, { ok: true, resetAt: new Date(cutoff.resetAt).toISOString() });
    }

    if (parsedUrl.pathname === '/admin/reset-market-stats' && req.method === 'POST') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Admin sign-in required.' });
        const resetAt = resetMarketStatsTracking();
        return sendJson(res, 200, { ok: true, resetAt: new Date(resetAt).toISOString() });
    }

    if (parsedUrl.pathname === '/admin/delete-user' && req.method === 'POST') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Admin sign-in required.' });
        try {
            const data = await readRequestJson(req);
            const email = String(data.email || '').trim().toLowerCase();
            if (data.confirmEmail !== email) return sendJson(res, 400, { error: 'Type the exact account email to confirm deletion.' });
            const user = getSiteUser(email);
            if (!user) return sendJson(res, 404, { error: 'Account not found.' });
            // Revoke first. If the worker is unavailable, retain the account for retry.
            await automationBridge.revokeAccount(email, !!user.extensionExpiresAt);
            await virtualAutomation.revokeLicence(email);
            siteDb.exec('BEGIN IMMEDIATE');
            try {
                siteDb.prepare("DELETE FROM site_sessions WHERE json_extract(session_json, '$.email') = ? AND COALESCE(json_extract(session_json, '$.admin'), 0) = 0").run(email);
                deleteEmailVerificationStatement.run(email);
                passwordReset.forget(email);
                supportMessages.forget(email);
                planReminders.forget(email);
                siteDb.prepare('DELETE FROM site_automation_reports WHERE account = ?').run(email);
                siteDb.prepare('DELETE FROM site_automation_links WHERE account = ?').run(email);
                siteDb.prepare('DELETE FROM site_virtual_automation_links WHERE account = ?').run(email);
                siteDb.prepare('DELETE FROM site_virtual_licences WHERE account = ?').run(email);
                tradeJournal.clear(email);
                tradeJournal.forgetImports(email);
                aiAssistant.forget(email);
                siteDb.prepare('DELETE FROM site_users WHERE email = ?').run(email);
                setSiteSettingStatement.run('legacy_users_migrated', 'true');
                siteDb.exec('COMMIT');
            } catch (error) { siteDb.exec('ROLLBACK'); throw error; }
            return sendJson(res, 200, { ok: true, email });
        } catch { return sendJson(res, 503, { error: 'Deletion could not finish. Check the worker connection and retry. Extension access may already be revoked.' }); }
    }

    // Owner: every member's virtual football extension, read from the virtual service by their
    // saved key. Names and email addresses show only their first letters, as on the 49ja monitor.
    if (parsedUrl.pathname === '/admin/virtual-monitor' && req.method === 'GET') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Admin sign-in required.' });
        try {
            const overview = await virtualAutomation.overview();
            const { maskName, maskEmail } = require('./automation-overview');
            const rows = overview.rows.map(row => {
                const user = getSiteUser(row.member);
                return { ...row, member: maskEmail(row.member), name: user?.name ? maskName(user.name) : null };
            });
            return sendJson(res, 200, { ...overview, rows });
        } catch (error) { return sendJson(res, error.status || 503, { error: error.status ? error.message : 'The virtual football monitor is unavailable right now.' }); }
    }

    if (parsedUrl.pathname === '/admin/virtual-monitor-command' && req.method === 'POST') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Admin sign-in required.' });
        let data;
        try { data = await readRequestJson(req); } catch { return sendJson(res, 400, { error: 'The request could not be read.' }); }
        try { return sendJson(res, 200, await virtualAutomation.ownerCommand(String(data?.id || ''), data?.type)); }
        catch (error) { return sendJson(res, error.status || 400, { error: error.status ? error.message : 'The command could not be sent.' }); }
    }

    if (parsedUrl.pathname === '/admin/virtual-licences' && req.method === 'GET') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Admin sign-in required.' });
        return sendJson(res, 200, { licences: virtualAutomation.licences() });
    }

    if (parsedUrl.pathname === '/admin/virtual-licence' && req.method === 'POST') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Admin sign-in required.' });
        try {
            const data = await readRequestJson(req);
            const email = String(data.email || '').trim().toLowerCase();
            const user = getSiteUser(email);
            if (data.action === 'revoke') return sendJson(res, 200, await virtualAutomation.revokeLicence(email));
            if (data.action !== 'issue') return sendJson(res, 400, { error: 'Choose issue or revoke.' });
            if (!user) return sendJson(res, 404, { error: 'Create the user account before issuing a licence.' });
            if (user.emailVerified !== true && data.identityConfirmed !== true) {
                return sendJson(res, 400, { error: 'Confirm this person through a known contact method before issuing a licence.' });
            }
            return sendJson(res, 200, { email, ...await virtualAutomation.issueLicence(email, data.months, data.keepDays !== false) });
        } catch (error) { return sendJson(res, error.status || 400, { error: error.status ? error.message : 'Invalid licence request.' }); }
    }

    if (parsedUrl.pathname === '/admin/approve' && req.method === 'POST') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Admin sign-in required.' });
        try {
            const data = await readRequestJson(req);
            const email = String(data.email || '').trim().toLowerCase();
            const user = getSiteUser(email);
            const tier = String(data.tier || '');
            const access = data.access || 'predictions';
            if (!['predictions', 'extension', 'both'].includes(access)) return sendJson(res, 400, { error: 'Choose an access type.' });
            const months = Math.max(1, Math.min(12, Number.parseInt(data.months, 10) || 1));
            const durationUnit = data.durationUnit === undefined ? 'month' : data.durationUnit;
            if (!['week', 'month'].includes(durationUnit)) return sendJson(res, 400, { error: 'Choose a weekly or monthly duration.' });
            if (durationUnit === 'week' && (access !== 'predictions' || tier !== 'premium')) {
                return sendJson(res, 400, { error: 'Weekly access is available only for Premium prediction access.' });
            }
            const games = Array.isArray(data.games)
                ? [...new Set(data.games.filter(game => siteMarkets.includes(game)))] : [];
            if (!user) return sendJson(res, 404, { error: 'Create the user account before approving it.' });
            if (user.emailVerified !== true && data.identityConfirmed !== true) {
                return sendJson(res, 400, { error: 'Confirm this person through a known contact method before approving the account.' });
            }
            if (access !== 'extension' && !['trial', 'premium', 'elite'].includes(tier)) return sendJson(res, 400, { error: 'Choose Trial, Premium, or Elite.' });
            if (access !== 'extension' && tier === 'premium' && !games.length) return sendJson(res, 400, { error: 'Select at least one Premium game.' });
            // Renewing early keeps the days left, unless the owner unticked it. A different plan starts today.
            const days = durationUnit === 'week' ? 7 : months * 30, keepDays = data.keepDays !== false;
            const expiresAt = access === 'extension' ? null
                : planRenewal.endsAt(user.expiresAt, days, { keep: keepDays && planRenewal.samePlan(user.plan, tier, games) });
            const extensionExpiresAt = access === 'predictions' ? null : planRenewal.endsAt(user.extensionExpiresAt, days, { keep: keepDays });
            let extensionKey;
            if (access !== 'predictions') {
                try { extensionKey = (await automationBridge.subscription(email, extensionExpiresAt)).key; }
                catch (error) { return sendJson(res, 503, { error: error.message }); }
                user.extensionExpiresAt = extensionExpiresAt;
            }
            user.emailVerified = true;
            if (access !== 'extension') {
                user.plan = {
                    tier,
                    games: tier === 'elite' ? [...siteMarkets] : tier === 'premium' ? games : [],
                    expiresAt,
                    period: durationUnit,
                    telegram: tier === 'elite'
                };
                user.expiresAt = expiresAt;
            }
            saveSiteUser(user);
            return sendJson(res, 200, { ok: true, extensionKey, user: { email, plan: user.plan, extensionExpiresAt: user.extensionExpiresAt || null } });
        } catch (error) { return sendJson(res, 400, { error: error.status ? error.message : 'Invalid approval request.' }); }
    }

    if (parsedUrl.pathname === '/admin/preview' && req.method === 'POST') {
        const session = siteSession(req);
        if (!session?.admin) return sendJson(res, 401, { error: 'Admin sign-in required.' });
        try {
            const data = await readRequestJson(req);
            const tier = String(data.tier || 'trial');
            if (!['trial', 'premium', 'elite'].includes(tier)) return sendJson(res, 400, { error: 'Choose Trial, Premium, or Elite.' });
            const games = Array.isArray(data.games) ? [...new Set(data.games.filter(game => siteMarkets.includes(game)))] : [];
            session.previewTier = tier;
            session.previewGames = tier === 'elite' ? [...siteMarkets] : tier === 'premium' ? games : [];
            siteSessions.update(sessionToken(req), session);
            return sendJson(res, 200, { ok: true, tier: session.previewTier, games: session.previewGames });
        } catch { return sendJson(res, 400, { error: 'Invalid preview request.' }); }
    }

    if (parsedUrl.pathname === '/admin/football-combinations/delete' && req.method === 'POST') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Owner sign-in required.' });
        let id;
        try { id = String((await readRequestJson(req)).id || ''); } catch { return sendJson(res, 400, { error: 'Invalid request.' }); }
        if (!footballService.deleteCombination(id)) return sendJson(res, 404, { error: 'This combination was already deleted.' });
        return sendJson(res, 200, { ok: true });
    }
    if (parsedUrl.pathname === '/public-football-combinations' && req.method === 'GET') {
        const offset = Number(parsedUrl.searchParams.get('offset') || 0);
        if (!Number.isSafeInteger(offset) || offset < 0) return sendJson(res, 400, { error: 'Invalid page.' });
        return sendJson(res, 200, footballService.combinationHistory(offset, ['WIN', 'LOSS', 'PENDING'].find(r => r === parsedUrl.searchParams.get('result'))));
    }

    if (parsedUrl.pathname === '/public-football' && req.method === 'GET') {
        const football = footballService.read(parsedUrl.searchParams.get('league') || 'PL');
        return sendJson(res, 200, { ...football, error: football.error ? 'Football updates are temporarily unavailable. Saved data may be out of date.' : null });
    }

    if (parsedUrl.pathname === '/admin/basketball-combinations/delete' && req.method === 'POST') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Owner sign-in required.' });
        let id;
        try { id = String((await readRequestJson(req)).id || ''); } catch { return sendJson(res, 400, { error: 'Invalid request.' }); }
        if (!basketballService.deleteCombination(id)) return sendJson(res, 404, { error: 'This combination was already deleted.' });
        return sendJson(res, 200, { ok: true });
    }
    if (parsedUrl.pathname === '/public-basketball-combinations' && req.method === 'GET') {
        const offset = Number(parsedUrl.searchParams.get('offset') || 0);
        if (!Number.isSafeInteger(offset) || offset < 0) return sendJson(res, 400, { error: 'Invalid page.' });
        return sendJson(res, 200, basketballService.combinationHistory(offset, ['WIN', 'LOSS', 'PENDING'].find(r => r === parsedUrl.searchParams.get('result'))));
    }
    if (parsedUrl.pathname === '/public-basketball' && req.method === 'GET') {
        return sendJson(res, 200, basketballService.read(parsedUrl.searchParams.get('league') || 'NBA'));
    }

    if (parsedUrl.pathname === '/public-crest' && req.method === 'GET') {
        let image = null;
        try { image = await footballService.crest(Number(parsedUrl.searchParams.get('id'))); } catch { /* the video shows initials instead */ }
        if (!image) return sendJson(res, 404, { error: 'No badge for this team.' });
        res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': image.length, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
        return res.end(image);
    }

    if (parsedUrl.pathname === '/public-virtual-football' && req.method === 'GET') {
        return sendJson(res, 200, virtualFootball.view());
    }

    if (parsedUrl.pathname === '/public-virtual-football-history' && req.method === 'GET') {
        return sendJson(res, 200, virtualFootball.history(Object.fromEntries(parsedUrl.searchParams)));
    }

    // Owner only: BetZero's Fast and Slow lists (stay-statistics.js), from the worker's latest snapshot.
    if (parsedUrl.pathname === '/admin/stay-statistics' && req.method === 'GET') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Sign in through Owner Tools to view the stay statistics.' });
        keepOwnerBoards();
        const board = lastPrediction?.stayStats || (lastPrediction ? null : ownerBoards.stay) || (SITE_PUBLIC_MODE ? null : stayBoard(lastPrediction?.drawId));
        return sendJson(res, 200, { drawId: lastPrediction?.drawId ?? null, ...(board || { available: false, reason: 'NOT_READY', fastest: [], slowest: [] }) });
    }

    // Owner only: every logic's own picks and record (logic-tracker.js), apart from the live predictions.
    if (parsedUrl.pathname === '/admin/logic-statistics' && req.method === 'GET') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Sign in through Owner Tools to view the logic records.' });
        keepOwnerBoards();
        const board = lastPrediction?.logicStats || (lastPrediction ? null : ownerBoards.logic) || (SITE_PUBLIC_MODE ? null : logicBoard(lastPrediction));
        return sendJson(res, 200, board || { drawId: lastPrediction?.drawId ?? null, ready: false, markets: null });
    }

    // Owner only: every live prediction's and every logic's highest losing streak, day by day (daily-logic-streaks.js).
    if (parsedUrl.pathname === '/admin/daily-losing-streaks' && req.method === 'GET') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Sign in through Owner Tools to view the daily losing streaks.' });
        return sendJson(res, 200, dailyLogicStreaks.read(parsedUrl.searchParams.get('days') === '30' ? 30 : 7));
    }

    // Owner only: which logic each live prediction is locked to (live-logic.js). The worker keeps it.
    if (parsedUrl.pathname === '/admin/live-logic' && ['GET', 'POST'].includes(req.method)) {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Admin sign-in required.' });
        const ask = {};
        if (req.method === 'POST') {
            let data;
            try { data = await readRequestJson(req); } catch { return sendJson(res, 400, { error: 'The request could not be read.' }); }
            ask.market = String(data?.market || ''); ask.rule = data?.rule === null ? null : String(data?.rule || '');
            try { liveLogic.set({}, ask.market, ask.rule === require('./lowest-daily').LOWEST ? null : ask.rule); } catch (error) { return sendJson(res, 400, { error: error.message }); }
        }
        try { return sendJson(res, 200, await (ask.market ? lowestDaily.set(ask.market, ask.rule) : lowestDaily.view())); }
        catch { return sendJson(res, 503, { error: ask.market ? 'The bot did not confirm the change. Refresh to see what is saved, then try again.' : 'The bot did not answer. Check that it is running and updated, then refresh.' }); }
    }

    // Owner only: every market's rule periods and their losing streaks (loss-review.js).
    if (parsedUrl.pathname === '/admin/rule-periods' && req.method === 'GET') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Sign in through Owner Tools to view rule periods.' });
        return sendJson(res, 200, lossReview.periods());
    }

    if (parsedUrl.pathname === '/admin/football' && req.method === 'GET') {
        if (!siteSession(req)?.admin) return sendJson(res, 401, { error: 'Sign in through Owner Tools to view football.' });
        return sendJson(res, 200, footballService.read(parsedUrl.searchParams.get('league') || 'PL'));
    }

    if (parsedUrl.pathname === '/admin/preview' && req.method === 'GET') {
        const session = siteSession(req);
        if (!session?.admin) return sendJson(res, 401, { error: 'Admin sign-in required.' });
        // The owner sees every market until they pick a plan to preview the member view.
        return sendJson(res, 200, { tier: session.previewTier || 'elite', games: session.previewGames || [] });
    }

    if (parsedUrl.pathname === '/admin/logout' && req.method === 'POST') {
        const token = sessionToken(req);
        if (token) siteSessions.delete(token);
        clearSessionCookie(res);
        return sendJson(res, 200, { ok: true });
    }

    if (parsedUrl.pathname === '/update-balance' && req.method === 'POST') {
        let body = ''; req.on('data', chunk => body += chunk);
        req.on('end', () => {
            try {
                const data = JSON.parse(body);
                if (clientId && userSessions[clientId] && data && typeof data.balance === 'number') {
                    const session = userSessions[clientId];
                    if (session.stats.initialBalance === null || session.stats.initialBalance === undefined) {
                        session.stats.initialBalance = data.balance;
                    }
                    if (!Number.isFinite(data.balance) || data.balance < 0) return sendJson(res, 400, { error: "Invalid balance." });
                    session.stats.balanceAt = Date.now();
                    session.stats.liveAccountBalance = data.balance;
                    ownerHold.recordBalance(session, data.balance);

                    if ((session.stats.initialVirtualBalance == null) && data.balance > 0) {
                        session.stats.initialVirtualBalance = data.balance;
                        session.stats.virtualBalance = data.balance;
                    }

                    if (session.stats.initialVirtualBalance != null) {
                        session.stats.totalReturned = Math.round(session.stats.virtualBalance - session.stats.initialVirtualBalance);
                    } else {
                        session.stats.totalReturned = Math.round(data.balance - session.stats.initialBalance);
                    }

                    ['u4', 'bet49', 'color', 'sum', 'totalColor', 'totalColor1'].forEach(key => {
                        session.wallets[key].bankroll = data.balance;
                    });
                }
                res.writeHead(200); return res.end(JSON.stringify({ ok: true }));
            } catch (e) { res.writeHead(400); return res.end(); }
        });
        return;
    }

    if (parsedUrl.pathname === '/global-config' && req.method === 'POST') {
        let body = ''; req.on('data', chunk => body += chunk);
        req.on('end', () => {
            try {
                const cfg = JSON.parse(body);
                if (cfg.stakes) {
                    const validateStake = (val) => {
                        const num = parseInt(val, 10);
                        if (isNaN(num) || num < 0) return 0;
                        if (num > 50000) return 50000; 
                        return num;
                    };
                    if (cfg.stakes.betzero !== undefined) globalDefaultStakes.u4 = validateStake(cfg.stakes.betzero);
                    if (cfg.stakes.bet49 !== undefined) globalDefaultStakes.bet49 = validateStake(cfg.stakes.bet49);
                    if (cfg.stakes.rainbow !== undefined) globalDefaultStakes.color = validateStake(cfg.stakes.rainbow);
                    if (cfg.stakes.hilo !== undefined) globalDefaultStakes.sum = validateStake(cfg.stakes.hilo);
                    if (cfg.stakes.totalColor !== undefined) globalDefaultStakes.totalColor = validateStake(cfg.stakes.totalColor);
                    if (cfg.stakes.totalColor2 !== undefined) globalDefaultStakes.totalColor2 = validateStake(cfg.stakes.totalColor2);
                    if (cfg.stakes.totalColor1 !== undefined) globalDefaultStakes.totalColor1 = validateStake(cfg.stakes.totalColor1);
                    for (let id in userSessions) {
                        userSessions[id].config.initialStakes.u4 = globalDefaultStakes.u4;
                        userSessions[id].config.initialStakes.bet49 = globalDefaultStakes.bet49;
                        userSessions[id].config.initialStakes.color = globalDefaultStakes.color;
                        userSessions[id].config.initialStakes.sum = globalDefaultStakes.sum;
                        userSessions[id].config.initialStakes.totalColor = globalDefaultStakes.totalColor;
                        userSessions[id].config.initialStakes.totalColor2 = globalDefaultStakes.totalColor2;
                        userSessions[id].config.initialStakes.totalColor1 = globalDefaultStakes.totalColor1;
                    }
                }
                res.writeHead(200); return res.end(JSON.stringify({ ok: true }));
            } catch (e) { 
                res.writeHead(400); return res.end(JSON.stringify({ error: 'Invalid global config' })); 
            }
        });
        return;
    }

    if (parsedUrl.pathname === '/public-daily-streaks' && req.method === 'GET') {
        const dates = dailyStreakArchive.dates();
        const day = parsedUrl.searchParams.get('day') || dates[0];
        return sendJson(res, 200, { dates, selected: dates.includes(day) ? dailyStreakArchive.read(day) : null });
    }

    // Home page: the average worst losing streak a day in each game, never the single worst one.
    if (parsedUrl.pathname === '/public-streak-averages' && req.method === 'GET') {
        return sendJson(res, 200, { ...dailyStreakArchive.averages(), virtual: virtualFootball.dailyAverages() });
    }

    // The losing streak warning of every 49ja game for the draw being played. It holds past results only, no picks.
    if (parsedUrl.pathname === '/public-streak-warnings' && req.method === 'GET') {
        try { return sendJson(res, 200, await streakWarnings()); }
        catch (error) { console.error('[StreakWarning]', error.message); return sendJson(res, 503, { error: 'The losing streak warning is not available right now.' }); }
    }

    // Compact per-draw outcomes for Time Analysis: [drawId, drawDate, one letter per market].
    if (parsedUrl.pathname === '/public-time-history' && req.method === 'GET') {
        return sendJson(res, 200, timeHistory.read({ days: parsedUrl.searchParams.get('days'), afterDrawId: parsedUrl.searchParams.get('after') }));
    }

    // Why picks lost, per market, for the Statistics Analysis page.
    // Each rule's longest losing streak per market (loss-review.js), for the rule tags; the worker reads it too.
    if (parsedUrl.pathname === '/public-rule-worst' && req.method === 'GET') {
        return sendJson(res, 200, worstByRule(lossReview.periods()));
    }

    if (parsedUrl.pathname === '/public-loss-review' && req.method === 'GET') {
        return sendJson(res, 200, lossReview.read({ days: parsedUrl.searchParams.get('days'), since: parsedUrl.searchParams.get('since'), fromDraw: parsedUrl.searchParams.get('fromDraw') }));
    }

    // How many balls of each colour came out per draw: the last 100 draws, and today. Finished draws only.
    if (parsedUrl.pathname === '/public-color-counts' && req.method === 'GET') {
        // Open pages ask every few seconds, so one answer is used for two seconds.
        if (Date.now() - colorCountsCache.at > 2000) colorCountsCache = { at: Date.now(), body: { ...colorCounts.read(predictionLog, keptColorDraws()), next: colorMemory.read(), practice: colorMemory.practice().record, live: learningIsLive('rainbow') } };
        return sendJson(res, 200, colorCountsCache.body);
    }

    // Total Color 3-way: what came after every result, and how the practice picks did. Never the pick for the next draw.
    if (parsedUrl.pathname === '/public-total-color' && req.method === 'GET') {
        const next = colorMemory.read('totalColor');
        return sendJson(res, 200, { latest: next.now && { drawId: next.now.drawId }, next, practice: colorMemory.practice('totalColor').record, live: learningIsLive('totalColor') });
    }

    // BetZero: what the numbers did in the next draw, and how the four practice numbers did. Never the pick for the next draw.
    if (parsedUrl.pathname === '/public-betzero-learning' && req.method === 'GET') {
        const next = colorMemory.read('betzero');
        return sendJson(res, 200, { latest: next.now && { drawId: next.now.drawId }, next, practice: colorMemory.practice('betzero').record, live: learningIsLive('betzero'), repeat: colorMemory.practice('betzeroRepeat').record, repeatLive: learningIsLive('betzero', learnedPicks.HIGHEST) });
    }

    // The same for BetZero Single, Bet49, Winning Color and High / Low.
    if (parsedUrl.pathname === '/public-learning' && req.method === 'GET') {
        const market = parsedUrl.searchParams.get('market');
        if (!['betzeroSingle', 'bet49', 'totalColor1', 'hilo'].includes(market)) return sendJson(res, 400, { error: 'Unknown market.' });
        const next = colorMemory.read(market);
        return sendJson(res, 200, { latest: next.now && { drawId: next.now.drawId }, next, practice: colorMemory.practice(market).record, live: learningIsLive(market) });
    }

    if (parsedUrl.pathname === '/public-history' && req.method === 'GET') {
        const limit = Math.min(1000, Math.max(1, parseInt(parsedUrl.searchParams.get('limit'), 10) || 100));
        const offset = Math.max(0, parseInt(parsedUrl.searchParams.get('offset'), 10) || 0);
        const records = predictionLog.filter(p => p && p.drawId !== undefined && p.drawId !== null && p.result && typeof p.result === 'object');
        const selectedRecords = parsedUrl.searchParams.get('range') === 'all' ? records : records.slice(0, limit);
        const historyCutoff = getHistoryStreakCutoff();
        // Keep every historical row; only streak calculations use this cutoff.
        // A strict settlement timestamp also excludes old backfilled results.
        const statsRecords = historyCutoff ? selectedRecords.filter(record =>
            Number(record.drawId) > historyCutoff.lastDrawId
            && Date.parse(record.settledAt || '') > historyCutoff.resetAt
        ) : selectedRecords;
        const worstLosingStreaks = {};
        for (const market of Object.keys(PUBLIC_MARKET_RESULT_KEYS)) {
            let current = 0, maximum = 0;
            for (const record of statsRecords.slice().reverse()) {
                if (record.result[market] === 'WIN') current = 0;
                if (record.result[market] === 'LOSS') maximum = Math.max(maximum, ++current);
            }
            worstLosingStreaks[market] = maximum;
        }
        const publicPredictions = records.slice(offset, offset + limit).map(p => ({
            drawId: String(p.drawId ?? ''),
            drawDate: p.drawDate || p.timestamp || null,
            status: p.result && typeof p.result === 'object' ? 'SETTLED' : 'PENDING',
            summaryModel: getRecordSummaryModel(p),
            steps: p.steps && typeof p.steps === 'object' ? {
                bet49: safePublicCount(p.steps.bet49)
            } : null,
            predicted: {
                betzero: Array.isArray(p.predicted?.betzero) ? p.predicted.betzero : [],
                bet49: bet49Numbers(p.predicted?.bet49),
                betzeroSingle: betzeroSingle.recordPick(p),
                rainbow: p.result?.rainbow === 'SKIP' ? 'SKIP' : (p.predicted?.rainbow || 'SKIP'),
                totalColor: p.predicted?.totalColor ? {
                    status: p.predicted.totalColor.status || 'SKIP',
                    topColors: Array.isArray(p.predicted.totalColor.topColors) ? p.predicted.totalColor.topColors : [],
                    noWinColor: p.predicted.totalColor.noWinColor || null
                } : { status: 'SKIP', topColors: [], noWinColor: null },
                totalColor1: p.predicted?.totalColor1 ? {
                    status: p.predicted.totalColor1.status || 'SKIP',
                    top1: Array.isArray(p.predicted.totalColor1.top1) ? p.predicted.totalColor1.top1 : []
                } : { status: 'SKIP', top1: [] },
                hilo: p.result?.hilo === 'SKIP' ? 'SKIP' : (p.predicted?.hilo || 'SKIP')
            },
            result: {
                balls: Array.isArray(p.result?.balls) ? p.result.balls : [],
                total: p.result && p.result.total !== null && p.result.total !== undefined && Number.isFinite(Number(p.result.total))
                    ? Number(p.result.total) : null,
                range: p.result?.range || null,
                betzero: p.result?.betzero || (p.result ? 'SKIP' : 'PENDING'),
                bet49: p.result?.bet49 || (p.result ? 'SKIP' : 'PENDING'),
                betzeroSingle: betzeroSingle.outcome(betzeroSingle.recordPick(p), p.result),
                rainbow: p.result?.rainbow || (p.result ? 'SKIP' : 'PENDING'),
                totalColor: p.result?.totalColor || (p.result ? 'SKIP' : 'PENDING'),
                totalColor1: p.result?.totalColor1 || (p.result ? 'SKIP' : 'PENDING'),
                hilo: p.result?.hilo || (p.result ? 'SKIP' : 'PENDING')
            }
        }));
        res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store'
        });
        return res.end(JSON.stringify({
            generatedAt: new Date().toISOString(),
            total: records.length,
            limit,
            offset,
            predictions: publicPredictions,
            worstLosingStreaks,
            historyStreakResetAt: historyCutoff ? new Date(historyCutoff.resetAt).toISOString() : null,
            streakDrawCount: statsRecords.length
        }));
    }

    if (parsedUrl.pathname === '/account/analysis' && req.method === 'GET') {
        const session = siteSession(req);
        if (!session) return sendJson(res, 401, { error: 'Sign in to view prediction analysis.' });
        const plan = session.admin ? { tier: session.previewTier || 'elite', games: session.previewGames }
            : publicAccount(session)?.plan;
        if (!['premium', 'elite'].includes(plan?.tier)) {
            return sendJson(res, 403, { error: 'Analysis is included with approved Premium and Elite plans.' });
        }
        const permitted = plan.tier === 'elite' ? [...siteMarkets] : siteMarkets.filter(market => plan.games?.includes(market));
        const requested = parsedUrl.searchParams.get('market');
        // BetZero Single comes with Bet49. It has no analysis of its own, only the practice pick.
        const single = requested === 'betzeroSingle';
        if (requested && !permitted.includes(single ? 'bet49' : requested)) return sendJson(res, 403, { error: 'This market is not included in your plan.' });
        const fresh = publicClock.observedAt && Date.now() - publicClock.observedAt <= POLL_SEC * 3000;
        const seconds = fresh ? Math.max(0, publicClock.timeLeftSeconds - Math.floor((Date.now() - publicClock.observedAt) / 1000)) : null;
        const ready = fresh && seconds > 0 && lastPrediction?.pred
            && String(lastPrediction.drawId) === String(publicClock.drawId);
        const analysis = ready && !single ? (requested ? [requested] : permitted).map(market =>
            analyzeMarket(lastPrediction.pred, market, predictionLog, lastPrediction.drawId)) : [];
        return sendJson(res, 200, { tier: plan.tier, games: permitted, analysis,
            drawId: ready ? String(lastPrediction.drawId) : null,
            secondsRemaining: seconds, generatedAt: new Date().toISOString(),
            // The practice pick from the colour record: shown with this market's plan, used by the live prediction only when the owner chooses Learning (or Highest).
            ...(requested ? { practicePick: colorMemory.practice(requested).next } : {}),
            ...(requested === 'betzero' ? { repeatPick: colorMemory.practice('betzeroRepeat').next } : {}),
            status: ready ? 'LIVE' : 'WAITING' });
    }

    // AI Optimize record: how PLAY and WAIT draws did against luck over the last 30 days.
    if (parsedUrl.pathname === '/public-optimizer' && req.method === 'GET') {
        if (!optimizerBoardCache || Date.now() - optimizerBoardCache.at > 60000) {
            optimizerBoardCache = { at: Date.now(), body: JSON.stringify(predictionOptimizer.scoreboard(predictionLog)) };
        }
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(optimizerBoardCache.body);
    }

    // Our record: how the auto tip (49ja) and the PLAY / WAIT rules (virtual football) did, wins and losses alike.
    if (parsedUrl.pathname === '/public-record' && req.method === 'GET') {
        if (!resultsRecordCache || Date.now() - resultsRecordCache.at > 60000) {
            let football = null;
            try { football = virtualFootball.callRecord(); } catch (error) { console.warn('[record] football:', error.message); }
            const now = Date.now();
            resultsRecordCache = { at: now, body: JSON.stringify({ generatedAt: new Date(now).toISOString(),
                balls49: { week: resultsRecord.tipRecord(predictionLog, now, 7), month: resultsRecord.tipRecord(predictionLog, now, 30) }, football }) };
        }
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(resultsRecordCache.body);
    }

    if (parsedUrl.pathname === '/public-current-prediction' && req.method === 'GET') {
        const live = lastPrediction && lastPrediction.pred;
        if (!live || lastPrediction.drawId === undefined || lastPrediction.drawId === null) {
            res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
            return res.end(JSON.stringify({ error: 'No current prediction is available yet.' }));
        }
        const logged = predictionLog.find(p => String(p.drawId) === String(lastPrediction.drawId));
        const lastUpdated = logged?.timestamp || logged?.drawDate || null;
        const previousRecord = predictionLog.find(p => p
            && String(p.drawId) !== String(lastPrediction.drawId)
            && p.result && typeof p.result === 'object');
        const publicPrediction = {
            drawId: String(lastPrediction.drawId),
            drawDate: logged?.drawDate || null,
            status: 'PENDING',
            predicted: publicLivePicks(live)
        };
        const publicPrevious = previousRecord ? {
            drawId: String(previousRecord.drawId),
            drawDate: previousRecord.drawDate || previousRecord.timestamp || null,
            predicted: {
                betzero: previousRecord.result?.betzero === 'SKIP' ? [] : (Array.isArray(previousRecord.predicted?.betzero) ? previousRecord.predicted.betzero : []),
                bet49: bet49Numbers(previousRecord.predicted?.bet49),
                betzeroSingle: betzeroSingle.recordPick(previousRecord),
                rainbow: previousRecord.result?.rainbow === 'SKIP' ? 'SKIP' : (previousRecord.predicted?.rainbow || 'SKIP'),
                ...(previousRecord.predicted?.rainbowSkip === '49' && { rainbowSkip: '49' }),
                totalColor: previousRecord.predicted?.totalColor ? {
                    status: previousRecord.predicted.totalColor.status || 'SKIP',
                    topColors: Array.isArray(previousRecord.predicted.totalColor.topColors) ? previousRecord.predicted.totalColor.topColors : [],
                    noWinColor: previousRecord.predicted.totalColor.noWinColor || null
                } : { status: 'SKIP', topColors: [], noWinColor: null },
                totalColor1: previousRecord.predicted?.totalColor1 ? {
                    status: previousRecord.predicted.totalColor1.status || 'SKIP',
                    top1: Array.isArray(previousRecord.predicted.totalColor1.top1) ? previousRecord.predicted.totalColor1.top1 : []
                } : { status: 'SKIP', top1: [] },
                hilo: previousRecord.result?.hilo === 'SKIP' ? 'SKIP' : (previousRecord.predicted?.hilo || 'SKIP')
            },
            result: {
                balls: Array.isArray(previousRecord.result.balls) ? previousRecord.result.balls : [],
                total: previousRecord.result.total !== null && previousRecord.result.total !== undefined
                    && Number.isFinite(Number(previousRecord.result.total)) ? Number(previousRecord.result.total) : null,
                range: previousRecord.result.range || null,
                betzero: previousRecord.result.betzero || 'SKIP',
                bet49: previousRecord.result.bet49 || 'SKIP',
                betzeroSingle: betzeroSingle.outcome(betzeroSingle.recordPick(previousRecord), previousRecord.result),
                rainbow: previousRecord.result.rainbow || 'SKIP',
                totalColor: previousRecord.result.totalColor || 'SKIP',
                totalColor1: previousRecord.result.totalColor1 || 'SKIP',
                hilo: previousRecord.result.hilo || 'SKIP'
            }
        } : null;
        const selectedMarket = parsedUrl.searchParams.get('market');
        const allowedMarkets = ['betzero', 'bet49', 'rainbow', 'totalColor', 'totalColor1', 'hilo', 'betzeroSingle'];
        const market = allowedMarkets.includes(selectedMarket) ? selectedMarket : 'betzero';
        const currentSummaryModel = logged ? getRecordSummaryModel(logged)
            : buildPublicSummaryModel(lastPrediction.summaryModel);
        publicPrediction.summaryLabel = getPublicSummaryLabelForMarket(currentSummaryModel, market);
        publicPrediction.optimizer = predictionOptimizer.clean(logged?.optimizer)?.[market] || null;
        const clockFresh = publicClock.observedAt && Date.now() - publicClock.observedAt <= POLL_SEC * 3000;
        const secondsRemaining = clockFresh
            ? Math.max(0, publicClock.timeLeftSeconds - Math.floor((Date.now() - publicClock.observedAt) / 1000))
            : null;
        const predictionMatchesClock = String(lastPrediction.drawId) === String(publicClock.drawId);
        const session = siteSession(req);
        const account = publicAccount(session);
        const activePlan = account?.plan;
        // The owner also sees which rule made this market's pick and which draw of that rule it is.
        if (session?.admin) publicPrediction.rule = currentRule(market, logged, lastPrediction.drawId);
        // Everyone sees a short tag naming the rule behind the pick (adaptive-rules.js TAGS).
        publicPrediction.ruleTag = adaptiveRules.tags(adaptiveRules.cleanRecord(logged?.adaptive)?.rules, worstByRule(lossReview.periods()))[market] || null;
        const planTier = session?.admin ? session.previewTier || 'elite' : activePlan?.tier;
        const planGames = session?.admin ? session.previewGames : activePlan?.games;
        // BetZero Single has its own prediction but shares Bet49 plan access.
        const planMarket = market === 'betzeroSingle' ? 'bet49' : market;
        const fullAccess = (planTier === 'elite' || (planTier === 'premium' && planGames?.includes(planMarket)))
            && (session?.admin || (activePlan?.expiresAt && activePlan.expiresAt > Date.now()));
        const onTrial = !fullAccess && !session?.admin;
        if (!clockFresh || !predictionMatchesClock || (!fullAccess && (secondsRemaining === null || secondsRemaining > 10 || secondsRemaining === 0))) {
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
            return res.end(JSON.stringify({ prediction: null, previous: publicPrevious, lastUpdated, secondsUntilReveal: secondsRemaining === null ? null : Math.max(0, secondsRemaining - 10), ...(onTrial && { trial: trialMarkets.status(account?.email) }), access: { tier: planTier || 'trial', games: planGames || [] } }));
        }
        // Free trial: a pick is used only when the free trial page asks for it (take=1), never by another
        // page checking for updates. Guests must sign in. Plan holders and the owner are not limited.
        const trial = !onTrial ? null : parsedUrl.searchParams.get('take') === '1'
            ? trialMarkets.claim(account?.email, lastPrediction.drawId, market, hasPick(publicPrediction.predicted, market))
            : trialMarkets.status(account?.email);
        if (onTrial && !trial.show) {
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
            return res.end(JSON.stringify({ prediction: null, previous: publicPrevious, lastUpdated, secondsUntilReveal: 0, trial, access: { tier: planTier || 'trial', games: planGames || [] } }));
        }
        const suppliedMarketStats = lastPrediction.marketStats?.[market] || {};
        const calculatedMarketStats = buildPublicMarketStats(logged);
        // The VPS has the authoritative history. Do not replace its statistics
        // with calculations over a partially synchronized website database.
        // After an owner reset, use local reset-aware values until the VPS
        // acknowledges that same tracking period in its next snapshot.
        const useSuppliedStats = SITE_PUBLIC_MODE
            && Number(lastPrediction.marketStatsResetAt) === getMarketStatsResetAt();
        const selectedMarketStats = useSuppliedStats ? suppliedMarketStats : {};
        publicPrediction.strategy = getSelectedStrategy(logged?.adaptiveStrategies || lastPrediction.strategies, market);
        publicPrediction.marketStats = {
            step: selectedMarketStats.step ?? calculatedMarketStats[market].step,
            currentWinStreak: selectedMarketStats.currentWinStreak ?? calculatedMarketStats[market].currentWinStreak,
            maxLosingStreak: selectedMarketStats.maxLosingStreak ?? calculatedMarketStats[market].maxLosingStreak,
            summaryStats: selectedMarketStats.summaryStats ?? calculatedMarketStats[market].summaryStats,
            strategyStats: selectedMarketStats.strategyStats ?? calculatedMarketStats[market].strategyStats
        };
        const selectedPicks = {
            betzero: [], bet49: null, betzeroSingle: 'SKIP', rainbow: 'SKIP',
            totalColor: { status: 'SKIP', topColors: [], noWinColor: null },
            totalColor1: { status: 'SKIP', top1: [] },
            hilo: 'SKIP'
        };
        if (market === 'betzero') selectedPicks.betzero = publicPrediction.predicted.betzero;
        if (market === 'bet49') selectedPicks.bet49 = publicPrediction.predicted.bet49;
        if (market === 'betzeroSingle') selectedPicks.betzeroSingle = publicPrediction.predicted.betzeroSingle;
        if (market === 'rainbow') Object.assign(selectedPicks, { rainbow: publicPrediction.predicted.rainbow }, publicPrediction.predicted.rainbowSkip && { rainbowSkip: publicPrediction.predicted.rainbowSkip });
        if (market === 'totalColor') selectedPicks.totalColor = publicPrediction.predicted.totalColor;
        if (market === 'totalColor1') selectedPicks.totalColor1 = publicPrediction.predicted.totalColor1;
        if (market === 'hilo') selectedPicks.hilo = publicPrediction.predicted.hilo;
        publicPrediction.predicted = selectedPicks;
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify({ prediction: publicPrediction, previous: publicPrevious, lastUpdated, secondsUntilReveal: 0, ...(trial && { trial }), access: { tier: planTier || 'trial', games: planGames || [] } }));
    }

    if (parsedUrl.pathname === '/public-clock' && req.method === 'GET') {
        const clockIsFresh = publicClock.observedAt && Date.now() - publicClock.observedAt <= POLL_SEC * 3000;
        res.writeHead(clockIsFresh ? 200 : 503, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store'
        });
        // ageMs = how old the Bet9ja reading already is. The page subtracts it, so its
        // countdown matches Bet9ja's without depending on the visitor's device clock.
        return res.end(JSON.stringify(clockIsFresh
            ? { ...publicClock, ageMs: Math.max(0, Date.now() - publicClock.observedAt) }
            : { error: 'Live draw clock is not available yet.' }));
    }

    if (parsedUrl.pathname === '/predictions') {
        res.writeHead(404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify({ error: 'Not found' }));
    }

    if (parsedUrl.pathname === '/history') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        const validPreds = predictionLog.filter(p => p.result !== null);
        const periods = [10, 50, 100, 200, 500, 1000];
        let historyStats = {};

        const calcStats = (slice) => {
            let st = { u4: { w:0, l:0, s:0 }, color: { w:0, l:0, s:0 }, totalColor: { w:0, l:0, s:0 }, totalColor1: { w:0, l:0, s:0 }, sum: { w:0, l:0, s:0 } };
            slice.forEach(p => {
                const r = p.result;
                if (r.betzero === 'WIN') st.u4.w++; else if (r.betzero === 'LOSS') st.u4.l++; else st.u4.s++;
                if (r.rainbow === 'WIN') st.color.w++; else if (r.rainbow === 'LOSS') st.color.l++; else st.color.s++;
                if (r.totalColor === 'WIN') st.totalColor.w++; else if (r.totalColor === 'LOSS') st.totalColor.l++; else st.totalColor.s++;
                if (r.totalColor1 === 'WIN') st.totalColor1.w++; else if (r.totalColor1 === 'LOSS') st.totalColor1.l++; else st.totalColor1.s++;
                if (r.hilo === 'WIN') st.sum.w++; else if (r.hilo === 'LOSS') st.sum.l++; else st.sum.s++;
            });
            return st;
        };

        historyStats['ALL'] = calcStats(validPreds);
        periods.forEach(n => {
            historyStats[n] = calcStats(validPreds.slice(0, n));
        });
        return res.end(JSON.stringify(historyStats));
    }

    if (parsedUrl.pathname === '/best-steps') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        let wsData = loadJSON(WIN_STEPS_FILE, { u4: {}, color: {}, sum: {}, totalColor: {} });
        const getBest = (map) => {
            let b = '-', m = 0;
            for (let k in map) { if (map[k] > m) { m = map[k]; b = k; } }
            return { step: b, wins: m };
        };
        return res.end(JSON.stringify({
            u4: getBest(wsData.u4 || {}), color: getBest(wsData.color || {}), sum: getBest(wsData.sum || {}), totalColor: getBest(wsData.totalColor || {})
        }));
    }

    if (parsedUrl.pathname === '/export') {
        const preds = predictionLog;
        if (!preds || preds.length === 0) {
            res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': 'attachment; filename="balls49.csv"' });
            return res.end('No calculations available');
        }
        
        const headers = ['Draw ID', 'Date/Time', 'BetZero', 'Rainbow', 'TC (3W)', 'Hi/Lo', 'BZ Step', 'RB Step', 'TC3 Step', 'HL Step', 'Result Balls', 'Total', 'Range', 'BZ Res', 'RB Res', 'TC3 Res', 'HL Res', 'BZ ML Rec', 'BZ ML %', 'RB ML Rec', 'RB ML %', 'HL ML Rec', 'HL ML %', 'TC ML Rec', 'TC ML %', 'Winning Color', 'Winning Color Step', 'Winning Color Result'].join(',');
        
        const rows = preds.map(p => {
            const tc1Fields = [p.predicted?.totalColor1?.status === 'ACTIVE' ? totalColorName(p.predicted.totalColor1.top1?.[0]) : 'SKIP', p.steps?.totalColor1 || '', p.result ? p.result.totalColor1 || 'SKIP' : 'PENDING'];
            const time = p.timestamp ? new Date(p.timestamp).toLocaleString() : '';
            const tcPredStr = p.predicted?.totalColor?.status === 'ACTIVE' ? getTotalColorTargets(p.predicted.totalColor).map(totalColorName).join(' & ') : 'SKIP';
            
            const bzMlRec = (p.mlScores?.betzero >= 0.50) ? 'ENTER' : 'HOLD';
            const bzMlPct = p.mlScores?.betzero ? `${(p.mlScores.betzero * 100).toFixed(0)}%` : '0%';
            const rbMlRec = (p.predicted?.rainbow && p.predicted.rainbow !== 'SKIP') ? 'ENTER' : 'HOLD';
            const rbMlPct = p.mlScores?.rainbow ? `${(p.mlScores.rainbow * 100).toFixed(0)}%` : '0%';
            const hlMlRec = (p.mlScores?.hilo >= 0.55) ? 'ENTER' : 'HOLD';
            const hlMlPct = p.mlScores?.hilo ? `${(p.mlScores.hilo * 100).toFixed(0)}%` : '0%';
            const tcMlRec = (p.mlScores?.totalColor >= 0.45) ? 'ENTER' : 'HOLD';
            const tcMlPct = p.mlScores?.totalColor ? `${(p.mlScores.totalColor * 100).toFixed(0)}%` : '0%';

            if (!p.result) return [p.drawId, `"${time}"`, `"${(p.predicted?.betzero || []).join(' ')}"`, p.predicted?.rainbow || '', tcPredStr, p.predicted?.hilo || '', p.steps?.betzero || '', p.steps?.rainbow || '', p.steps?.totalColor || '', p.steps?.hilo || '', '', '', '', 'PENDING', 'PENDING', 'PENDING', 'PENDING', bzMlRec, bzMlPct, rbMlRec, rbMlPct, hlMlRec, hlMlPct, tcMlRec, tcMlPct, ...tc1Fields].join(',');
            
            const r = p.result;
            return [p.drawId, `"${time}"`, `"${(p.predicted?.betzero || []).join(' ')}"`, p.predicted?.rainbow || '', tcPredStr, p.predicted?.hilo || '', p.steps?.betzero || '', p.steps?.rainbow || '', p.steps?.totalColor || '', p.steps?.hilo || '', `"${(r.balls || []).join(' ')}"`, r.total || '', r.range || '', r.betzero || '', r.rainbow || '', r.totalColor || '', r.hilo || '', bzMlRec, bzMlPct, rbMlRec, rbMlPct, hlMlRec, hlMlPct, tcMlRec, tcMlPct, ...tc1Fields].join(',');
        });
        res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': `attachment; filename="balls49_ledger_${Date.now()}.csv"` });
        return res.end([headers, ...rows].join('\n'));
    }

    if (!clientId) return res.writeHead(400), res.end(JSON.stringify({ error: 'Missing coordinate' }));

    const session = getSession(clientId);
    if (automationControl.state(session).controller !== "website") syncSessionFromParams(session, parsedUrl.searchParams);
    automationControl.guard(session);
    if (parsedUrl.pathname === "/stats" && parsedUrl.searchParams.get("dashboardProtocol") === "1") automationControl.heartbeat(session, parsedUrl.searchParams.get("executor") || "", parsedUrl.searchParams.get("runtimeStartedAt"));
    tradingRuns.check(session);
    if (parsedUrl.pathname === "/stats" && parsedUrl.searchParams.get("dashboard") === "1") {
        return sendJson(res, 200, { clientId, control: automationControl.view(session) });
    }

    if (parsedUrl.pathname === '/backtest' && req.method === 'GET') {
        const gameKey = parsedUrl.searchParams.get('game') || 'hilo';
        if (gameKey === 'bet49') return sendJson(res, 400, { error: 'Legacy backtesting does not support multi-number Bet49. Use the history preview.' });
        const capital = Math.max(1000, Number(parsedUrl.searchParams.get('capital')) || 100000);
        const basePercent = Math.min(100, Math.max(0.01, Number(parsedUrl.searchParams.get('basePercent')) || 0.5));
        const drawWindow = Math.min(10000, Math.max(1, Number(parsedUrl.searchParams.get('draws')) || 1000));
        const profile = parsedUrl.searchParams.get('profile') || 'conservative';
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(runLiveStyleBacktest(gameKey, capital, basePercent, profile, drawWindow)));
    }

    if (parsedUrl.pathname === '/stream') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (enforceSessionLimits(session)) return res.end(JSON.stringify({ action: 'WAIT' }));
        if (automationControl.state(session).controller === "website" && parsedUrl.searchParams.get("executionToken") !== automationControl.state(session).executorToken) return res.end(JSON.stringify({ action: "WAIT" }));
        const payload = session.pendingBetPayload;
        if (!payload || dailyPendingSettlements.some(record => String(record.drawId) === String(payload.drawId))) return res.end(JSON.stringify({ action: 'WAIT' }));
        if (payload.action !== 'EXECUTE_BET') return res.end(JSON.stringify(payload));
        if (!automationStrategy.checkExposure(session, payload, getBetPayloadExposure(payload))) { persistSessions(); return res.end(JSON.stringify({ action: 'WAIT', reason: session.stats.haltReason })); }
        if (Array.isArray(payload.bet49) && payload.bet49.length && parsedUrl.searchParams.get('bet49Batch') !== '1') {
            return res.end(JSON.stringify({ action: 'WAIT', reason: 'Reload the updated extension for multi-number Bet49.' }));
        }

        const drawId = String(payload.drawId);
        if (String(session.failedBetRecovery?.payload?.drawId || '') === drawId) {
            return res.end(JSON.stringify({ action: 'WAIT' }));
        }
        const executionToken = parsedUrl.searchParams.get('executionToken') || '';
        if (!/^[a-f0-9]{32}$/.test(executionToken)) {
            return res.end(JSON.stringify({ action: 'WAIT' }));
        }

        const claim = session.betExecutionClaim;
        if (claim && claim.drawId === drawId && claim.token !== executionToken) {
            return res.end(JSON.stringify({ action: 'WAIT' }));
        }
        gapEntry.observe(session, predictionLog);
        const gapBlocked = gapEntry.claim(session, payload, claim);
        if (gapBlocked) return res.end(JSON.stringify({ action: 'WAIT', reason: gapBlocked }));
        if (gapEntry.enabled(session)) {
            // Persist trigger consumption before handing execution to the extension.
            try { persistSessions(); } catch {
                session.stats.isHalted = true;
                session.stats.haltReason = 'Gap entry state could not be saved. Automation stopped.';
                return res.end(JSON.stringify({ action: 'WAIT', reason: session.stats.haltReason }));
            }
        }
        if (!claim || claim.drawId !== drawId) {
            session.betExecutionClaim = { drawId, token: executionToken };
        }
        const timeLeftMs = String(publicClock.drawId) === drawId && publicClock.observedAt && Date.now() - publicClock.observedAt <= POLL_SEC * 3000
            ? Math.max(0, publicClock.observedAt + publicClock.timeLeftSeconds * 1000 - Date.now()) : 0;
        return res.end(JSON.stringify({ ...payload, executionToken, timeLeftMs, websiteControl: automationControl.state(session).controller === "website" }));
    }
    
    else if (parsedUrl.pathname === '/risk-profile' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        let s = loadJSON(STREAKS_FILE, {});
        return res.end(JSON.stringify({
            maxHistoricalSteps: {
                u4: s.u4?.worst || 11,
                bet49: getBet49HistoricalLossStreaks().maximum,
                color: s.color?.worst || 9,
                totalColor: s.totalColor?.worst || 6,
                sum: s.sum?.worst || 13
            }
        }));
    }
    
    else if (parsedUrl.pathname === '/stats') {
        if (parsedUrl.searchParams.get('presetHistory') === '1') {
            const limit = Math.min(10000, Math.max(50, Number.parseInt(parsedUrl.searchParams.get('draws'), 10) || 1000));
            return sendJson(res, 200, { ...buildPresetHistory(predictionLog, limit, getMarketStatsResetAt()),
                busy: presetSessionBusy(session), halted: session.stats.isHalted });
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        let wsData = loadJSON(WIN_STEPS_FILE, { u4: {}, color: {}, sum: {}, totalColor: {} });
        const getBest = (map) => {
            let b = '-', m = 0;
            for (let k in map) { if (map[k] > m) { m = map[k]; b = k; } }
            return { step: b, wins: m };
        };

        let currentStreaks = loadJSON(STREAKS_FILE, {});
        let lastPredData = loadJSON(LAST_PRED_FILE, null);
        // With a test on, the status describes what this session bets.
        let livePred = lastPredData ? sessionPred(session, lastPredData.pred, lastPredData.drawId) : null;

        let mlBz = evaluateMLEntryConfidence('u4', session.userTracker.u4.step, livePred, currentStreaks);
        let mlRb = evaluateMLEntryConfidence('color', session.userTracker.color.step, livePred, currentStreaks);
        let mlHl = evaluateMLEntryConfidence('sum', session.userTracker.sum.step, livePred, currentStreaks);
        let mlTc = evaluateMLEntryConfidence('totalColor', session.userTracker.totalColor.step, livePred, currentStreaks);

        let activeCb = null;
        const currentExpectedDraw = lastGlobalDrawId ? Number(lastGlobalDrawId) + 1 : 0;
        
        for (let k of ['u4', 'bet49', 'color', 'sum', 'totalColor', 'totalColor1']) {
            if (session.martingaleState[k].inShadowMode) {
                activeCb = { active: true, game: k, mode: 'SHADOW' };
                break;
            } else if (session.cooldowns[k] >= currentExpectedDraw && currentExpectedDraw > 0) {
                let drawsLeft = session.cooldowns[k] - currentExpectedDraw + 1;
                activeCb = { active: true, game: k, drawsLeft };
                break;
            }
        }

        let statusDisplay = session.stats.isHalted ? session.stats.haltReason 
            : (activeCb ? (activeCb.mode === 'SHADOW' ? '👻 Shadow Mode Active' : `🛡️ CB Pause (${activeCb.drawsLeft} draws)`) : 'Active');
            
        const retryStatus = session.pendingBetPayload && session.pendingBetPayload.action === "EXECUTE_BET" 
            ? { active: true, retries: session.failedBetRecovery?.retries || 0 } : null;

        const decisionLabels = { u4: 'BetZero', bet49: 'Bet49', color: 'Rainbow', sum: 'Hi/Lo', totalColor: 'Total Color 3-Way', totalColor1: 'Winning Color' };
        let decisionReason = 'Waiting for the next draw decision.';
        if (session.stats.isHalted) {
            decisionReason = session.stats.haltReason || 'Automation is halted.';
        } else if (activeCb) {
            const cbLabel = decisionLabels[activeCb.game] || activeCb.game;
            decisionReason = activeCb.mode === 'SHADOW'
                ? `${cbLabel} is paused in Shadow Mode until a virtual recovery win.`
                : `${cbLabel} is in circuit-breaker cooldown for ${activeCb.drawsLeft} draw(s).`;
        } else if (session.balanceVerification.pendingWinSync) {
            decisionReason = 'Waiting for the previous win balance to synchronize.';
        } else if (session.pendingBetPayload) {
            decisionReason = `Bet queued for draw #${session.pendingBetPayload.drawId}.`;
        } else if (livePred) {
            let enabledKeys = ['u4', 'bet49', 'color', 'sum', 'totalColor', 'totalColor1'].filter(key => session.config.enabledGames[key]);
            const predictionByKey = {
                u4: livePred.betzeroStatus === 'ACTIVE' && livePred.unlikely4?.length !== 4 ? 'SKIP' : livePred.betzeroStatus,
                bet49: bet49Numbers(livePred.bet49Pick).length > 0 ? 'ACTIVE' : 'SKIP',
                color: livePred.rainbowStatus,
                sum: livePred.hiloStatus,
                totalColor: livePred.totalColorPred?.status,
                totalColor1: livePred.totalColor1Pred?.status
            };
            const skipReasons = { bet49: livePred.bet49SkipReason, u4: livePred.betzeroStatus === 'ACTIVE' && livePred.unlikely4?.length !== 4 ? 'BetZero automation requires exactly four selected numbers' : livePred.bzSkipReason, color: livePred.rbSkipReason, sum: livePred.hlSkipReason };
            const missingStakeKey = enabledKeys.find(key => !(session.config.initialStakes[key] > 0) && !(session.config.dynamicStakePercent > 0 && session.wallets[key]?.bankroll > 0));
            const blockedKey = enabledKeys.find(key => predictionByKey[key] === 'SKIP');
            const summaryBlockedKey = enabledKeys.find(key => SUMMARY_MODEL_MARKETS.includes(key)
                && getSummaryGateTarget(session.config, key) !== null
                && predictionByKey[key] === 'ACTIVE'
                && !passesSummaryModelGate(session, key, lastPredData));
            const strategyBlockedKey = enabledKeys.find(key => predictionByKey[key] === 'ACTIVE'
                && !passesStrategyFilter(session, key, lastPredData));
            const optimizerBlockedKey = enabledKeys.find(key => predictionByKey[key] === 'ACTIVE'
                && !passesOptimizerGate(session, key, lastPredData));
            const tipBlockedKey = enabledKeys.find(key => predictionByKey[key] === 'ACTIVE'
                && !passesTipGate(session, key, lastPredData));
            const restingKey = enabledKeys.find(key => predictionByKey[key] === 'ACTIVE' && tipRest(session, key, lastPredData));
            const logicBlockedKey = enabledKeys.find(key => predictionByKey[key] === 'ACTIVE'
                && !passesLogicGate(session, key, lastPredData));
            const followWaitKey = enabledKeys.find(key => predictionByKey[key] === 'ACTIVE' && followWait(session, key, lastPredData));
            const readyKey = enabledKeys.find(key => predictionByKey[key] === 'ACTIVE'
                && passesSummaryModelGate(session, key, lastPredData)
                && passesStrategyFilter(session, key, lastPredData)
                && passesOptimizerGate(session, key, lastPredData)
                && passesTipGate(session, key, lastPredData)
                && passesLogicGate(session, key, lastPredData)
                && !followWait(session, key, lastPredData)
                && !warningRest(session, key, lastPredData)
                && !gapEntry.reason(session, key, lastPrediction?.drawId)
                && !automationStrategy.waitReason(session, key));
            const warningKey = enabledKeys.find(key => predictionByKey[key] === 'ACTIVE' && warningRest(session, key, lastPredData));
            const planWaitKey = enabledKeys.find(key => predictionByKey[key] === 'ACTIVE' && automationStrategy.waitReason(session, key));
            const gapBlockedKey = enabledKeys.find(key => gapEntry.reason(session, key, lastPrediction?.drawId));
            if (!enabledKeys.length) {
                decisionReason = 'No prediction market is enabled.';
            } else if (missingStakeKey) {
                decisionReason = `${decisionLabels[missingStakeKey]} has no saved stake. Enter a stake and Save Settings in the extension.`;
            } else if (blockedKey) {
                decisionReason = `${decisionLabels[blockedKey]} is skipped${skipReasons[blockedKey] ? `: ${skipReasons[blockedKey]}` : '.'}`;
            } else if (strategyBlockedKey) {
                decisionReason = `${decisionLabels[strategyBlockedKey]} is waiting for the ${session.config.strategyFilters[strategyBlockedKey]} strategy. Progression is held.${readyKey ? ` ${decisionLabels[readyKey]} meets its prediction gates.` : ''}`;
            } else if (summaryBlockedKey) {
                decisionReason = `${decisionLabels[summaryBlockedKey]} is waiting for Summary ${getSummaryGateTarget(session.config, summaryBlockedKey)} on this draw.`;
            } else if (warningKey && !readyKey) {
                decisionReason = `${decisionLabels[warningKey]} is paused by its losing streak warning (${warningRest(session, warningKey, lastPredData).lost} losses in a row). It carries on after a win. Progression is held.`;
            } else if (logicBlockedKey && !readyKey) {
                decisionReason = `${decisionLabels[logicBlockedKey]} is waiting for a logic you ticked (${logicFilter.describe(session.config.logicFilter, logicBlockedKey, lastPredData?.pred)}). Progression is held.`;
            } else if (optimizerBlockedKey && !readyKey) {
                const waitAfter = Number(session.config.optimizerLossPlay?.[optimizerBlockedKey]) || 0;
                const lost = waitAfter ? predictionOptimizer.lossStreak(predictionLog, predictionOptimizer.GATE_MARKETS[optimizerBlockedKey], lastPredData?.drawId) : 0;
                decisionReason = `${decisionLabels[optimizerBlockedKey]} is waiting for AI Optimize PLAY${waitAfter ? ` or ${waitAfter} prediction losses in a row (${lost} so far)` : ''}. Progression is held.`;

            } else if (restingKey && !readyKey) {
                const rest = tipRest(session, restingKey, lastPredData);
                decisionReason = `${decisionLabels[restingKey]} is waiting for a win: ${rest.lost} ${rest.lost === 1 ? 'loss' : 'losses'} in a row, its usual is ${rest.usual}. Progression is held.`;
            } else if (tipBlockedKey && !readyKey) {
                decisionReason = session.config.tipFollow === 'all'
                    ? 'Follow the auto tip (all games): no enabled game has a PLAY tip this draw. Progression is held.'
                    : session.config.tipFollow === 'wait'
                    ? `${decisionLabels[tipBlockedKey]} bets WAIT draws only and the auto tip says PLAY or has no call. Progression is held.`
                    : session.config.tipFollow === 'both'
                    ? `${decisionLabels[tipBlockedKey]} has no auto tip this draw. Progression is held.`
                    : `${decisionLabels[tipBlockedKey]} is waiting for the auto tip to say PLAY. Progression is held.`;
            } else if (followWaitKey && !readyKey) {
                const wait = followWait(session, followWaitKey, lastPredData);
                decisionReason = wait.stopped ? `${decisionLabels[followWaitKey]} has stopped after its losses. It waits for a win, then for ${wait.losses} new ${wait.losses === 1 ? 'loss' : 'losses in a row'}. Progression is held.` : `${decisionLabels[followWaitKey]} is waiting for ${wait.wins ? `${wait.wins} ${wait.wins === 1 ? 'win' : 'wins in a row'} (${wait.won} so far)` : `${wait.losses} ${wait.losses === 1 ? 'loss' : 'losses in a row'} (${wait.lost} so far)`}. Progression is held.`;
            } else if (planWaitKey && !readyKey) {
                decisionReason = `${decisionLabels[planWaitKey]} ${automationStrategy.waitReason(session, planWaitKey)}`;
            } else if (gapBlockedKey && !readyKey) {
                decisionReason = gapEntry.reason(session, gapBlockedKey, lastPrediction?.drawId);
            } else if (readyKey) {
                decisionReason = `${decisionLabels[readyKey]} is eligible for the next draw.`;
            } else {
                decisionReason = 'No enabled market currently meets its entry conditions.';
            }
        }

        return res.end(JSON.stringify({
            ...session.stats, status: statusDisplay,
            extensionAccess: req.extensionAccess || null,
            automationControl: automationControl.view(session),
            // The short rule tag of each market's current pick, for the overlay.
            ruleTags: {
                ...adaptiveRules.tags(lastPrediction?.pred?.adaptive?.rules, ruleWorst.current()),
                ...logicPlay.tags(session.config, (market, rule) => logicBoard(lastPrediction)?.markets[market].find(l => l.rule === rule)?.longest),
                ...(rolloverLogic(session) ? { betzeroSingle: { ...logicTracker.tagOf(rolloverLogic(session)), short: `Your logic: ${logicTracker.tagOf(rolloverLogic(session)).short}` } } : {})
            },
            // Each enabled game's pick for the draw and whether it is bet, for the overlay.
            livePicks: livePred ? overlayPicks(session, lastPredData.drawId, publicLivePicks(rolloverPred(session, livePred, lastPredData.drawId)), betzeroRollover.enabled(session)) : null,
            cbStatus: activeCb,
            retryStatus,
            currentStep: session.config.unifiedMode 
                ? { 
                    u4: session.martingaleState.u4.isRollover ? 'ROLLOVER' : session.masterState.step, 
                    bet49: session.martingaleState.bet49.localStep,
                    color: session.martingaleState.color.isRollover ? 'ROLLOVER' : session.masterState.step, 
                    sum: session.martingaleState.sum.isRollover ? 'ROLLOVER' : session.masterState.step, 
                    totalColor: session.martingaleState.totalColor.isRollover ? 'ROLLOVER' : session.masterState.step, 
                    totalColor2: session.masterState.step,
                    totalColor1: session.masterState.step 
                  }
                : { 
                    u4: session.martingaleState.u4.isRollover ? 'ROLLOVER' : session.martingaleState.u4.localStep, 
                    bet49: session.martingaleState.bet49.localStep,
                    color: session.martingaleState.color.isRollover ? 'ROLLOVER' : session.martingaleState.color.localStep, 
                    sum: session.martingaleState.sum.isRollover ? 'ROLLOVER' : session.martingaleState.sum.localStep, 
                    totalColor: session.martingaleState.totalColor.isRollover ? 'ROLLOVER' : session.martingaleState.totalColor.localStep, 
                    totalColor2: session.martingaleState.totalColor2.localStep,
                    totalColor1: session.martingaleState.totalColor1.localStep 
                  },
            profit: session.stats.totalReturned, takeProfit: session.config.takeProfit, stopLoss: session.config.stopLoss,
            bestSteps: { u4: getBest(wsData.u4 || {}), color: getBest(wsData.color || {}), sum: getBest(wsData.sum || {}), totalColor: getBest(wsData.totalColor || {}) },
            mlData: { u4: mlBz, color: mlRb, sum: mlHl, totalColor: mlTc },
            decisionReason,
            liveAccountBalance: session.stats.liveAccountBalance || 0,
            virtualBalance: session.stats.virtualBalance || 0
        }));
    }
    else if (parsedUrl.pathname === '/ack' && req.method === 'POST') {
        let body = ''; req.on('data', chunk => body += chunk);
        req.on('end', () => {
            try {
                const data = JSON.parse(body);
                
                if (data && data.action === 'REFRESH_BALANCE') {
                    if (session.pendingBetPayload && session.pendingBetPayload.action === "REFRESH_BALANCE") {
                        session.pendingBetPayload = null;
                    }
                    res.writeHead(200); return res.end(JSON.stringify({ ok: true }));
                }

                if (data && data.drawId) {
                    const drawId = String(data.drawId);
                    if (session.lastBetDrawId === drawId) {
                        res.writeHead(200); return res.end(JSON.stringify({ ok: true, duplicate: true }));
                    }

                    const payload = session.pendingBetPayload;
                    const claim = session.betExecutionClaim;
                    if (!payload || payload.action !== 'EXECUTE_BET' || String(payload.drawId) !== drawId
                        || !claim || claim.drawId !== drawId || claim.token !== String(data.executionToken || '')) {
                        res.writeHead(409); return res.end(JSON.stringify({ error: 'Bet execution claim is missing or no longer valid.' }));
                    }

                    if (data.status === 'CANCELLED') {
                        session.betExecutionClaim = null;
                        res.writeHead(200); return res.end(JSON.stringify({ ok: true }));
                    }

                    if (data.executionReport?.version === 2) {
                        const report = data.executionReport;
                        if (!Array.isArray(report.games) || !Array.isArray(report.bet49Numbers)
                            || new Set(report.bet49Numbers).size !== report.bet49Numbers.length
                            || report.bet49Numbers.some(n => !bet49Numbers(payload.bet49).includes(n))) return sendJson(res, 400, { error: 'Invalid placement receipt.' });
                        for (const [game, field, stakeField] of [['totalColor','totalColor','tcStake'],['totalColor2','totalColor2','tc2Stake']]) {
                            const placed = report.colorSelections?.[game];
                            const expected = payload[field] || [];
                            if (!Array.isArray(placed) || new Set(placed).size !== placed.length || placed.some(c => !expected.includes(c))) return sendJson(res, 400, { error: 'Invalid color placement receipt.' });
                        }
                        const incomplete = report.bet49Numbers.length !== bet49Numbers(payload.bet49).length
                            || report.colorSelections.totalColor.length !== (payload.totalColor || []).length
                            || report.colorSelections.totalColor2.length !== (payload.totalColor2 || []).length
                            || Object.entries({ u4:'stake', color:'colorStake', sum:'sumStake', totalColor1:'tc1Stake', rollover:'rolloverStake' }).some(([game, field]) => payload[field] > 0 && !report.games.includes(game));
                        // The betting window closed before every selection could be placed. Nothing
                        // is uncertain, so only the placed selections are counted and the run goes on.
                        const cutShort = report.windowClosed === true && !report.unconfirmedBet49?.length;
                        if (!cutShort && (data.status !== 'SUCCESS' || incomplete || report.unconfirmedBet49?.length)) automationControl.stop(session, 'Execution interrupted. Check the bet slip before starting again.');
                        payload.bet49 = report.bet49Numbers;
                        payload.unconfirmedBet49 = bet49Numbers(report.unconfirmedBet49).filter(n => payload.bet49.includes(n));
                        for (const [game, field] of Object.entries({ u4:'stake', color:'colorStake', sum:'sumStake', totalColor1:'tc1Stake', rollover:'rolloverStake' })) if (!report.games.includes(game)) payload[field] = 0;
                        payload.totalColor = report.colorSelections.totalColor;
                        payload.totalColor2 = report.colorSelections.totalColor2;
                        if (!payload.totalColor.length) payload.tcStake = 0;
                        if (!payload.totalColor2.length) payload.tc2Stake = 0;
                        data.status = 'SUCCESS'; // Account for submitted selections; do not retry a partial batch.
                    } else
                    if (Array.isArray(payload.bet49) && payload.bet49.length) {
                        const report = data.executionReport;
                        if (!report || !Array.isArray(report.bet49Numbers) || !Array.isArray(report.games)
                            || report.bet49Numbers.length !== bet49Numbers(report.bet49Numbers).length
                            || report.bet49Numbers.some(n => !payload.bet49.includes(n))) {
                            return sendJson(res, 400, { error: 'A per-number Bet49 receipt is required.' });
                        }
                        if (data.status !== 'SUCCESS' || report.bet49Numbers.length !== payload.bet49.length || report.unconfirmedBet49?.length) {
                            session.stats.isHalted = true;
                            session.stats.haltReason = 'Partial execution: check the bet slip before resuming.';
                        }
                        // Receipt describes confirmed placements; never re-submit the batch.
                        payload.bet49 = report.bet49Numbers;
                        payload.unconfirmedBet49 = bet49Numbers(report.unconfirmedBet49).filter(n => payload.bet49.includes(n));
                        for (const [game, field] of Object.entries({ u4: 'stake', color: 'colorStake', sum: 'sumStake', totalColor: 'tcStake', totalColor2: 'tc2Stake', totalColor1: 'tc1Stake', rollover: 'rolloverStake' })) {
                            if (!report.games.includes(game)) payload[field] = 0;
                        }
                        data.status = 'SUCCESS';
                    }
                    if (data.status === 'FAILED') {
                        if (!session.failedBetRecovery) session.failedBetRecovery = { retries: 0 };
                        session.failedBetRecovery.retries += 1;
                        session.failedBetRecovery.payload = { drawId };
                        session.pendingBetPayload = null;
                    } else {
                        let totalStake = 0;
                        const details = { drawId, stakes: {}, odds: {}, games: [], colorSelections: data.executionReport?.version === 2 ? data.executionReport.colorSelections : null };

                        if (payload && payload.action === 'EXECUTE_BET') {
                            if (payload.numbers && payload.stake > 0) {
                                details.stakes.u4 = payload.stake;
                                details.odds.u4 = session.wallets.u4.odds;
                                details.games.push('u4');
                                totalStake += payload.stake;
                            }
                            if (bet49Numbers(payload.bet49).length > 0 && payload.bet49Stake > 0) {
                                details.bet49Numbers = bet49Numbers(payload.bet49);
                                details.unconfirmedBet49 = payload.unconfirmedBet49 || [];
                                details.stakes.bet49 = payload.bet49Stake;
                                session.martingaleState.bet49.cycleBase ||= payload.bet49CycleBase || session.config.initialStakes.bet49 || payload.bet49Stake;
                                session.martingaleState.bet49.cycleMode ||= Bet49Staking.mode(payload.bet49CycleMode);
                                details.odds.bet49 = session.wallets.bet49.odds;
                                details.games.push('bet49');
                                totalStake += payload.bet49Stake * details.bet49Numbers.length;
                            }
                            if (payload.color && payload.colorStake > 0) {
                                details.stakes.color = payload.colorStake;
                                details.odds.color = session.wallets.color.odds;
                                details.games.push('color');
                                totalStake += payload.colorStake;
                            }
                            if (payload.sumRange && payload.sumStake > 0) {
                                details.stakes.sum = payload.sumStake;
                                details.odds.sum = session.wallets.sum.odds;
                                details.games.push('sum');
                                totalStake += payload.sumStake;
                            }
                            if (payload.totalColor && payload.tcStake > 0) {
                                details.stakes.totalColor = payload.tcStake;
                                details.odds.totalColor = session.wallets.totalColor.odds;
                                details.games.push('totalColor');
                                totalStake += (payload.tcStake * (details.colorSelections?.totalColor.length ?? 3));
                            }
                            if (payload.totalColor1 && payload.tc1Stake > 0) {
                                details.stakes.totalColor1 = payload.tc1Stake;
                                details.odds.totalColor1 = 3.8;
                                details.games.push('totalColor1');
                                totalStake += payload.tc1Stake;
                                const state = session.martingaleState.totalColor1;
                                state.cycleBase ||= payload.tc1CycleBase;
                                state.cycleMode ||= payload.tc1CycleMode;
                            }
                            if (payload.totalColor2 && payload.tc2Stake > 0) {
                                details.stakes.totalColor2 = payload.tc2Stake;
                                details.odds.totalColor2 = session.wallets.totalColor2.odds;
                                details.games.push('totalColor2');
                                totalStake += (payload.tc2Stake * (details.colorSelections?.totalColor2.length ?? 2));
                            }
                        }

                        // A chosen logic's picks differ from the shared prediction: keep them to settle the bet.
                        const placed = { u4: payload?.numbers, color: payload?.color, sum: payload?.sumRange, totalColor: payload?.totalColor, totalColor1: payload?.totalColor1 };
                        for (const key of details.games) if (placed[key] && payload.logicPlay?.[logicFilter.KEY_MARKET[key]]) (details.ownPicks ||= {})[key] = placed[key];

                        if (payload && payload.action === 'EXECUTE_BET' && payload.rollover && payload.rolloverStake > 0) {
                            details.rollover = { number: Number(payload.rollover), stake: payload.rolloverStake };
                            totalStake += payload.rolloverStake;
                            betzeroRollover.placed(session, drawId, details.rollover.number, details.rollover.stake);
                        }

                        if (totalStake > 0) {
                            if (session.stats.initialVirtualBalance == null) {
                                session.stats.initialVirtualBalance = session.stats.liveAccountBalance || 0;
                                session.stats.virtualBalance = session.stats.initialVirtualBalance;
                            }
                            session.stats.virtualBalance = Math.round(session.stats.virtualBalance - totalStake);
                            session.stats.totalReturned = Math.round(session.stats.virtualBalance - session.stats.initialVirtualBalance);
                        }

                        if (details.games.length || details.rollover) automationControl.record(session, data.drawId, details, {
                            betzero: payload.numbers, rainbow: payload.color, hilo: payload.sumRange,
                            totalColor: payload.totalColor, totalColor2: payload.totalColor2, totalColor1: payload.totalColor1
                        });
                        session.lastBetDetails = details.games.length || details.rollover ? details : null;
                        session.lastBetDrawId = String(data.drawId);
                        session.pendingBetPayload = null;
                        session.failedBetRecovery = null;
                    }
                    session.betExecutionClaim = null;
                    persistSessions();
                }
                res.writeHead(200); return res.end(JSON.stringify({ ok: true }));
            } catch (e) { res.writeHead(400); return res.end(); }
        });
    }
    else if (parsedUrl.pathname === '/reset' && req.method === 'POST') {
        if (parsedUrl.searchParams.get('dashboardReset') === '1') {
            const control = automationControl.state(session);
            if (Number(parsedUrl.searchParams.get('revision')) !== control.revision) return sendJson(res, 409, { error: 'Session changed. Refresh the dashboard before resetting.' });
            if (!session.stats.isHalted) return sendJson(res, 409, { error: 'Stop automation before resetting the execution session.' });
            if (session.betExecutionClaim || session.lastBetDetails) return sendJson(res, 409, { error: 'Wait for the current placement and result to finish before resetting.' });
        }
        if (session.config.suggestionStrategy) session.config.suggestionStrategy.needsReview = true;
        automationControl.state(session).resetAt = Date.now();
        tradingRuns.close(session, 'Session wiped');
        memberMoney.wiped(session);
        ownerHold.startSession(session, 'wipe');
        betzeroRollover.reset(session);
        session.martingaleState.u4 = { active: false, localStep: 1, isRollover: false, rolloverStake: 0, inShadowMode: false };
        session.martingaleState.bet49 = { active: false, localStep: 1, isRollover: false, rolloverStake: 0, inShadowMode: false };
        session.martingaleState.color = { active: false, localStep: 1, isRollover: false, rolloverStake: 0, inShadowMode: false };
        session.martingaleState.sum = { active: false, localStep: 1, isRollover: false, rolloverStake: 0, lastStandardStake: 0, inShadowMode: false };
        session.martingaleState.totalColor = { active: false, localStep: 1, isRollover: false, rolloverStake: 0, rolloverStage: 0, inShadowMode: false };
        session.martingaleState.totalColor2 = { active: false, localStep: 1, inShadowMode: false };
        session.martingaleState.totalColor1 = { active: false, localStep: 1, inShadowMode: false };
        session.masterState = { active: false, step: 1, deficit: 0, lastGamePlayed: null, lastStake: 0, inShadowMode: false };
        session.cooldowns = { u4: 0, bet49: 0, color: 0, sum: 0, totalColor: 0, totalColor2: 0, totalColor1: 0, unified: 0 };
        
        session.stats.isHalted = true; 
        session.stats.haltReason = "🛑 Wiped & Stopped by User";
        
        session.sniperState = makeDefaultSniperState();
        session.gapEntryState = {};
        gapEntry.configure(session, gapEntry.normalize(session.config.gapEntry), predictionLog);
        session.pendingBetPayload = null;
        session.betExecutionClaim = null;
        session.failedBetRecovery = null;

        session.userTracker = {
            u4: { step: 1 }, bet49: { step: 1 }, color: { step: 1 }, sum: { step: 1 },
            totalColor: { step: 1 }, totalColor2: { step: 1 }, totalColor1: { step: 1 }, unified: { step: 1 },
            lastPredDrawId: null
        };

        
        session.balanceVerification = { pendingWinSync: false, balanceBeforeWin: 0, skippedDraw: null, refreshClicked: false };
        session.lastBetDrawId = null;
        session.lastBetDetails = null;
        
        session.stats.initialBalance = session.stats.liveAccountBalance > 0 ? session.stats.liveAccountBalance : null;
        session.stats.initialVirtualBalance = session.stats.liveAccountBalance > 0 ? session.stats.liveAccountBalance : null;
        session.stats.virtualBalance = session.stats.initialVirtualBalance || 0;
        session.stats.totalReturned = 0; 
        session.stats.settledDraws = 0;
        session.stats.wins = 0; session.stats.losses = 0; session.stats.betsPlaced = 0;
        session.automationHistory = [];
        automationControl.state(session).revision++;
        
        session.stats.currentWinStreak = 0; session.stats.maxWinStreak = 0;
        session.stats.currentLossStreak = 0; session.stats.maxLossStreak = 0;

        persistSessions();
        res.writeHead(200); return res.end(JSON.stringify({ ok: true }));
    }
    else if (parsedUrl.pathname === '/config' && req.method === 'POST') {
        let body = ''; req.on('data', chunk => body += chunk);
        req.on('end', async () => {
            try {
                let cfg = JSON.parse(body);
                // A plan is tested on a week of older draws, which the website keeps.
                // The list of plans, safest first. It changes nothing, so it works whoever is in control.
                if (cfg.dashboardAction === 'strategy-rank') return sendJson(res, 200, { ok: true, ranking: await automationStrategy.rank(cfg.settings || {}, predictionLog, await olderDraws.read()) });
                const older = cfg.settings?.tested === true && ['strategy-preview', 'strategy-apply'].includes(cfg.dashboardAction) ? await olderDraws.read() : null;
                // The owner paused this member: no start from the extension or the website until resumed.
                if ((cfg.running === true || cfg.dashboardAction === 'start') && ownerHold.isPaused(session)) {
                    return sendJson(res, 423, { error: ownerHold.PAUSED_MESSAGE });
                }
                const controlResult = automationControl.command(session, cfg, presetSessionBusy(session), predictionLog, older);
                if (controlResult?.done) { enforceSessionLimits(session); persistSessions(); return sendJson(res, 200, { ok: true, ...controlResult.result }); }
                if (controlResult?.config) cfg = controlResult.config;
                // Opening the betting page sends the extension's stored settings. They must not change a plan in use.
                else if (cfg.manualSave !== true && !cfg.historyPreset && automationStrategy.enabled(session)) {
                    cfg = Object.fromEntries(['running', 'telegramChatId'].filter(key => cfg[key] !== undefined).map(key => [key, cfg[key]]));
                }
                const validateNumber = (val, min = 0, max = null, defaultVal = 0) => {
                    const num = parseInt(val, 10);
                    if (!Number.isSafeInteger(num)) return defaultVal;
                    if (num < min) return min;
                    if (max !== null && num > max) return max;
                    return num;
                };

                if (cfg.unifiedMode === true || cfg.enabledGames?.totalColor2 === true) {
                    return sendJson(res, 400, { error: 'Total Color 2-way and Unified have been removed. Reload the updated extension and choose a supported game.' });
                }
                if ((cfg.unifiedMode ?? session.config.unifiedMode)
                    && (cfg.enabledGames?.totalColor1 ?? session.config.enabledGames.totalColor1)) {
                    return sendJson(res, 400, { error: 'Use individual mode for Winning Color.' });
                }

                if (cfg.historyPreset) {
                    const age = Date.now() - Number(cfg.historyPreset.generatedAt);
                    if (Number(cfg.historyPreset.resetAt) !== getMarketStatsResetAt() || !Number.isFinite(age) || age < 0 || age > 600000) {
                        return sendJson(res, 409, { error: 'Preset preview expired or history reset. Preview again.' });
                    }
                    if (presetSessionBusy(session)) return sendJson(res, 409, { error: 'An execution or recovery sequence is active. Finish it before applying a preset; progression has not been changed.' });
                    cfg.running = false;
                    cfg.hiloRollover = false;
                    cfg.cbCooldown = 0;
                    session.config.dynamicStakePercent = 0;
                }
                if (req.extensionAccess?.role === 'member') {
                    delete cfg.telegramChatId;
                    session.config.telegramChatId = null;
                }
                // Validate before changing anything, so a rejected request leaves the session as it was.
                const requestedChatId = cfg.telegramChatId === undefined ? undefined : String(cfg.telegramChatId).trim();
                if (requestedChatId !== undefined && !/^-?\d+$/.test(requestedChatId) && requestedChatId !== '' && requestedChatId !== 'null') {
                    return sendJson(res, 400, { error: 'Invalid Telegram Chat ID format' });
                }
                // BZ Single Rollover from the extension popup (the dashboard applies it in its own save).
                // Gap playing windows from the extension popup (the website applies them in its own save).
                if (!controlResult && cfg.gapEntry !== undefined) {
                    let nextGap;
                    try { nextGap = gapEntry.normalize(cfg.gapEntry); }
                    catch (error) { return sendJson(res, 400, { error: error.message }); }
                    if (Object.values(nextGap).some(v => v.enabled && v.policy !== 'CONTINUOUS_GAP_WINDOWS_V2')) {
                        return sendJson(res, 400, { error: 'Update the extension to use gap playing windows.' });
                    }
                    if (JSON.stringify(nextGap) !== JSON.stringify(gapEntry.normalize(session.config.gapEntry || {}))) {
                        if (!session.stats.isHalted || session.pendingBetPayload || session.betExecutionClaim || session.lastBetDetails) {
                            return sendJson(res, 409, { error: 'Stop automation and let the last placed bet settle before changing gap windows.' });
                        }
                        gapEntry.configure(session, nextGap, predictionLog);
                    }
                }
                if (cfg.rollover !== undefined) {
                    let rolloverSettings;
                    try { rolloverSettings = betzeroRollover.normalize(cfg.rollover); }
                    catch (error) { return sendJson(res, 400, { error: error.message }); }
                    const current = betzeroRollover.config(session);
                    const changed = Object.keys(rolloverSettings).some(key => current[key] !== rolloverSettings[key]);
                    // A change restarts the rollover, so not mid-run while it is playing or a bet is unsettled.
                    const midRun = betzeroRollover.state(session).phase === 'PLAYING' && !session.stats.isHalted && cfg.running !== false;
                    if (changed && (midRun || session.betExecutionClaim || session.lastBetDetails)) {
                        return sendJson(res, 409, { error: 'BetZero Single is playing. Stop automation and let the last bet settle before changing its settings.' });
                    }
                    betzeroRollover.configure(session, rolloverSettings);
                }
                // Only an explicit start or stop changes the running state. Saving settings from the
                // popup and the settings sync on every Bet9ja page load send no "running" field;
                // treating that as "run" restarted a stopped session and cleared a limit stop.
                if (cfg.running === true && !ownerHold.isPaused(session)) {
                    if (session.stats.isHalted) { ownerHold.startSession(session, 'start'); tradingRuns.open(session); }   // owner monitor and journal: a new session
                    session.stats.isHalted = false;
                    session.stats.haltReason = "";
                } else if (cfg.running === false) {
                    session.stats.isHalted = true;
                    session.stats.haltReason = "🛑 Stopped by User";
                }

                if (cfg.accumulatingProfit !== undefined) session.config.accumulatingProfit = accumulatingProfit.normalize(cfg.accumulatingProfit);
                if (cfg.tc1ProfitMode !== undefined) session.config.tc1ProfitMode = TC1Staking.mode(cfg.tc1ProfitMode);
                if (cfg.bet49ProfitMode !== undefined) session.config.bet49ProfitMode = Bet49Staking.mode(cfg.bet49ProfitMode);
                if (cfg.stakes) {
                    if (cfg.stakes.betzero !== undefined) session.config.initialStakes.u4 = validateNumber(cfg.stakes.betzero, 0, 50000, 0);
                    if (cfg.stakes.bet49 !== undefined) session.config.initialStakes.bet49 = validateNumber(cfg.stakes.bet49, 0, 50000, 0);
                    if (cfg.stakes.rainbow !== undefined) session.config.initialStakes.color = validateNumber(cfg.stakes.rainbow, 0, 50000, 0);
                    if (cfg.stakes.hilo !== undefined) session.config.initialStakes.sum = validateNumber(cfg.stakes.hilo, 0, 50000, 0);
                    if (cfg.stakes.totalColor !== undefined) session.config.initialStakes.totalColor = validateNumber(cfg.stakes.totalColor, 0, 50000, 0);
                    if (cfg.stakes.totalColor2 !== undefined) session.config.initialStakes.totalColor2 = validateNumber(cfg.stakes.totalColor2, 0, 50000, 0);
                    if (cfg.stakes.totalColor1 !== undefined) session.config.initialStakes.totalColor1 = validateNumber(cfg.stakes.totalColor1, 0, 50000, 0);
                }
                
                if (cfg.gameSteps) {
                    if (cfg.gameSteps.betzero !== undefined) session.config.maxSteps.u4 = validateNumber(cfg.gameSteps.betzero);
                    if (cfg.gameSteps.bet49 !== undefined) session.config.maxSteps.bet49 = validateNumber(cfg.gameSteps.bet49);
                    if (cfg.gameSteps.rainbow !== undefined) session.config.maxSteps.color = validateNumber(cfg.gameSteps.rainbow);
                    if (cfg.gameSteps.hilo !== undefined) session.config.maxSteps.sum = validateNumber(cfg.gameSteps.hilo);
                    if (cfg.gameSteps.totalColor !== undefined) session.config.maxSteps.totalColor = validateNumber(cfg.gameSteps.totalColor);
                    if (cfg.gameSteps.totalColor2 !== undefined) session.config.maxSteps.totalColor2 = validateNumber(cfg.gameSteps.totalColor2);
                    if (cfg.gameSteps.totalColor1 !== undefined) session.config.maxSteps.totalColor1 = validateNumber(cfg.gameSteps.totalColor1);
                }

                if (cfg.enabledGames) {
                    if (cfg.enabledGames.betzero !== undefined || cfg.enabledGames.u4 !== undefined) {
                        session.config.enabledGames.u4 = Boolean(cfg.enabledGames.betzero || cfg.enabledGames.u4);
                    }
                    if (cfg.enabledGames.bet49 !== undefined) {
                        session.config.enabledGames.bet49 = Boolean(cfg.enabledGames.bet49);
                    }
                    if (cfg.enabledGames.rainbow !== undefined || cfg.enabledGames.color !== undefined) {
                        session.config.enabledGames.color = Boolean(cfg.enabledGames.rainbow || cfg.enabledGames.color);
                    }
                    if (cfg.enabledGames.hilo !== undefined || cfg.enabledGames.sum !== undefined) {
                        session.config.enabledGames.sum = Boolean(cfg.enabledGames.hilo || cfg.enabledGames.sum);
                    }
                    if (cfg.enabledGames.totalColor !== undefined) {
                        session.config.enabledGames.totalColor = Boolean(cfg.enabledGames.totalColor);
                    }
                    if (cfg.enabledGames.totalColor1 !== undefined) session.config.enabledGames.totalColor1 = Boolean(cfg.enabledGames.totalColor1);
                    // Retired market: any saved game list switches it off (newer builds never send it).
                    session.config.enabledGames.totalColor2 = false;
                }
                if (cfg.takeProfit !== undefined) {
                    const tp = parseInt(cfg.takeProfit, 10);
                    session.config.takeProfit = (isNaN(tp) || tp < 0) ? 0 : Math.min(tp, 10000000); 
                }
                if (cfg.stopLoss !== undefined) {
                    const sl = parseInt(cfg.stopLoss, 10);
                    session.config.stopLoss = (isNaN(sl) || sl > 0) ? 0 : Math.max(sl, -10000000); 
                }
                if (cfg.hiloMultiplier !== undefined) {
                    // The website and popup offer 1.4x and 2x only; anything else falls back to 2x.
                    const hm = parseFloat(cfg.hiloMultiplier);
                    session.config.hiloMultiplier = [1.4, 2].includes(hm) ? hm : 2.0;
                }
                if (requestedChatId !== undefined) {
                    session.config.telegramChatId = /^-?\d+$/.test(requestedChatId) ? requestedChatId : null;
                }
                if (cfg.flatBetting !== undefined) session.config.flatBetting = Boolean(cfg.flatBetting);
                if (cfg.sniperSettings && typeof cfg.sniperSettings === 'object') {
                    for (const market of SNIPER_SETTING_MARKETS) {
                        const incoming = cfg.sniperSettings[market] || {};
                        const current = session.config.sniperSettings[market] || { enabled: false, step: 0, resetLosses: 0 };
                        session.config.sniperSettings[market] = {
                            enabled: incoming.enabled === undefined ? current.enabled : Boolean(incoming.enabled),
                            step: incoming.step === undefined ? current.step : validateNumber(incoming.step, 0, 10, 0),
                            resetLosses: incoming.resetLosses === undefined ? current.resetLosses : validateNumber(incoming.resetLosses, 0, 50, 0)
                        };
                    }
                } else if (cfg.sniperMode !== undefined || cfg.sniperStep !== undefined || cfg.sniperResetLosses !== undefined) {
                    // Older extension builds expose one shared sniper profile; apply it to every market.
                    if (cfg.sniperMode !== undefined) session.config.sniperMode = Boolean(cfg.sniperMode);
                    if (cfg.sniperStep !== undefined) session.config.sniperStep = validateNumber(cfg.sniperStep, 0, 10, 0);
                    if (cfg.sniperResetLosses !== undefined) session.config.sniperResetLosses = validateNumber(cfg.sniperResetLosses, 0, 50, 0);
                    const legacy = {
                        enabled: session.config.sniperMode,
                        step: session.config.sniperStep,
                        resetLosses: session.config.sniperResetLosses
                    };
                    session.config.sniperSettings = Object.fromEntries(SNIPER_SETTING_MARKETS.map(market => [market, market === 'bet49' ? { enabled: false, step: 0, resetLosses: 0 } : { ...legacy }]));
                }
                if (cfg.dailyLossLimit !== undefined) session.config.dailyLossLimit = cfg.dailyLossLimit === true;
                if (cfg.optimizerGate && typeof cfg.optimizerGate === 'object' && !Array.isArray(cfg.optimizerGate)) {
                    session.config.optimizerGate = predictionOptimizer.normalizeGate({ ...session.config.optimizerGate, ...cfg.optimizerGate });
                }
                if (cfg.tipFollow !== undefined) session.config.tipFollow = tipFollow.normalizeMode(cfg.tipFollow);
                if (cfg.tipPause !== undefined) session.config.tipPause = cfg.tipPause === true;
                if (cfg.winFollow && typeof cfg.winFollow === 'object' && !Array.isArray(cfg.winFollow)) {
                    session.config.winFollow = winFollow.normalize({ ...session.config.winFollow, ...cfg.winFollow });
                }
                if (cfg.lossFollow && typeof cfg.lossFollow === 'object' && !Array.isArray(cfg.lossFollow)) {
                    session.config.lossFollow = winFollow.normalizeLosses({ ...session.config.lossFollow, ...cfg.lossFollow });
                }
                if (cfg.logicFilter !== undefined) session.config.logicFilter = controlResult ? logicFilter.normalize(cfg.logicFilter) : logicFilter.fromExtension(cfg.logicFilter, cfg.logicFilterV);
                if (cfg.logicPlay !== undefined || cfg.logicTest !== undefined || cfg.bet49Test !== undefined) {
                    session.config.logicPlay = logicPlay.saved(session.config, cfg);
                    delete session.config.logicTest; delete session.config.bet49Test;
                }
                if (cfg.optimizerLossPlay && typeof cfg.optimizerLossPlay === 'object' && !Array.isArray(cfg.optimizerLossPlay)) {
                    session.config.optimizerLossPlay = predictionOptimizer.normalizeLossPlay({ ...session.config.optimizerLossPlay, ...cfg.optimizerLossPlay });
                }
                if (cfg.cbMaxLosses !== undefined) session.config.cbMaxLosses = validateNumber(cfg.cbMaxLosses, 0, 50, 0);
                if (cfg.cbCooldown !== undefined) session.config.cbCooldown = validateNumber(cfg.cbCooldown, 0, 300, 0); 
                applySummaryGateConfig(session.config, cfg);
                if (cfg.strategyFilters && typeof cfg.strategyFilters === 'object' && !Array.isArray(cfg.strategyFilters)) {
                    session.config.strategyFilters ||= { u4: 'follow', color: 'follow' };
                    for (const key of ['u4', 'color']) {
                        if (['follow', 'current', 'alternative'].includes(cfg.strategyFilters[key])) {
                            session.config.strategyFilters[key] = cfg.strategyFilters[key];
                        }
                    }
                }
                if (cfg.unifiedMode !== undefined) session.config.unifiedMode = false; // retired; true is rejected above
                if (cfg.bzRbRollover !== undefined) session.config.bzRbRollover = Boolean(cfg.bzRbRollover);
                if (cfg.hiloRollover !== undefined) session.config.hiloRollover = Boolean(cfg.hiloRollover);
                if (cfg.tc3Rollover !== undefined) session.config.tc3Rollover = Boolean(cfg.tc3Rollover);
                if (cfg.tc3RolloverTarget !== undefined) session.config.tc3RolloverTarget = validateNumber(cfg.tc3RolloverTarget, 2, 10, 3);
                if (cfg.shadowMode !== undefined) session.config.shadowMode = Boolean(cfg.shadowMode);
                if (cfg.weightedStaking !== undefined) session.config.weightedStaking = Boolean(cfg.weightedStaking);
                // Turning Follow best against luck on or off starts its shared shortfall afresh.
                if (cfg.followBestLuck !== undefined && Boolean(cfg.followBestLuck) !== (session.config.followBestLuck === true)) {
                    session.config.followBestLuck = Boolean(cfg.followBestLuck);
                    session.bestLuck = bestAgainstLuck.fresh();
                }
                // A rollover switched off while one is waiting: bank that win and go back to step 1,
                // so the next bet is not the rolled-over stake of a setting that is now off.
                const rolloverOn = { u4: session.config.bzRbRollover, color: session.config.bzRbRollover, sum: session.config.hiloRollover, totalColor: session.config.tc3Rollover };
                for (const [key, on] of Object.entries(rolloverOn)) {
                    const st = session.martingaleState[key];
                    if (!on && st?.isRollover) { st.isRollover = false; st.active = false; st.localStep = 1; st.rolloverStage = 0; if (session.userTracker[key]) session.userTracker[key].step = 1; }
                }
                // A manual save from the extension replaces a suggested plan, as a website save does;
                // otherwise the plan kept overriding the stakes just saved.
                if (!controlResult && cfg.manualSave === true && session.config.suggestionStrategy) delete session.config.suggestionStrategy;
                automationControl.state(session).revision++;
                enforceSessionLimits(session);
                persistSessions();

                // Sent back so the extension can tell they were really applied (logicTest and bet49Test: before 3.2).
                const playing = logicPlay.of(session.config);
                res.writeHead(200); return res.end(JSON.stringify({ ok: true, logicFilter: logicFilter.normalize(session.config.logicFilter), logicPlay: playing, rolloverLogic: rolloverLogic(session), tipFollow: tipFollow.normalizeMode(session.config.tipFollow), tipPause: session.config.tipPause === true, winFollow: winFollow.normalize(session.config.winFollow), lossFollow: winFollow.normalizeLosses(session.config.lossFollow),
                    logicTest: ['FAST_STAY', 'SLOW_STAY'].includes(playing.betzero) ? playing.betzero : null, bet49Test: playing.bet49 === logicPlay.FOUR }));
            } catch (e) { 
                return sendJson(res, e.status || 400, { error: e.status ? e.message : 'Invalid config format' });
            }
        });
    } else { res.writeHead(404); res.end(); }
}

http.createServer((req, res) => {
    const end = res.end.bind(res);
    res.end = (chunk, ...args) => {
        if (typeof chunk === 'string' && /^[\s]*[\[{]/.test(chunk)) {
            try { chunk = JSON.stringify(retiredMarkets.clean(JSON.parse(chunk))); } catch {}
        }
        return end(chunk,...args);
    };
    handleHttpRequest(req, res).catch(error => {
        console.error(`[HTTP] Request failed: ${error.message || error}`);
        if (!res.headersSent) sendJson(res, 500, { error: 'Internal server error.' });
        else res.destroy();
    });
}).listen(PORT, process.env.HOST || (SITE_PUBLIC_MODE ? '0.0.0.0' : '127.0.0.1'), () => {
    const host = process.env.HOST || (SITE_PUBLIC_MODE ? '0.0.0.0' : '127.0.0.1');
    console.log(`[Server] Core active on ${host}:${PORT}${SITE_PUBLIC_MODE ? ' (public website routes only)' : ' (local mode)'}`);
});

let lastTelegramUpdateId = 0;
const telegramPlanStates = new Map();

function calculatePlanHighLowSteps(initialStake, maxSteps, multiplier) {
    let totalLost = 0;
    let currentBet = initialStake;
    const bets = [];
    const profits = [];

    for (let step = 1; step <= maxSteps; step++) {
        const bet = roundPlanValue(currentBet);
        bets.push(bet);
        profits.push(roundPlanValue((bet * 2) - (totalLost + bet)));
        totalLost += bet;
        currentBet = bet * multiplier;
    }
    return { bets, profits, total: roundPlanValue(totalLost) };
}

function calculatePlanOddsSteps(initialStake, odds, maxSteps) {
    const targetProfit = initialStake * (odds - 1);
    let totalLost = 0;
    const bets = [];
    const profits = [];

    for (let step = 1; step <= maxSteps; step++) {
        const bet = step === 1 ? initialStake : (totalLost + targetProfit) / (odds - 1);
        bets.push(roundPlanValue(bet));
        totalLost += bet;
        profits.push(roundPlanValue(targetProfit));
    }
    return { bets, profits, total: roundPlanValue(totalLost) };
}

function calculatePlanTotalColor(initialStake, maxSteps, twoWay) {
    let totalLost = 0;
    const bets = [];
    const profits = [];
    const costFactor = twoWay ? 2 : 3;

    for (let step = 1; step <= maxSteps; step++) {
        const bet = step === 1
            ? initialStake
            : twoWay
                ? (totalLost + initialStake) / 1.8
                : totalLost / 0.8;
        bets.push(roundPlanValue(bet));
        totalLost += bet * costFactor;
        profits.push(roundPlanValue(twoWay ? (step === 1 ? (bet * 3.8) - (bet * 2) : initialStake) : step === 1 ? (bet * 3.8) - (bet * 3) : 0));
    }
    return { bets, profits, total: roundPlanValue(totalLost) };
}

function roundPlanValue(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function createPlanKeyboard() {
    return {
        inline_keyboard: [
            [{ text: 'BetZero (1.65)', callback_data: 'plan:betzero' }],
            [{ text: 'Rainbow (1.50)', callback_data: 'plan:rainbow' }],
            [{ text: 'High/Low (2x)', callback_data: 'plan:hilo' }],
            [{ text: 'High/Low (1.40x)', callback_data: 'plan:hilo_140' }],
            [{ text: 'Total Color Break-Even (3W)', callback_data: 'plan:total_color' }],
            [{ text: 'Custom Martingale', callback_data: 'plan:martingale' }]
        ]
    };
}

function telegramApiRequest(method, payload) {
    return new Promise((resolve) => {
        const body = JSON.stringify(retiredMarkets.clean(payload));
        const req = https.request({
            hostname: 'api.telegram.org', path: `/bot${TOKEN}/${method}`, method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
        }, res => { res.on('data', () => {}); res.on('end', resolve); });
        req.on('error', resolve); req.write(body); req.end();
    });
}

function answerTelegramCallback(callbackQueryId) {
    return telegramApiRequest('answerCallbackQuery', { callback_query_id: callbackQueryId });
}

function sendTelegramPlanMenu(chatId) {
    return telegramApiRequest('sendMessage', {
        chat_id: String(chatId),
        text: '🎯 <b>Choose game strategy:</b>',
        parse_mode: 'HTML',
        reply_markup: createPlanKeyboard()
    });
}

function sendTelegramPlanPrompt(chatId, text) {
    return sendPersonalDM(chatId, text);
}

function formatTelegramPlan(chatId, state, capital) {
    let result;
    if (state.strategy === 'hilo') result = calculatePlanHighLowSteps(state.stake, state.steps, 2);
    else if (state.strategy === 'hilo_140') result = calculatePlanHighLowSteps(state.stake, state.steps, 1.4);
    else if (state.strategy === 'total_color') result = calculatePlanTotalColor(state.stake, state.steps, false);
    else if (state.strategy === 'total_color_2way') result = calculatePlanTotalColor(state.stake, state.steps, true);
    else result = calculatePlanOddsSteps(state.stake, state.odds, state.steps);

    const lines = [
        `📊 <b>${state.name} Sequence</b>`,
        `Target Odds: <b>${state.odds}</b> | Base Unit: <b>₦${state.stake.toLocaleString(undefined, { minimumFractionDigits: 2 })}</b> | Steps: <b>${state.steps}</b>`,
        ''
    ];
    result.bets.forEach((bet, index) => {
        const profit = result.profits[index];
        lines.push(`${index + 1} → ₦${bet.toLocaleString(undefined, { minimumFractionDigits: 2 })}   (${profit >= 0 ? '+' : '-'}₦${Math.abs(profit).toLocaleString(undefined, { minimumFractionDigits: 2 })})`);
    });
    lines.push('', `Total risked across sequence: <b>₦${result.total.toLocaleString(undefined, { minimumFractionDigits: 2 })}</b>`);
    if (result.total > capital * 0.8) lines.push('', '🚨 <b>Warning:</b> Total risk exceeds 80% of your declared capital.');
    return sendPersonalDM(chatId, lines.join('\n'));
}

function handleTelegramPlanCallback(callbackQuery) {
    if (callbackQuery.data === 'plan:total_color_2way') { answerTelegramCallback(callbackQuery.id); return; }
    const chatId = callbackQuery.message.chat.id;
    const selection = String(callbackQuery.data || '').replace(/^plan:/, '');
    const definitions = {
        betzero: { name: 'BetZero (1.65 Odds)', odds: 1.65 },
        rainbow: { name: 'Rainbow (1.50 Odds)', odds: 1.5 },
        hilo: { name: 'High/Low (2x Multiplier)', odds: 2 },
        hilo_140: { name: 'High/Low (1.40x Multiplier)', odds: 2 },
        total_color: { name: 'Total Color Break-Even (3W)', odds: 3.8 },
        total_color_2way: { name: 'Total Color Profit (2W)', odds: 3.8 },
        martingale: { name: 'Custom Martingale', odds: null }
    };
    const definition = definitions[selection];
    if (!definition) return answerTelegramCallback(callbackQuery.id);

    telegramPlanStates.set(String(chatId), { state: definition.odds === null ? 'odds' : 'stake', strategy: selection, ...definition });
    answerTelegramCallback(callbackQuery.id);
    return sendTelegramPlanPrompt(chatId, definition.odds === null
        ? `✅ <b>${definition.name}</b> selected\n\nEnter custom odds (e.g. 1.85):`
        : `✅ <b>${definition.name}</b> selected\n\nEnter initial base stake (₦):`);
}

function handleTelegramPlanMessage(chatId, text) {
    const key = String(chatId);
    const plan = telegramPlanStates.get(key);
    if (!plan) return false;
    const value = Number(String(text).trim());

    if (plan.state === 'odds') {
        if (!Number.isFinite(value) || value <= 1) return sendTelegramPlanPrompt(chatId, '❌ Odds must be greater than 1.').then(() => true);
        plan.odds = value; plan.state = 'stake';
        return sendTelegramPlanPrompt(chatId, `✅ Odds set to <b>${value}</b>\n\nEnter initial base stake (₦):`).then(() => true);
    }
    if (plan.state === 'stake') {
        if (!Number.isFinite(value) || value <= 0) return sendTelegramPlanPrompt(chatId, '❌ Please enter a valid positive stake.').then(() => true);
        plan.stake = value; plan.state = 'steps';
        return sendTelegramPlanPrompt(chatId, `✅ Base Stake: ₦${value.toLocaleString(undefined, { minimumFractionDigits: 2 })}\n\nHow many Martingale steps? Enter a positive whole number.`).then(() => true);
    }
    if (plan.state === 'steps') {
        if (!Number.isSafeInteger(value) || value < 1) return sendTelegramPlanPrompt(chatId, '❌ Enter a positive whole-number step count.').then(() => true);
        plan.steps = value; plan.state = 'capital';
        return sendTelegramPlanPrompt(chatId, '✅ Steps set\n\nEnter total available capital (₦):').then(() => true);
    }
    if (plan.state === 'capital') {
        if (!Number.isFinite(value) || value <= 0) return sendTelegramPlanPrompt(chatId, '❌ Please enter a valid positive capital amount.').then(() => true);
        telegramPlanStates.delete(key);
        return formatTelegramPlan(chatId, plan, value).then(() => true);
    }
    return false;
}

async function pollTelegramCommands() {
    if (!TOKEN) return;
    try {
        https.get(`https://api.telegram.org/bot${TOKEN}/getUpdates?offset=${lastTelegramUpdateId + 1}&timeout=5`, (res) => {
            let data = ''; res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const parsed = JSON.parse(data);
                    if (parsed.ok && parsed.result.length > 0) {
                        for (let update of parsed.result) {
                            lastTelegramUpdateId = update.update_id;
                            if (update.callback_query) handleTelegramPlanCallback(update.callback_query);
                            if (update.message && update.message.text) {
                                const hasActivePlan = telegramPlanStates.has(String(update.message.chat.id));
                                if (hasActivePlan) handleTelegramPlanMessage(update.message.chat.id, update.message.text);
                                else handleTelegramCommand(update.message.chat.id, update.message.text);
                            }
                        }
                    }
                } catch (e) {}
            });
        }).on('error', () => {});
    } catch (e) {}
    setTimeout(pollTelegramCommands, 3000);
}

function handleTelegramCommand(chatId, text) {
    const rawCmd = text.trim();
    const parts = rawCmd.split(/\s+/);
    const cmd = parts[0].toLowerCase();

    if (cmd === '/resetstreaks' || cmd === '/resetmaxloss') {
        if (!process.env.TELEGRAM_OWNER_CHAT_ID || String(chatId) !== process.env.TELEGRAM_OWNER_CHAT_ID.trim()) {
            sendPersonalDM(chatId, 'Only the owner can reset tracking. Use the website owner controls or configure TELEGRAM_OWNER_CHAT_ID.').catch(() => {});
            return;
        }
        const resetAt = resetMarketStatsTracking();
        sendPersonalDM(chatId, `Prediction streak tracking restarted at ${new Date(resetAt).toLocaleString()}. Current tracking steps, maximum losses and Summary ENTER/HOLD streaks start fresh. History and extension martingale amounts are preserved. Website synchronization follows the next successful feed update.`).catch(() => {});
        return;
    }

    let targetSession = null;
    for (let cid in userSessions) {
        if (String(userSessions[cid].config.telegramChatId) === String(chatId)) { 
            targetSession = userSessions[cid]; 
            break; 
        }
    }

    if (!targetSession) {
        sendPersonalDM(chatId, "⚠️ <b>Chat ID not linked.</b> Save your Chat ID in the extension options first.").catch(() => {});
        return;
    }

    const config = targetSession.config;
    const stats = targetSession.stats;
    const balString = stats.virtualBalance > 0
        ? `\n\n💳 <b>VIRTUAL:</b> ₦${stats.virtualBalance.toLocaleString()} | <b>Live:</b> ₦${(stats.liveAccountBalance || 0).toLocaleString()}`
        : `\n\n💳 <b>LIVE BALANCE:</b> Syncing...`;

    const parseGameKey = (input) => {
        if (!input) return null;
        const k = input.toLowerCase();
        if (['u4', 'bz', 'betzero'].includes(k)) return 'u4';
        if (['color', 'rb', 'rainbow'].includes(k)) return 'color';
        if (['sum', 'hl', 'hilo'].includes(k)) return 'sum';
        if (['tc', 'tc3', 'totalcolor'].includes(k)) return 'totalColor';

        return null;
    };

    if (cmd === '/plan') {
        sendTelegramPlanMenu(chatId).catch(() => {});
    }
    else if (cmd === '/help' || cmd === '/start') {
        const helpText = [
            `🎮 <b>AUTOMATION TELEGRAM COMMANDS</b>`,
            `<code>------------------------------------</code>`,
            `<b>Core Controls:</b>`,
            `• <code>/status</code> or <code>/config</code> — View current active settings & stats`,
            `• <code>/pause</code> or <code>/stop</code> — Pause automation execution`,
            `• <code>/resume</code> — Resume automation execution`,
            `• <code>/reset</code> — Reset Martingale steps & session trackers`,
            `• <code>/resetstreaks</code> — Owner: restart prediction and summary streak tracking`,
            `• <code>/plan</code> — Build a standalone martingale sequence and risk plan`,
            ``,
            `<b>Configuration Commands:</b>`,
            `• <code>/stake &lt;game&gt; &lt;amount&gt;</code> — Set base stake (e.g. <code>/stake tc 1000</code>)`,
            `• <code>/tp &lt;amount&gt;</code> — Set Take Profit target (e.g. <code>/tp 5000</code>)`,
            `• <code>/sl &lt;amount&gt;</code> — Set Stop Loss boundary (e.g. <code>/sl 10000</code>)`,
            `• <code>/enable &lt;game&gt;</code> — Activate market (e.g. <code>/enable bz</code>)`,
            `• <code>/disable &lt;game&gt;</code> — Deactivate market (e.g. <code>/disable color</code>)`,
            `• <code>/rollover &lt;tc3|bzrb&gt; &lt;on|off&gt;</code> — Toggle compounding rollovers`,
            `• <code>/shadow &lt;on|off&gt;</code> — Toggle Smart Virtual Circuit Breaker`,
            `• <code>/weighted &lt;on|off&gt;</code> — Toggle ML-Weighted Base Staking`,
            `<code>------------------------------------</code>`,
            `<i>Supported game keys: bz, rb, hl, tc</i>`
        ].join('\n');
        sendPersonalDM(chatId, helpText).catch(() => {});
    }
    else if (cmd === '/status' || cmd === '/config') {
        const activeGames = Object.keys(config.enabledGames)
            .filter(g => config.enabledGames[g])
            .map(g => g.toUpperCase())
            .join(', ') || 'None';

        const statusMsg = [
            `⚙️ <b>CURRENT TELEMETRY & CONFIG</b>`,
            `<code>------------------------------------</code>`,
            `🔴 <b>Engine State:</b> ${stats.isHalted ? `PAUSED (${stats.haltReason || 'User'})` : '🟢 RUNNING'}`,
            `🎯 <b>Active Markets:</b> ${activeGames}`,
            ``,
            `💰 <b>Base Stakes:</b>`,
            `  • BetZero: ₦${(config.initialStakes.u4 || 0).toLocaleString()}`,
            `  • Rainbow: ₦${(config.initialStakes.color || 0).toLocaleString()}`,
            `  • Hi/Lo: ₦${(config.initialStakes.sum || 0).toLocaleString()}`,
            `  • Total Color 3W: ₦${(config.initialStakes.totalColor || 0).toLocaleString()}`,
            ``,
            `🛡️ <b>Advanced Execution & Risk:</b>`,
            `  • Take Profit: ${config.takeProfit > 0 ? `+₦${config.takeProfit.toLocaleString()}` : 'Disabled'}`,
            `  • Stop Loss: ${config.stopLoss < 0 ? `-₦${Math.abs(config.stopLoss).toLocaleString()}` : 'Disabled'}`,
            `  • TC3 Rollover: ${config.tc3Rollover ? `Target Stage ${config.tc3RolloverTarget} 🟢` : 'Disabled 🔴'}`,
            `  • Shadow Mode CB: ${config.shadowMode ? 'ENABLED 🟢' : 'DISABLED 🔴'}`,
            `  • Weighted Staking: ${config.weightedStaking ? 'ENABLED 🟢' : 'DISABLED 🔴'}`,
            `<code>------------------------------------</code>`,
            `📊 <b>Session Pl:</b> ${stats.totalReturned >= 0 ? '+' : '-'}₦${Math.abs(stats.totalReturned).toLocaleString()}` + balString
        ].join('\n');

        sendPersonalDM(chatId, statusMsg).catch(() => {});
    }
    else if (cmd === '/pause' || cmd === '/stop') {
        stats.isHalted = true; 
        stats.haltReason = "🛑 Paused via Telegram";
        sendPersonalDM(chatId, `⏸ <b>Automation Paused.</b>${balString}`);
    } 
    else if (cmd === '/resume' && ownerHold.isPaused(targetSession)) {
        sendPersonalDM(chatId, `⏸ ${ownerHold.PAUSED_MESSAGE}`);
    }
    else if (cmd === '/resume') {
        if (stats.isHalted) { ownerHold.startSession(targetSession, 'start'); tradingRuns.open(targetSession); }
        stats.isHalted = false; 
        stats.haltReason = "";
        sendPersonalDM(chatId, `▶️ <b>Automation Resumed.</b>${balString}`);
    } 
    else if (cmd === '/reset') {
        tradingRuns.close(targetSession, 'Session wiped');
        memberMoney.wiped(targetSession);
        ownerHold.startSession(targetSession, 'wipe');
        targetSession.martingaleState.u4 = { active: false, localStep: 1, isRollover: false, rolloverStake: 0, inShadowMode: false };
        targetSession.martingaleState.color = { active: false, localStep: 1, isRollover: false, rolloverStake: 0, inShadowMode: false };
        targetSession.martingaleState.sum = { active: false, localStep: 1, isRollover: false, rolloverStake: 0, lastStandardStake: 0, inShadowMode: false };
        targetSession.martingaleState.totalColor = { active: false, localStep: 1, isRollover: false, rolloverStake: 0, rolloverStage: 0, inShadowMode: false };
        targetSession.martingaleState.totalColor2 = { active: false, localStep: 1, inShadowMode: false };
        targetSession.martingaleState.totalColor1 = { active: false, localStep: 1, inShadowMode: false };
        targetSession.masterState = { active: false, step: 1, deficit: 0, lastGamePlayed: null, lastStake: 0, inShadowMode: false };
        targetSession.balanceVerification = { pendingWinSync: false, balanceBeforeWin: 0, skippedDraw: null, refreshClicked: false };
        targetSession.lastBetDrawId = null;
        targetSession.lastBetDetails = null;
        stats.initialBalance = stats.liveAccountBalance > 0 ? stats.liveAccountBalance : null;
        stats.initialVirtualBalance = stats.liveAccountBalance > 0 ? stats.liveAccountBalance : null;
        stats.virtualBalance = stats.initialVirtualBalance || 0;
        stats.totalReturned = 0;
        stats.currentWinStreak = 0;
        stats.maxWinStreak = 0;
        stats.currentLossStreak = 0;
        stats.maxLossStreak = 0;
        sendPersonalDM(chatId, `🔄 <b>Martingale Sequence & Session Stats Reset.</b>${balString}`);
    }
    else if (cmd === '/stake') {
        const gameKey = parseGameKey(parts[1]);
        const amount = parseInt(parts[2], 10);

        if (!gameKey || isNaN(amount) || amount < 50) {
            sendPersonalDM(chatId, "⚠️ <b>Invalid Usage.</b> Example: <code>/stake tc 1000</code> (Min ₦50)").catch(() => {});
            return;
        }

        config.initialStakes[gameKey] = amount;
        sendPersonalDM(chatId, `✅ <b>Stake Updated!</b>\nTarget Market: <b>${gameKey.toUpperCase()}</b>\nNew Base Stake: <b>₦${amount.toLocaleString()}</b>${balString}`).catch(() => {});
    }
    else if (cmd === '/tp' || cmd === '/takeprofit') {
        const amount = parseInt(parts[1], 10);
        if (isNaN(amount) || amount < 0) {
            sendPersonalDM(chatId, "⚠️ <b>Invalid Usage.</b> Example: <code>/tp 5000</code> (or <code>/tp 0</code> to disable)").catch(() => {});
            return;
        }
        config.takeProfit = amount;
        sendPersonalDM(chatId, `✅ <b>Take Profit Target Updated:</b> ${amount > 0 ? `+₦${amount.toLocaleString()}` : 'Disabled'}`).catch(() => {});
    }
    else if (cmd === '/sl' || cmd === '/stoploss') {
        const amount = parseInt(parts[1], 10);
        if (isNaN(amount) || amount < 0) {
            sendPersonalDM(chatId, "⚠️ <b>Invalid Usage.</b> Example: <code>/sl 10000</code> (or <code>/sl 0</code> to disable)").catch(() => {});
            return;
        }
        config.stopLoss = amount > 0 ? -Math.abs(amount) : 0;
        sendPersonalDM(chatId, `✅ <b>Stop Loss Boundary Updated:</b> ${config.stopLoss < 0 ? `-₦${Math.abs(config.stopLoss).toLocaleString()}` : 'Disabled'}`).catch(() => {});
    }
    else if (cmd === '/unified') {
        sendPersonalDM(chatId, 'Unified has been removed. Choose a supported individual game.').catch(() => {});
    }
    else if (cmd === '/enable' || cmd === '/disable') {
        const gameKey = parseGameKey(parts[1]);
        if (!gameKey) {
            sendPersonalDM(chatId, `⚠️ <b>Invalid Game.</b> Use one of: <code>bz, rb, hl, tc</code>`).catch(() => {});
            return;
        }
        const enable = (cmd === '/enable');
        config.enabledGames[gameKey] = enable;
        sendPersonalDM(chatId, `✅ Market <b>${gameKey.toUpperCase()}</b> is now <b>${enable ? 'ENABLED 🟢' : 'DISABLED 🔴'}</b>`).catch(() => {});
    }
    else if (cmd === '/rollover') {
        const type = parts[1] ? parts[1].toLowerCase() : '';
        const state = parts[2] ? parts[2].toLowerCase() : '';

        if (type === 'tc3') {
            config.tc3Rollover = (state === 'on');
            sendPersonalDM(chatId, `✅ <b>TC3 Full Compounding Rollover:</b> ${config.tc3Rollover ? 'ENABLED 🟢' : 'DISABLED 🔴'}`).catch(() => {});
        } else if (type === 'bzrb') {
            config.bzRbRollover = (state === 'on');
            sendPersonalDM(chatId, `✅ <b>BetZero / Rainbow Rollover:</b> ${config.bzRbRollover ? 'ENABLED 🟢' : 'DISABLED 🔴'}`).catch(() => {});
        } else {
            sendPersonalDM(chatId, "⚠️ <b>Invalid Usage.</b> Example: <code>/rollover tc3 on</code> or <code>/rollover bzrb off</code>").catch(() => {});
        }
    }
    else if (cmd === '/shadow') {
        const toggle = parts[1] ? parts[1].toLowerCase() : null;
        if (toggle === 'on') {
            config.shadowMode = true;
            sendPersonalDM(chatId, "✅ <b>Shadow Mode CB ENABLED.</b> Circuit Breaker will now track virtual wins instead of fixed draw counts to resume execution.").catch(() => {});
        } else if (toggle === 'off') {
            config.shadowMode = false;
            sendPersonalDM(chatId, "✅ <b>Shadow Mode CB DISABLED.</b> Reverted to standard fixed-draw cooldown logic.").catch(() => {});
        } else {
            sendPersonalDM(chatId, "⚠️ <b>Invalid Usage.</b> Example: <code>/shadow on</code> or <code>/shadow off</code>").catch(() => {});
        }
    }
    else if (cmd === '/weighted') {
        const toggle = parts[1] ? parts[1].toLowerCase() : null;
        if (toggle === 'on') {
            config.weightedStaking = true;
            sendPersonalDM(chatId, "✅ <b>Weighted Base Staking ENABLED.</b> Base stakes will multiply by 1.5x on ≥65% ML confidence and 2.0x on ≥80% confidence (Step 1 only).").catch(() => {});
        } else if (toggle === 'off') {
            config.weightedStaking = false;
            sendPersonalDM(chatId, "✅ <b>Weighted Base Staking DISABLED.</b> Base stakes are strictly flat.").catch(() => {});
        } else {
            sendPersonalDM(chatId, "⚠️ <b>Invalid Usage.</b> Example: <code>/weighted on</code> or <code>/weighted off</code>").catch(() => {});
        }
    }
}

checkDailyHistoryReset();
setInterval(() => {
    try { checkDailyHistoryReset(); } catch (error) { console.error('[DailyReset]', error.message); }
}, 1000);
       
if (SITE_PUBLIC_MODE) {
    automationReports.start();
    planReminders.start();
    footballService.start();
    basketballService.start();
    // Days the logic records do not cover yet, or draws missed while the website was off.
    const fillDailyStreaks = () => dailyLogicStreaks.fill().then(n => n && console.log(`[DailyStreaks] ${n} earlier draws worked out.`)).catch(error => console.error('[DailyStreaks] Could not work out earlier draws:', error.message));
    setTimeout(fillDailyStreaks, 20000).unref();
    setInterval(fillDailyStreaks, 3600000).unref();
    lowestDaily.start();
    console.log('[PredictionFeed] Public API ready; waiting for authenticated worker snapshots.');
} else {
    refreshRetrainingModelArtifactFromLog();
    pollTelegramCommands();
    ensureStreaksFile(); ensureWinStepsFile(); ensureMLStreaksFile();
    setInterval(() => tick().catch((err) => {
        console.error('[ERROR] Tick failed:', err.message || err);
    }), POLL_SEC * 1000);
    tick();
    if (PREDICTION_INGEST_URL) {
        console.log('[PredictionFeed] Publishing sanitized prediction updates to the configured HTTPS API.');
        setInterval(() => publishPredictionSnapshot().catch(() => {}), POLL_SEC * 1000);
        publishPredictionSnapshot().catch(() => {});
    }
}

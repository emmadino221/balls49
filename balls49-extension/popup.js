const GAMES = ['betzero', 'bet49', 'rainbow', 'totalColor', 'totalColor1', 'hilo'];
const SNIPER_MARKETS = ['betzero', 'bet49', 'rainbow', 'hilo', 'totalColor', 'totalColor1'];
const SUMMARY_MODEL_MARKETS = [
    { id: 'betzero', key: 'u4' },
    { id: 'rainbow', key: 'color' },
    { id: 'hilo', key: 'sum' },
    { id: 'totalColor', key: 'totalColor' }
];
let CLIENT_ID = ""; 
let LICENSE_KEY = ""; 
const SERVER_URL = "http://localhost:3001"; 

async function initializePopup() {
    CLIENT_ID = await new Promise((resolve) => {
        chrome.storage.local.get(['balls49_clientId'], (result) => {
            if (result.balls49_clientId) { resolve(result.balls49_clientId); } 
            else {
                const newId = 'user_' + Math.random().toString(36).substring(2, 11);
                chrome.storage.local.set({ balls49_clientId: newId }, () => resolve(newId));
            }
        });
    });
    checkAuthStatus();
}

function checkAuthStatus() {
    document.getElementById('connection-client-id').textContent = `Existing session ID: ${CLIENT_ID}`;
    chrome.storage.local.get(['balls49_licenseKey', 'balls49_connectionMode'], async (result) => {
        document.getElementById('connection-mode').value = result.balls49_connectionMode || 'local';
        if (result.balls49_licenseKey) {
            LICENSE_KEY = result.balls49_licenseKey;
            try {
                await verifyBotConnection();
                unlockDashboard();
            } catch (error) {
                showLoginScreen(error.message);
            }
        } else {
            showLoginScreen();
        }
    });
}

async function verifyBotConnection() {
    const response = await extensionFetch(`${SERVER_URL}/stats?clientId=${CLIENT_ID}`);
    if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || `Bot connection failed (HTTP ${response.status}).`);
    }
    const data = await response.json();
    const access = data.extensionAccess;
    const label = document.getElementById('connected-account');
    if (label) label.textContent = access
        ? `Connected: ${access.role} | Session: ${access.clientId}` : 'Connected: local session';
    const member = access?.role === 'member';
    const telegram = document.getElementById('telegram-chat-id');
    if (telegram) {
        telegram.disabled = member;
        telegram.title = member ? 'Telegram delivery is managed by the owner.' : '';
    }
}

function showLoginScreen(errorMsg = "") {
    if (document.getElementById('main-content')) document.getElementById('main-content').style.display = 'none';
    if (document.getElementById('auth-overlay')) document.getElementById('auth-overlay').style.display = 'flex';
    if (errorMsg && document.getElementById('auth-message')) document.getElementById('auth-message').textContent = errorMsg;
}

function unlockDashboard() {
    if (document.getElementById('auth-overlay')) document.getElementById('auth-overlay').style.display = 'none';
    if (document.getElementById('main-content')) document.getElementById('main-content').style.display = 'flex';
    
    loadParameters(); 
    loadStats();
    if (typeof initPlans === 'function') initPlans();
    
    setInterval(() => { 
        loadStats(); 
    }, 5000);
}

document.getElementById('verify-license-btn')?.addEventListener('click', async () => {
    const keyInput = document.getElementById('license-key-input')?.value.trim();
    const msgEl = document.getElementById('auth-message');
    
    if (!keyInput) {
        if (msgEl) msgEl.textContent = "Please enter a license key.";
        return;
    }
    
    const button = document.getElementById('verify-license-btn');
    button.disabled = true;
    try {
        await chrome.storage.local.set({
            balls49_licenseKey: keyInput,
            balls49_connectionMode: document.getElementById('connection-mode').value
        });
        await verifyBotConnection();
        LICENSE_KEY = keyInput;
        unlockDashboard();
        
        chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
            if (tabs[0]) {
                chrome.tabs.sendMessage(tabs[0].id, { type: 'UPDATE_LICENSE', key: keyInput });
            }
        });
    } catch (error) {
        showLoginScreen(error.message);
    } finally {
        button.disabled = false;
    }
});

document.getElementById('logout-btn')?.addEventListener('click', () => {
    chrome.storage.local.remove(['balls49_licenseKey'], () => {
        LICENSE_KEY = "";
        window.location.reload(); 
    });
});

GAMES.forEach(g => {
    const btn = document.getElementById(`btn-${g}`);
    if (!btn) return;
    btn.addEventListener('click', () => { btn.classList.toggle('active'); });
});

// The multiplier only applies to the multiplier recovery; martingale and accumulating size the stake from the losses.
function syncRolloverRecovery() {
    const mode = document.getElementById('rollover-recovery-mode')?.value || 'multiplier';
    const input = document.getElementById('rollover-recovery-multiplier');
    if (input) input.disabled = mode !== 'multiplier';
    const wrap = document.getElementById('rollover-multiplier-wrap');
    if (wrap) wrap.style.opacity = mode === 'multiplier' ? '' : '0.45';
}
document.getElementById('rollover-logic').append(new Option('Live prediction', ''), ...Balls49Logics.SINGLE.map(rule => new Option(`${rule.short}: ${rule.long}`, rule.rule)));
document.getElementById('rollover-recovery-mode')?.addEventListener('change', syncRolloverRecovery);
document.getElementById('btn-rollover')?.addEventListener('click', () => { document.getElementById('btn-rollover').classList.toggle('active'); });

document.getElementById('toggle-btn')?.addEventListener('click', async () => {
    const button = document.getElementById('toggle-btn'); button.disabled = true;
    try {
        const statusResponse = await extensionFetch(`${SERVER_URL}/stats?clientId=${CLIENT_ID}&dashboard=1`);
        if (!statusResponse.ok) throw new Error('Cannot reach the bot.');
        const status = await statusResponse.json();
        const data = await chrome.storage.sync.get(['running']);
        const running = status.control?.controller === 'website' ? status.control.running : data.running;
        if (status.control?.controller === 'website' && !running) throw new Error('Use Website Start, or switch to extension control below.');
        const response = await extensionFetch(`${SERVER_URL}/config?clientId=${CLIENT_ID}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ running: !running }) });
        const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Command failed.');
        await chrome.storage.sync.set({ running: !running }); setToggleBtn(!running);
    } catch (error) { alert(error.message); }
    finally { button.disabled = false; }
});

const controlButton = document.createElement('button');
controlButton.type = 'button'; controlButton.textContent = 'Use extension control (stops automation)';
document.getElementById('control-row')?.append(controlButton);      // shown only while the website is in control
controlButton.addEventListener('click', async () => {
    controlButton.disabled = true;
    try {
        const response = await extensionFetch(`${SERVER_URL}/config?clientId=${CLIENT_ID}`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({dashboardAction:'extension'}) });
        const result = await response.json(); if (!response.ok) throw new Error(result.error || 'Command failed.');
        const statusResponse = await extensionFetch(`${SERVER_URL}/stats?clientId=${CLIENT_ID}&dashboard=1`);
        if (!statusResponse.ok) throw new Error('Switched and stopped. Reopen the extension to refresh settings.');
        const status = await statusResponse.json();
        await chrome.storage.sync.set({...status.control.settings, running:false}); window.location.reload();
    } catch(error) { alert(error.message); } finally { controlButton.disabled = false; }
});

document.getElementById('sound-btn')?.addEventListener('click', () => {
    chrome.storage.sync.get(['soundEnabled'], ({ soundEnabled }) => {
        const newVal = !soundEnabled;
        chrome.storage.sync.set({ soundEnabled: newVal }, () => setSoundBtn(newVal));
    });
});

// Logics to Play: one row of tick boxes per game (logics.js). Everything starts ticked.
function renderLogics(saved, plays = {}) {
    for (const game of Balls49Logics.GAMES) {
        const slot = document.getElementById(`logic-slot-${game.market}`);
        if (!slot) continue;
        const row = document.createElement('fieldset'), name = document.createElement('legend'), options = document.createElement('div');
        row.className = 'logic-row'; options.className = 'logic-options'; name.textContent = 'What it plays';
        for (const rule of game.rules) {
            const label = document.createElement('label'), box = document.createElement('input');
            label.className = `check is-${rule.tone}`; label.title = rule.long;
            box.type = 'checkbox'; box.id = `logic-${game.market}-${rule.rule}`;
            box.checked = Balls49Logics.ticked(saved, game.market, rule.rule);
            label.append(box, rule.short); options.append(label);
        }
        // Play the live prediction (with the ticks), or one logic on every draw.
        const choice = document.createElement('div'), play = document.createElement('select');
        choice.className = 'logic-choice'; play.id = `logic-play-${game.market}`; play.setAttribute('aria-label', `What ${game.name} plays`);
        play.append(new Option('Live prediction', ''), ...Balls49Logics.playable(game.market).map(rule => new Option(`${rule.short}: ${rule.long}`, rule.rule)));
        play.value = plays[game.market] || '';
        const sync = () => { options.hidden = play.value !== ''; };
        play.addEventListener('change', sync); sync();
        choice.append(play, options);
        row.append(name, choice);
        slot.replaceChildren(row);
    }
    refreshLayout();
}
function readLogics() {
    return Object.fromEntries(Balls49Logics.GAMES.map(game => [game.market,
        game.rules.filter(rule => document.getElementById(`logic-${game.market}-${rule.rule}`)?.checked).map(rule => rule.rule)]));
}
function readPlays() {
    return Object.fromEntries(Balls49Logics.GAMES.map(game => [game.market, document.getElementById(`logic-play-${game.market}`)?.value]).filter(([, rule]) => rule));
}
renderLogics();

document.getElementById('save-btn')?.addEventListener('click', async () => {
    try {
        const response = await extensionFetch(`${SERVER_URL}/stats?dashboard=1`);
        if (!response.ok) throw new Error('Cannot confirm the active controller. Reconnect before saving.');
        const status = await response.json();
        if (status.control?.controller === 'website') {
            alert('Save settings on the website, or select Use extension control first.');
            return;
        }
        if (!mayReplacePlan(status.control?.suggestionStrategy)) {
            const feedback = document.getElementById('save-feedback');
            feedback.textContent = 'You have a suggested plan saved. Saving these settings removes it. Press Save settings again to remove the plan, or just press Start to use it.';
            feedback.style.color = 'var(--accent-red)'; feedback.style.display = 'block';
            return;
        }
    } catch (error) { alert(error.message); return; }
    if (!LICENSE_KEY) return;
    const btn = document.getElementById('save-btn');
    const originalText = btn.textContent;
    btn.textContent = 'Saving...';

    const stakes = {
        betzero: parseInt(document.getElementById('stake-betzero').value) || 0,
        bet49: parseInt(document.getElementById('stake-bet49').value) || 0,
        rainbow: parseInt(document.getElementById('stake-rainbow').value) || 0,
        totalColor: parseInt(document.getElementById('stake-totalColor').value) || 0,
        totalColor1: parseInt(document.getElementById('stake-totalColor1').value) || 0,
        hilo:    parseInt(document.getElementById('stake-hilo').value)    || 0,
    };
    
    const gameSteps = {
        betzero: parseInt(document.getElementById('step-betzero').value) || 0,
        bet49: parseInt(document.getElementById('step-bet49').value) || 0,
        rainbow: parseInt(document.getElementById('step-rainbow').value) || 0,
        totalColor: parseInt(document.getElementById('step-totalColor').value) || 0,
        totalColor1: parseInt(document.getElementById('step-totalColor1').value) || 0,
        hilo: parseInt(document.getElementById('step-hilo').value) || 0,
    };

    const takeProfit = parseFloat(document.getElementById('take-profit').value) || 0;
    const slInput = parseFloat(document.getElementById('stop-loss').value) || 0;
    const stopLoss = slInput !== 0 ? -Math.abs(slInput) : 0;
    const dailyLossLimit = document.getElementById('daily-loss-limit')?.checked === true;

    const currentGames = {
        betzero: document.getElementById('btn-betzero').classList.contains('active'),
        bet49: document.getElementById('btn-bet49').classList.contains('active'),
        rainbow: document.getElementById('btn-rainbow').classList.contains('active'),
        totalColor: document.getElementById('btn-totalColor').classList.contains('active'),
        totalColor1: document.getElementById('btn-totalColor1').classList.contains('active'),
        hilo:    document.getElementById('btn-hilo').classList.contains('active')
    };

    const getToggleValue = (id) => {
        const el = document.getElementById(id) || document.getElementById(id + '-toggle');
        return el ? el.checked : false;
    };

    const telegramChatId = (document.getElementById('telegram-chat-id')?.value || '').trim();
    const flatBetting = getToggleValue('flat-betting');
    const unifiedMode = false;
    if (unifiedMode && currentGames.totalColor1) {
        btn.textContent = originalText;
        alert('Turn off Unified mode to use Winning Color with its separate progression.');
        return;
    } 
    const logicFilter = readLogics();
    const logicPlay = readPlays();
    const noLogic = Balls49Logics.GAMES.find(game => currentGames[game.market] && !logicPlay[game.market] && !logicFilter[game.market].length);
    if (noLogic) {
        btn.textContent = originalText;
        alert(`Tick at least one logic for ${noLogic.name} in its options, or turn ${noLogic.name} off.`);
        return;
    }
    // The two older settings are still sent, so a bot that is not updated keeps the choices it knows.
    const logicTest = ['FAST_STAY', 'SLOW_STAY'].includes(logicPlay.betzero) ? logicPlay.betzero : '';
    const bet49Test = logicPlay.bet49 === 'FAST_FOUR';
    if (bet49Test && currentGames.bet49 && getToggleValue('follow-best-luck')) {
        btn.textContent = originalText;
        alert('Turn off Follow best against luck to play Bet49 4 numbers.');
        return;
    }
    const gapEntry = readGapEntry();
    if (typeof gapEntry === 'string') {
        btn.textContent = originalText;
        alert(gapEntry);
        return;
    }
    const bzRbRollover = getToggleValue('bzrb-rollover');
    const hiloRollover = getToggleValue('hilo-rollover');
    const followBestLuck = getToggleValue('follow-best-luck');
    const cbCooldown = Math.min(300, Math.max(0, parseInt(document.getElementById('cb-cooldown')?.value, 10) || 0));
    const strategyFilters = { u4: 'follow', color: 'follow' };
    const summaryModelMarkets = Object.fromEntries(SUMMARY_MODEL_MARKETS.map(({ id, key }) => ([
        key,
        ['ENTER', 'HOLD'].includes(document.getElementById(`summary-model-${id}`)?.value)
    ])));
    const summaryModelTargets = Object.fromEntries(SUMMARY_MODEL_MARKETS.map(({ id, key }) => ([
        key, document.getElementById(`summary-model-${id}`)?.value === 'HOLD' ? 'HOLD' : 'ENTER'
    ])));
    const optimizerGate = Object.fromEntries(['u4', 'bet49', 'color', 'sum', 'totalColor', 'totalColor1']
        .map(key => [key, document.getElementById(`optimizer-gate-${key}`)?.checked === true]));
    const optimizerLossPlay = Object.fromEntries(['u4', 'bet49', 'color', 'sum', 'totalColor', 'totalColor1']
        .map(key => [key, Math.min(50, Math.max(0, parseInt(document.getElementById(`optimizer-loss-${key}`)?.value, 10) || 0))]));
    const followSettings = kind => Object.fromEntries(['u4', 'bet49', 'color', 'sum', 'totalColor', 'totalColor1'].map(key => {
        const count = id => Math.min(50, Math.max(1, parseInt(document.getElementById(`${id}-${key}`)?.value, 10) || 1));
        return [key, { on: document.getElementById(`${kind}-follow-${key}`)?.checked === true, wins: count(`${kind}-follow-wins`), losses: count(`${kind}-follow-losses`) }];
    }));
    const winFollow = followSettings('win'), lossFollow = followSettings('loss');
    for (const key of Object.keys(lossFollow)) lossFollow[key].stop = Math.min(50, Math.max(0, parseInt(document.getElementById(`loss-follow-stop-${key}`)?.value, 10) || 0));
    const tipFollowValue = document.getElementById('tip-follow')?.value;
    const tipFollow = ['chosen', 'all', 'wait', 'both'].includes(tipFollowValue) ? tipFollowValue : 'off';
    const tipPause = document.getElementById('tip-pause')?.checked === true;
    const shadowMode = getToggleValue('shadowMode');
    const weightedStaking = false;
    
    const tc3Rollover = getToggleValue('tc3-rollover');
    const tc3TargetInput = document.getElementById('tc3-rollover-target');
    const requestedTc3Target = parseInt(tc3TargetInput?.value, 10);
    const tc3RolloverTarget = Number.isNaN(requestedTc3Target)
        ? 3
        : Math.min(10, Math.max(2, requestedTc3Target));
    if (tc3TargetInput) tc3TargetInput.value = String(tc3RolloverTarget);
    const bet49ProfitMode = Bet49Staking.mode(document.getElementById('bet49-profit-mode')?.value);
    const accumulatingProfit = Object.fromEntries(['betzero','rainbow','hilo'].map(key => [key, document.getElementById(`accumulating-${key}`).checked]));
    const tc1ProfitMode = TC1Staking.mode(document.getElementById('tc1-profit-mode')?.value);
    const hiloMultiplier = parseFloat(document.getElementById('hilo-multiplier')?.value) || 2.0;

    const sniperSettings = Object.fromEntries(SNIPER_MARKETS.map(market => ([market, {
        enabled: !!document.getElementById(`sniper-enabled-${market}`)?.checked,
        step: Math.min(10, Math.max(0, parseInt(document.getElementById(`sniper-step-${market}`)?.value, 10) || 0)),
        resetLosses: Math.min(50, Math.max(0, parseInt(document.getElementById(`sniper-losses-${market}`)?.value, 10) || 0))
    }])));
    const marketLabels = { betzero: 'BetZero', rainbow: 'Rainbow', hilo: 'High/Low', totalColor: 'Total Color 3-Way', totalColor2: 'Total Color 2-Way', totalColor1: 'Winning Color', unified: 'Unified' };
    const invalidSniperMarket = SNIPER_MARKETS.find(market => sniperSettings[market].enabled
        && (sniperSettings[market].step < 1 || sniperSettings[market].resetLosses < 1));
    const sniperError = document.getElementById('sniper-settings-error');
    if (invalidSniperMarket) {
        if (sniperError) {
            sniperError.textContent = `${marketLabels[invalidSniperMarket]} is enabled for Sniper Mode. Enter a target step (1–10) and reset loss count (1–50).`;
            sniperError.style.display = 'block';
        }
        btn.textContent = originalText;
        return;
    }
    if (sniperError) sniperError.style.display = 'none';
    const cbMaxLosses = parseInt(document.getElementById('cb-max-losses')?.value) || 0;
    const normalSingle = document.getElementById('rollover-play').value === 'normal';
    const rollover = {
        enabled: !!document.getElementById('btn-rollover')?.classList.contains('active'),
        baseStake: Math.min(50000, Math.max(0, parseInt(document.getElementById('stake-rollover')?.value, 10) || 0)),
        lossSteps: Math.min(20, Math.max(1, parseInt(document.getElementById('rollover-steps')?.value, 10) || 4)),
        recoveryMultiplier: Number(document.getElementById('rollover-recovery-multiplier').value),
        recoveryMode: document.getElementById('rollover-recovery-mode')?.value || 'multiplier',
        // Playing normally is a run of one draw.
        windowMode: normalSingle ? 'manual' : document.getElementById('rollover-window-mode').value,
        logic: document.getElementById('rollover-logic').value,
        manualDraws: normalSingle ? 1 : Number(document.getElementById('rollover-manual-draws').value),
        gapLosses: Math.min(100, Math.max(1, parseInt(document.getElementById('rollover-gap-level')?.value, 10) || 1))
    };
    if (rollover.enabled && rollover.baseStake < 1) {
        btn.textContent = originalText;
        alert('Enter a base stake for BetZero Single, or turn it off.');
        return;
    }

    const payload = { 
        stakes, gameSteps, takeProfit, stopLoss, dailyLossLimit, enabledGames: currentGames,
        telegramChatId, flatBetting, sniperSettings, cbMaxLosses,
        unifiedMode, bzRbRollover, hiloRollover, cbCooldown, hiloMultiplier, tc1ProfitMode, bet49ProfitMode, accumulatingProfit, tc3Rollover, tc3RolloverTarget, summaryModelMarkets, summaryModelTargets, optimizerGate, optimizerLossPlay, tipFollow, tipPause, winFollow, lossFollow, logicFilter, logicFilterV: 4, logicPlay, logicTest, bet49Test, strategyFilters,
        shadowMode, weightedStaking, followBestLuck, rollover, gapEntry, manualSave: true
    };

    chrome.storage.sync.set(payload, async () => {
        const feedback = document.getElementById('save-feedback');
        const setFeedback = (message, success) => {
            if (!feedback) return;
            feedback.textContent = message;
            feedback.style.color = success ? 'var(--accent-green)' : 'var(--accent-red)';
            feedback.style.display = 'block';
        };
        const storageError = chrome.runtime.lastError;
        if (storageError) {
            btn.textContent = 'Save failed';
            setFeedback(`Could not save settings in Chrome: ${storageError.message}`, false);
            setTimeout(() => { btn.textContent = originalText; }, 2500);
            return;
        }

        try {
            const response = await extensionFetch(`${SERVER_URL}/config?clientId=${CLIENT_ID}`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok || result.ok !== true) {
                throw new Error(result.error || `HTTP ${response.status}`);
            }
            setUnsaved(false);
            // An older bot ignores Logics to Play and would bet every logic, so say so.
            if (Balls49Logics.limits(logicFilter) && result.logicFilter === undefined) {
                setFeedback('Saved, but the bot is not updated yet and ignores Logics to Play: it will bet on every logic. Stop automation until the server is updated.', false);
                btn.textContent = originalText;
                return;
            }
            // An older bot ignores the chosen logics and would bet the live predictions.
            const olderBot = { betzero: result.logicTest || '', bet49: result.bet49Test === true ? 'FAST_FOUR' : '' };
            if (!Balls49Logics.samePlays(logicPlay, result.logicPlay || olderBot) || (rollover.enabled && rollover.logic && result.rolloverLogic !== rollover.logic)) {
                setFeedback('Saved, but the bot is not updated yet and ignores the logic you chose: it will bet the live prediction. Stop automation until the server is updated.', false);
                btn.textContent = originalText;
                return;
            }
            // An older bot does not know PLAY and WAIT tips together, and turns the tip choice off.
            if (tipFollow === 'both' && result.tipFollow !== 'both') {
                setFeedback('Saved, but the bot is not updated yet and does not know PLAY and WAIT tips together. Stop automation until the server is updated.', false);
                btn.textContent = originalText;
                return;
            }
            // An older bot ignores the pause and would keep betting through the losses.
            if (tipPause && tipFollow !== 'off' && result.tipPause !== true) {
                setFeedback('Saved, but the bot is not updated yet and ignores Pause at the usual losses: it will keep betting. Stop automation until the server is updated.', false);
                btn.textContent = originalText;
                return;
            }
            // An older bot ignores Follow wins or Follow losses and would bet every draw.
            const ignored = [['Follow wins', winFollow, result.winFollow], ['Follow losses', lossFollow, result.lossFollow]]
                .find(([, sent, kept]) => Object.entries(sent).some(([key, v]) => v.on && kept?.[key]?.on !== true));
            if (ignored) {
                setFeedback(`Saved, but the bot is not updated yet and ignores ${ignored[0]}: it will bet without waiting. Stop automation until the server is updated.`, false);
                btn.textContent = originalText;
                return;
            }
            // Extension 3.6's bot follows losses but does not stop again after more of them.
            if (Object.entries(lossFollow).some(([key, v]) => v.on && v.stop > 0 && result.lossFollow?.[key]?.stop !== v.stop)) {
                setFeedback('Saved, but the bot is not updated yet and ignores Stop after more losses: it will keep betting until it wins. Stop automation until the server is updated.', false);
                btn.textContent = originalText;
                return;
            }
            setFeedback('Saved. The bot is using these settings.', true);
        } catch (error) {
            btn.textContent = 'Bot sync failed';
            const detail = error instanceof TypeError
                ? 'The bot could not be reached. Make sure it is running, then save again.'
                : `The bot rejected the settings: ${error.message}`;
            setFeedback(`Settings are saved in Chrome, but not applied by the bot. ${detail}`, false);
            setTimeout(() => { btn.textContent = originalText; }, 2500);
            return;
        }
        
        setTimeout(() => { btn.textContent = 'Saved'; setTimeout(() => btn.textContent = originalText, 1200); }, 400);
    });
});

function wipeOverlayOnLauncherTab() {
    chrome.tabs.query({ active: true, currentWindow: true }, function(tabs) {
        const activeLauncher = tabs.find(tab => tab && tab.url && tab.url.includes('logigames.bet9ja.com/Games/Launcher'));
        if (activeLauncher && activeLauncher.id) {
            chrome.tabs.sendMessage(activeLauncher.id, { type: 'WIPE_OVERLAY' });
            return;
        }

        chrome.tabs.query({ currentWindow: true }, function(allTabs) {
            const launcherTab = allTabs.find(tab => tab && tab.url && tab.url.includes('logigames.bet9ja.com/Games/Launcher'));
            if (launcherTab && launcherTab.id) {
                chrome.tabs.sendMessage(launcherTab.id, { type: 'WIPE_OVERLAY' });
            }
        });
    });
}

document.getElementById('reset-btn')?.addEventListener('click', async () => {
    if (!LICENSE_KEY) return;
    const btn = document.getElementById('reset-btn');
    btn.textContent = 'Clearing...'; btn.disabled = true;
    try {
        const res = await extensionFetch(`${SERVER_URL}/reset?clientId=${CLIENT_ID}`, { method: 'POST' });
        if (res.ok) {
            // Wipe runtime state only; retain the user's saved setup and form values.
            await chrome.storage.sync.set({ running: false });
            setToggleBtn(false);
            const feedback = document.getElementById('save-feedback');
            if (feedback) {
                feedback.textContent = 'Session cleared and automation stopped. Your saved setup is unchanged.';
                feedback.style.color = 'var(--accent-green)';
                feedback.style.display = 'block';
            }
            btn.textContent = 'Cleared';
            setTimeout(() => { btn.textContent = 'Clear session'; btn.disabled = false; }, 1500);
            loadStats(); 
            wipeOverlayOnLauncherTab();
        } else throw new Error();
    } catch(e) {
        btn.textContent = 'Could not clear, try again';
        setTimeout(() => { btn.textContent = 'Clear session'; btn.disabled = false; }, 2000);
    }
});

function loadParameters() {
    chrome.storage.sync.get([
        'enabledGames', 'stakes', 'gameSteps', 'running', 'takeProfit', 
        'stopLoss', 'dailyLossLimit', 'soundEnabled', 'telegramChatId', 'flatBetting', 'sniperSettings', 'sniperMode',
        'sniperStep', 'sniperResetLosses', 'cbMaxLosses', 'unifiedMode', 'bzRbRollover', 'hiloRollover', 'cbCooldown', 'hiloMultiplier', 'tc1ProfitMode', 'bet49ProfitMode', 'accumulatingProfit',
        'tc3Rollover', 'tc3RolloverTarget', 'summaryModelMarkets', 'summaryModelTargets', 'optimizerGate', 'optimizerLossPlay', 'tipFollow', 'tipPause', 'winFollow', 'lossFollow', 'logicFilter', 'logicFilterV', 'logicPlay', 'logicTest', 'bet49Test', 'strategyFilters', 'shadowMode', 'weightedStaking', 'followBestLuck', 'rollover'
    ], (data) => {
        renderLogics(Balls49Logics.upgrade(data.logicFilter, data.logicFilterV), Balls49Logics.plays(data));
        if (document.getElementById('tip-follow')) document.getElementById('tip-follow').value = ['chosen', 'all', 'wait', 'both'].includes(data.tipFollow) ? data.tipFollow : 'off';
        if (document.getElementById('tip-pause')) document.getElementById('tip-pause').checked = data.tipPause === true;
        const rollover = data.rollover || {};
        document.getElementById('btn-rollover')?.classList.toggle('active', rollover.enabled === true);
        if (document.getElementById('stake-rollover')) document.getElementById('stake-rollover').value = rollover.baseStake || '';
        document.getElementById('rollover-recovery-multiplier').value = rollover.recoveryMultiplier ?? 2;
        if (document.getElementById('rollover-recovery-mode')) document.getElementById('rollover-recovery-mode').value = rollover.recoveryMode ?? 'multiplier';
        syncRolloverRecovery();
        const singleNormal = rollover.windowMode === 'manual' && Number(rollover.manualDraws) === 1;
        document.getElementById('rollover-play').value = singleNormal ? 'normal' : 'rollover';
        document.getElementById('rollover-window-mode').value = singleNormal ? 'automatic' : rollover.windowMode ?? 'automatic';
        document.getElementById('rollover-logic').value = rollover.logic || '';
        document.getElementById('rollover-manual-draws').value = singleNormal ? 10 : rollover.manualDraws ?? 10;
        if (document.getElementById('rollover-gap-level')) document.getElementById('rollover-gap-level').value = rollover.gapLosses ?? 1;
        if (document.getElementById('rollover-steps')) document.getElementById('rollover-steps').value = rollover.lossSteps ?? (rollover.maxDoublings != null ? Number(rollover.maxDoublings) + 1 : 4);
        showRolloverStatus();
        let enabledGames = data.enabledGames || { betzero: false, bet49: false, rainbow: false, totalColor: false, totalColor2: false, hilo: false };
        const stakes = data.stakes || { betzero: '', bet49: '', rainbow: '', totalColor: '', totalColor2: '', hilo: '' };
        const gameSteps = data.gameSteps || { betzero: '', bet49: '', rainbow: '', totalColor: '', totalColor2: '', hilo: '' };
        
        GAMES.forEach(g => {
            const btn = document.getElementById(`btn-${g}`);
            if (btn) btn.classList.toggle('active', !!enabledGames[g]);
        });
        
        if (document.getElementById('stake-betzero')) document.getElementById('stake-betzero').value = stakes.betzero || '';
        if (document.getElementById('stake-bet49')) document.getElementById('stake-bet49').value = stakes.bet49 || '';
        if (document.getElementById('stake-rainbow')) document.getElementById('stake-rainbow').value = stakes.rainbow || '';
        if (document.getElementById('stake-totalColor')) document.getElementById('stake-totalColor').value = stakes.totalColor || '';
        if (document.getElementById('stake-totalColor2')) document.getElementById('stake-totalColor2').value = stakes.totalColor2 || '';
        if (document.getElementById('stake-totalColor1')) document.getElementById('stake-totalColor1').value = stakes.totalColor1 || '';
        if (document.getElementById('stake-hilo')) document.getElementById('stake-hilo').value    = stakes.hilo    || '';
        
        if (document.getElementById('step-betzero')) document.getElementById('step-betzero').value = gameSteps.betzero || '';
        if (document.getElementById('step-bet49')) document.getElementById('step-bet49').value = gameSteps.bet49 || '';
        if (document.getElementById('step-rainbow')) document.getElementById('step-rainbow').value = gameSteps.rainbow || '';
        if (document.getElementById('step-totalColor')) document.getElementById('step-totalColor').value = gameSteps.totalColor || '';
        if (document.getElementById('step-totalColor2')) document.getElementById('step-totalColor2').value = gameSteps.totalColor2 || '';
        if (document.getElementById('step-totalColor1')) document.getElementById('step-totalColor1').value = gameSteps.totalColor1 || '';
        if (document.getElementById('step-hilo')) document.getElementById('step-hilo').value = gameSteps.hilo || '';
        
        if (document.getElementById('take-profit')) document.getElementById('take-profit').value   = data.takeProfit || '';
        if (document.getElementById('stop-loss')) document.getElementById('stop-loss').value     = data.stopLoss ? Math.abs(data.stopLoss) : '';
        if (document.getElementById('daily-loss-limit')) document.getElementById('daily-loss-limit').checked = data.dailyLossLimit === true; // off unless the member ticks it
        if (document.getElementById('telegram-chat-id')) document.getElementById('telegram-chat-id').value = data.telegramChatId || '';
        
        const setCheckState = (id, val) => {
            const el = document.getElementById(id) || document.getElementById(id + '-toggle');
            if (el) el.checked = !!val;
        };

        setCheckState('flat-betting', data.flatBetting);
        setCheckState('unified-mode', data.unifiedMode);
        setCheckState('bzrb-rollover', data.bzRbRollover);
        setCheckState('hilo-rollover', data.hiloRollover);
        setCheckState('follow-best-luck', data.followBestLuck);
        if (document.getElementById('cb-cooldown')) document.getElementById('cb-cooldown').value = data.cbCooldown ?? 0;

        SUMMARY_MODEL_MARKETS.forEach(({ id, key }) => {
            const select = document.getElementById(`summary-model-${id}`);
            if (select) select.value = data.summaryModelMarkets?.[key]
                ? (data.summaryModelTargets?.[key] === 'HOLD' ? 'HOLD' : 'ENTER') : 'OFF';
        });
        for (const key of ['u4', 'bet49', 'color', 'sum', 'totalColor', 'totalColor1']) {
            const box = document.getElementById(`optimizer-gate-${key}`);
            if (box) box.checked = data.optimizerGate?.[key] === true;      // off unless ticked
            const wait = document.getElementById(`optimizer-loss-${key}`);
            if (wait) wait.value = Number(data.optimizerLossPlay?.[key]) || 0;
            for (const kind of ['win', 'loss']) {
                const follow = data[`${kind}Follow`]?.[key];
                document.getElementById(`${kind}-follow-${key}`).checked = follow?.on === true;
                document.getElementById(`${kind}-follow-wins-${key}`).value = follow?.wins || 1;
                document.getElementById(`${kind}-follow-losses-${key}`).value = follow?.losses || 1;
            }
            document.getElementById(`loss-follow-stop-${key}`).value = data.lossFollow?.[key]?.stop || 0;
        }
        setCheckState('shadowMode', data.shadowMode);
        setCheckState('weightedStaking', data.weightedStaking);
        setCheckState('tc3-rollover', data.tc3Rollover);
        for (const key of ['betzero','rainbow','hilo']) document.getElementById(`accumulating-${key}`).checked = data.accumulatingProfit?.[key] === true;
        document.getElementById('bet49-profit-mode').value = Bet49Staking.mode(data.bet49ProfitMode);
        document.getElementById('tc1-profit-mode').value = TC1Staking.mode(data.tc1ProfitMode);
        if (document.getElementById('hilo-multiplier')) document.getElementById('hilo-multiplier').value = data.hiloMultiplier || '2.00';
        
        const tc3TargetInput = document.getElementById('tc3-rollover-target');
        if (tc3TargetInput) {
            const savedTarget = parseInt(data.tc3RolloverTarget, 10);
            tc3TargetInput.value = String(Number.isNaN(savedTarget) ? 3 : Math.min(10, Math.max(2, savedTarget)));
        }
        SNIPER_MARKETS.forEach(market => {
            const saved = data.sniperSettings?.[market];
            const legacy = { enabled: !!data.sniperMode, step: data.sniperStep || '', resetLosses: data.sniperResetLosses || '' };
            const settings = saved || (market === 'bet49' ? { enabled: false, step: '', resetLosses: '' } : legacy);
            const enabled = document.getElementById(`sniper-enabled-${market}`);
            const targetStep = document.getElementById(`sniper-step-${market}`);
            const resetLosses = document.getElementById(`sniper-losses-${market}`);
            if (enabled) enabled.checked = !!settings.enabled;
            if (targetStep) targetStep.value = settings.step || '';
            if (resetLosses) resetLosses.value = settings.resetLosses || '';
        });
        if (document.getElementById('cb-max-losses')) document.getElementById('cb-max-losses').value = data.cbMaxLosses || '';

        setToggleBtn(!!data.running);
        setSoundBtn(!!data.soundEnabled);
        setUnsaved(false); refreshLayout();
    });
}

function setToggleBtn(isRunning) {
    const btn = document.getElementById('toggle-btn');
    const badge = document.getElementById('header-status');
    if (!btn || !badge) return;
    if (isRunning) { 
        btn.textContent = 'Stop'; btn.className = 'master-btn';
        badge.textContent = 'Running'; badge.className = 'status-badge';
    } else { 
        btn.textContent = 'Start'; btn.className = 'master-btn stopped';
        badge.textContent = 'Stopped'; badge.className = 'status-badge stopped';
    }
}

function setSoundBtn(enabled) {
    const btn = document.getElementById('sound-btn');
    if (!btn) return;
    btn.textContent = enabled ? 'On' : 'Off';
    btn.setAttribute('aria-pressed', String(enabled));
}

async function loadStats() {
    if (!CLIENT_ID || !LICENSE_KEY) return;
    try {
        const res = await extensionFetch(`${SERVER_URL}/stats?clientId=${CLIENT_ID}`);
        if (!res.ok) throw new Error();
        const s = await res.json();
        
        if (s.currentStep) {
            for (const { id, key } of CARD_GAMES) document.getElementById(`stats-step-${id}`).textContent = s.currentStep[key] || 0;
        }

        const virtEl = document.getElementById('stats-virtual-balance');
        if (virtEl) {
            const v = s.virtualBalance || 0;
            virtEl.textContent = `₦${Math.round(v).toLocaleString()}`;
        }
        const liveEl = document.getElementById('stats-live-balance');
        if (liveEl) {
            const l = s.liveAccountBalance || 0;
            liveEl.textContent = `₦${Math.round(l).toLocaleString()}`;
        }
    } catch(e) {}
}

initializePopup();

// BZ Single Rollover: the bot's current phase and next window, shown under its settings.
async function showRolloverStatus() {
    const line = document.getElementById('rollover-status');
    if (!line) return;
    try {
        const response = await extensionFetch(`${SERVER_URL}/stats?clientId=${CLIENT_ID}&dashboard=1`);
        if (!response.ok) return;
        const r = (await response.json()).control?.rollover;
        if (!r) return;
        const normal = r.settings.windowMode === 'manual' && r.settings.manualDraws === 1;
        const windowText = normal ? 'playing normally' : r.run ? `draw ${Math.min(r.run.played + 1, r.run.length)} of ${r.run.length}` : r.estimate ? `next window ${r.estimate.length} draws (BetZero Single average gap ${r.estimate.mode === 'manual' ? 'manual draw count' : r.estimate.average.toFixed(1)})` : 'needs two BetZero Single gaps';
        const nextText = !r.run && r.phase !== 'PAUSED' && r.nextStartStake ? ` · next start ₦${Number(r.nextStartStake).toLocaleString()}` : '';
        line.textContent = r.settings.enabled ? `${r.reason} · ${windowText}${nextText} · profit ₦${Number(r.profit || 0).toLocaleString()}` : `Off · ${windowText}`;
    } catch { /* status is optional */ }
}

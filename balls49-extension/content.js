console.log("[Balls49] Direct-Access Engine Initialized - SaaS Edition");

let SELECTED_GAME = 'hilo'; 
let IS_UNIFIED_MODE = false;
let CURRENT_STAKES = { betzero: 500, bet49: 500, rainbow: 500, hilo: 500, totalColor: 500, totalColor2: 500 };
let isBettingActive = false;
let websiteController = false;
let lastDashboardResetAt = 0;
let dashboardRevision = -1;
let currentPlacementReport = null;
let lastExecutionReceipt = null;
let lastExecutedDrawId = null;          
let betBalanceUnconfirmed = false;
// True after a bet whose live balance change did not show in time; cleared when one does.
let liveBalanceLagging = false;
let placementFailureReason = '';
// True when a selection of the current draw was skipped only because betting closed.
let placementWindowClosed = false;
let pendingExecutionReceipt = null;
let receiptRetryAt = 0;
let executionNotice = '';

// Retry only delivery of an immutable execution receipt, never the bet itself.
async function deliverExecutionReceipt(receipt) {
    pendingExecutionReceipt = receipt;
    try {
        const response = await extensionFetch(`${SERVER_URL}/ack?clientId=${CLIENT_ID}`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(receipt)
        });
        if (!response.ok) {
            const error = new Error(`Receipt rejected (HTTP ${response.status})`);
            error.status = response.status;
            error.permanent = response.status >= 400 && response.status < 500 && response.status !== 429;
            throw error;
        }
        const result = await response.json();
        if (!result.ok) throw new Error('Receipt was not acknowledged');
        pendingExecutionReceipt = null;
        receiptRetryAt = 0;
        executionNotice = receipt.executionReport?.windowClosed
            ? `Draw #${receipt.drawId}: betting closed before every selection was placed. Only the placed selections are counted. Continuing with the next draw.`
            : receipt.status === 'FAILED'
            ? `${placementFailureReason || 'Placement could not be confirmed'}. Check the bet slip before restarting.`
            : '';
        return true;
    } catch (error) {
        // The server cancels a draw when its betting window is about to close.
        // If nothing was submitted for that draw there is nothing to account
        // for, so skip the draw and keep listening instead of halting.
        const report = receipt.executionReport;
        const nothingSubmitted = receipt.status === 'FAILED' && !betBalanceUnconfirmed && report
            && !report.games.length && !report.bet49Numbers.length && !report.unconfirmedBet49.length
            && !report.colorSelections.totalColor.length && !report.colorSelections.totalColor2.length;
        if (error.permanent && nothingSubmitted) {
            pendingExecutionReceipt = null;
            receiptRetryAt = 0;
            executionNotice = `Draw #${receipt.drawId} skipped: ${placementFailureReason || 'the betting window closed'}. No bet was submitted. Waiting for the next draw.`;
            setOverlayDecisionReason(executionNotice);
            console.warn('[Balls49] Draw skipped, nothing submitted:', error.message);
            return true;
        }
        // The server no longer holds this draw (HTTP 409), so resending the report
        // can never succeed. Carry on with the next draw instead of freezing here.
        if (error.permanent && error.status === 409) {
            pendingExecutionReceipt = null;
            receiptRetryAt = 0;
            executionNotice = `Draw #${receipt.drawId}: the bet report arrived after the server closed the draw, so this draw is not counted in the virtual balance. Continuing with the next draw.`;
            setOverlayDecisionReason(executionNotice);
            console.warn('[Balls49] Late execution report dropped:', error.message);
            return true;
        }
        receiptRetryAt = error.permanent ? Infinity : Date.now() + 5000;
        executionNotice = error.permanent
            ? `Execution report rejected for draw #${receipt.drawId}. Check the bet slip and connection settings before restarting. ${error.message}`
            : `Waiting to confirm the execution report for draw #${receipt.drawId}. No new bets will be placed. ${error.message}`;
        setOverlayDecisionReason(executionNotice);
        console.warn('[Balls49] Execution receipt pending:', error.message);
        return false;
    }
}
let SOUND_ENABLED = true;
let CLIENT_ID = ""; 
let LICENSE_KEY = ""; 
const EXECUTION_CLIENT_TOKEN = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');

const SERVER_URL = "http://localhost:3001";

let lastWins = 0;
let lastLosses = 0;
let maxWinStreak = parseInt(localStorage.getItem('b49_maxWinStreak') || '0');
let maxLossStreak = parseInt(localStorage.getItem('b49_maxLossStreak') || '0');
let currentWinStreak = parseInt(localStorage.getItem('b49_currWinStreak') || '0');
let currentLossStreak = parseInt(localStorage.getItem('b49_currLossStreak') || '0');

const RUNTIME_START_KEY = 'b49_runtime_start_ms';
const OVERLAY_POS_KEY = 'b49-live-pos';
let runtimeClockInterval = null;

function resetRuntimeClock() {
    chrome.storage.local.remove(RUNTIME_START_KEY, () => {
        updateOverlayRuntime();
    });
}

function formatRuntimeSeconds(totalSeconds) {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function updateOverlayRuntime() {
    const runtimeEl = document.getElementById('overlayRuntime');
    if (!runtimeEl) return;

    chrome.storage.local.get(RUNTIME_START_KEY, (result) => {
        const startMs = parseInt(result[RUNTIME_START_KEY] || '0', 10);
        if (!startMs) {
            runtimeEl.innerText = '00:00:00';
            return;
        }

        const elapsedSeconds = Math.max(0, Math.floor((Date.now() - startMs) / 1000));
        runtimeEl.innerText = formatRuntimeSeconds(elapsedSeconds);
    });
}

function startRuntimeClock() {
    updateOverlayRuntime();
    if (!runtimeClockInterval) {
        runtimeClockInterval = setInterval(updateOverlayRuntime, 1000);
    }
}

function startRuntimeOnFirstBet() {
    chrome.storage.local.get(RUNTIME_START_KEY, (result) => {
        if (!result[RUNTIME_START_KEY]) {
            chrome.storage.local.set({ [RUNTIME_START_KEY]: Date.now().toString() }, () => updateOverlayRuntime());
        } else {
            updateOverlayRuntime();
        }
    });
}

const XPATHS = {
    TAB_BETZERO: "/html/body/div[1]/div/div/div/main/div[2]/div[1]/a[6]",
    TAB_RAINBOW: "/html/body/div[1]/div/div/div/main/div[2]/div[1]/a[4]",
    TAB_HILO:    "/html/body/div[1]/div/div/div/main/div[2]/div[1]/a[2]",
    CLEAR_BTN:   "/html/body/div[1]/div/div/div/main/div[2]/div[2]/div[1]/div[2]/div[2]/div[2]/div/div",
    STAKE_INPUT: "/html/body/div[1]/div/div/div/main/div[2]/div[2]/div[3]/div/div[2]/div[1]/div[1]/input",
    GRID_PREFIX: "/html/body/div[1]/div/div/div/main/div[2]/div[2]/div[1]/div[1]/div[2]/div"
};

function getTabByText(keyword) {
    const tabs = Array.from(document.querySelectorAll('a, button, .tab'));
    return tabs.find(el => (el.innerText || el.textContent || '').toLowerCase().includes(keyword.toLowerCase())) || null;
}

function getMarketButton(containerSelector, textKeyword) {
    const buttons = Array.from(document.querySelectorAll(containerSelector || 'button, div, a'));
    return buttons.find(el => (el.innerText || el.textContent || '').toLowerCase().includes(textKeyword.toLowerCase())) || null;
}

function getLiveAccountBalance() {
    try {
        const balanceEl = document.querySelector('.rs-menu__balance-value span') || 
                          document.querySelector('.rs-menu__balance-value');

        if (balanceEl) {
            const rawText = balanceEl.innerText || balanceEl.textContent;
            const cleanedNum = rawText.replace(/[^0-9.]/g, '');
            const parsedBalance = parseFloat(cleanedNum);
            
            return isNaN(parsedBalance) ? null : parsedBalance;
        }
    } catch (e) {
        console.error("[Balls49] Failed to read balance element from DOM:", e);
    }
    return null;
}

async function syncLiveBalanceWithServer() {
    if (!LICENSE_KEY || !CLIENT_ID) return;
    
    const liveBalance = getLiveAccountBalance();
    if (liveBalance !== null && liveBalance > 0) {
        try {
            await extensionFetch(`${SERVER_URL}/update-balance?clientId=${CLIENT_ID}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ balance: liveBalance })
            });
        } catch (e) {}
    }
}

async function initializeClient() {
    return new Promise((resolve) => {
        chrome.storage.local.get(['balls49_clientId', 'balls49_licenseKey'], (result) => {
            if (result.balls49_licenseKey) {
                LICENSE_KEY = result.balls49_licenseKey;
            }
            if (result.balls49_clientId) { 
                resolve(result.balls49_clientId); 
            } else {
                const newId = 'user_' + Math.random().toString(36).substr(2, 9);
                chrome.storage.local.set({ balls49_clientId: newId }, () => resolve(newId));
            }
        });
    });
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function getEl(path) { return document.evaluate(path, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue; }
function getBallXPath(num) { let row, index; if (num <= 12) { row = 1; index = num; } else if (num <= 24) { row = 2; index = num - 12; } else if (num <= 36) { row = 3; index = num - 24; } else { row = 4; index = num - 36; } return `${XPATHS.GRID_PREFIX}/div[${row}]/div[${index}]`; }
function safeClick(element) { if (!element) return false; if (typeof element.scrollIntoView === 'function') { element.scrollIntoView({ block: 'center', inline: 'center' }); } const events = ['mousedown', 'mouseup', 'click']; for (let eventType of events) { const ev = new MouseEvent(eventType, { view: window, bubbles: true, cancelable: true, buttons: 1 }); element.dispatchEvent(ev); } return true; }

function normalizeText(el) {
    return (el && (el.innerText || el.textContent || '') || '').trim().toLowerCase();
}

function findPlaceBetButton() {
    const selectors = [
        'a.place-bet',
        'button.place-bet',
        '.place-bet',
        '[data-action="place-bet"]',
        '[data-testid="place-bet"]',
        '[aria-label="place bet"]',
        '[aria-label="Place Bet"]',
        '[aria-label="Place bet"]',
        'button[data-action="place-bet"]',
        'button[data-testid="place-bet"]',
        'button[type="submit"]',
        'a[href="#"]'
    ];
    for (const selector of selectors) {
        const btn = document.querySelector(selector);
        if (btn) return btn;
    }

    const candidates = Array.from(document.querySelectorAll('button, a, div, span, input[type="button"]'));
    const textMatch = candidates.find(el => {
        const text = normalizeText(el);
        return /place\s*bet/i.test(text)
            || /place\s*selection/i.test(text)
            || /confirm\s*bet/i.test(text)
            || /^bet$/i.test(text)
            || /confirm/i.test(text);
    });
    return textMatch || null;
}

function isControlDisabled(el) {
    if (!el) return true;
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') return true;
    if (/(^|[\s_-])disabled([\s_-]|$)/i.test(String(el.getAttribute('class') || ''))) return true;
    const style = getComputedStyle(el);
    return style.pointerEvents === 'none' || style.visibility === 'hidden' || style.display === 'none';
}

// Short description of a control for the overlay, to diagnose failed clicks.
function describeControl(el) {
    if (!el) return ' [button: not found]';
    const style = getComputedStyle(el);
    return ` [button: ${el.tagName.toLowerCase()}.${String(el.getAttribute('class') || '').trim().replace(/\s+/g, '.').slice(0, 60)}`
        + `${el.disabled ? ' disabled' : ''} opacity ${style.opacity} pointer ${style.pointerEvents}]`;
}

// Read the site's receipt; never infer acceptance from selections in the editor.
function readBetZeroReceipt(item) {
    const detail = item.querySelector('.bets__detail');
    if (!detail?.querySelector('.bets__detail-heading--img.bet-zero-b')) return null;
    const fields = {};
    for (const row of detail.querySelectorAll('tr')) {
        const cells = row.querySelectorAll('td');
        if (cells.length === 2) fields[cells[0].textContent.trim().replace(/:$/, '')] = cells[1];
    }
    const value = label => fields[label]?.textContent.trim() || '';
    const numbers = Array.from(fields.Details?.querySelectorAll('.balls span') || [], el => Number(el.textContent.trim()));
    const stakeText = value('Stake').replace(/,/g, '');
    return { id: value('Bet ID'), drawId: value('Draw ID'), status: value('Status'),
        stake: /^\d+(?:\.\d+)?$/.test(stakeText) ? Number(stakeText) : NaN, numbers };
}

// Any game's receipt in the Bets list: Bet ID, Draw ID, Status and Stake.
function readBetReceipt(item) {
    const detail = item.querySelector('.bets__detail');
    if (!detail) return null;
    const fields = {};
    for (const row of detail.querySelectorAll('tr')) {
        const cells = row.querySelectorAll('td');
        if (cells.length === 2) fields[cells[0].textContent.trim().replace(/:$/, '')] = cells[1].textContent.trim();
    }
    const stakeText = String(fields.Stake || '').replace(/,/g, '');
    return { id: fields['Bet ID'] || '', drawId: fields['Draw ID'] || '', status: fields.Status || '',
        stake: /^\d+(?:\.\d+)?$/.test(stakeText) ? Number(stakeText) : NaN };
}

// A new Pending receipt for this draw at the stake just entered: proof the click placed the bet,
// without waiting for Bet9ja's balance, which often updates late. Total Color 3-way places three
// bets in a row; waiting on the balance after each one left the last two for the final seconds.
function matchingNewBetReceipt(expected, before) {
    if (before.unreadable.size) return null;
    for (const item of document.querySelectorAll('.bets__item')) {
        if (before.unreadable.has(item)) continue;
        if (!item.querySelector('.bets__detail') && !before.items.has(item)) item.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        const receipt = readBetReceipt(item);
        if (!receipt || !receipt.id || before.ids.has(receipt.id) || receipt.status !== 'Pending') continue;
        if (receipt.drawId === expected.drawId && receipt.stake === expected.stake) return receipt;
    }
    return null;
}

function matchingNewBetZeroReceipt(expected, before) {
    // React may replace old DOM nodes. Without all previous BetZero IDs, a
    // newly rendered old receipt cannot safely be distinguished from a new bet.
    if (before.unreadable.size) return null;
    for (const item of document.querySelectorAll('.bets__item')) {
        // An existing item without a readable ID cannot prove a new submission.
        if (before.unreadable.has(item)) continue;
        if (!item.querySelector('.bets__detail') && !before.items.has(item)) {
            item.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        }
        const receipt = readBetZeroReceipt(item);
        if (!receipt || !receipt.id || before.ids.has(receipt.id) || receipt.status !== 'Pending') continue;
        if (receipt.drawId !== expected.drawId || receipt.stake !== expected.stake) continue;
        if (receipt.numbers.length !== expected.numbers.length || new Set(receipt.numbers).size !== receipt.numbers.length || receipt.numbers.some(n => !Number.isInteger(n) || n < 1 || n > 49)) continue;
        if (receipt.numbers.slice().sort((a, b) => a - b).join(',') === expected.numbers.slice().sort((a, b) => a - b).join(',')) return receipt;
    }
    return null;
}

async function placeBet(expectedBetZero = null) {
    if (betBalanceUnconfirmed) return false;
    // Never retry a click. Fresh authorization is required before each submission.
    try {
        let check;
        let checkStarted;
        for (let attempt = 0; attempt < 3; attempt++) {
            checkStarted = Date.now();
            try {
                check = await extensionFetch(`${SERVER_URL}/stream?clientId=${CLIENT_ID}&executionToken=${EXECUTION_CLIENT_TOKEN}&bet49Batch=1`);
                if (check.status >= 500 || check.status === 429) throw new Error(`Connection check failed (HTTP ${check.status})`);
                break;
            } catch (error) {
                if (attempt === 2) throw error;
                executionNotice = 'Reconnecting before submission. No bet has been submitted by this attempt.';
                setOverlayDecisionReason(executionNotice);
                await sleep(1000);
            }
        }
        if (!check.ok) throw new Error(`Connection check failed (HTTP ${check.status})`);
        const instruction = await check.json();
        if (instruction.action !== 'EXECUTE_BET' || String(instruction.drawId) !== String(lastExecutedDrawId))
            throw new Error('Draw changed or execution permission expired before submission');
        if (Number.isFinite(instruction.timeLeftMs) && instruction.timeLeftMs - (Date.now() - checkStarted) < 5000) {
            placementWindowClosed = true;
            throw new Error('Betting window closed before submission');
        }
        const local = await getStorage(['running']);
        if (!instruction.websiteControl && local.running !== true) throw new Error('Automation was stopped before submission');
        const beforeBal = getLiveAccountBalance();
        // Bet9ja greys out Place Bet while betting is closed. Clicking it then
        // submits nothing, so wait briefly for it to open and otherwise skip.
        let btn = findPlaceBetButton();
        const timeLeftNow = () => Number.isFinite(instruction.timeLeftMs) ? instruction.timeLeftMs - (Date.now() - checkStarted) : Infinity;
        for (let waited = 0; isControlDisabled(btn) && waited < 4000 && timeLeftNow() >= 6000; waited += 250) {
            await sleep(250);
            btn = findPlaceBetButton();
        }
        if (timeLeftNow() < (isControlDisabled(btn) ? 6000 : 5000)) {
            placementWindowClosed = true;
            throw new Error('Betting window closed before submission');
        }
        if (isControlDisabled(btn))
            throw new Error(`Place Bet control is missing or disabled${describeControl(btn)}`);

        const beforeReceipts = { ids: new Set(), items: new Set(), unreadable: new Set() };
        // Other games: note the receipts already listed, so a new one can confirm this bet.
        let expectedReceipt = null;
        if (!expectedBetZero) {
            const stake = Number(String(document.querySelector('input[type="number"]')?.value || '').replace(/,/g, ''));
            if (Number.isFinite(stake) && stake > 0) {
                expectedReceipt = { stake, drawId: String(instruction.drawId) };
                const items = Array.from(document.querySelectorAll('.bets__item'));
                const hidden = items.filter(item => !item.querySelector('.bets__detail'));
                hidden.forEach(item => item.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })));
                if (hidden.length) await sleep(150);
                for (const item of items) {
                    beforeReceipts.items.add(item);
                    const receipt = readBetReceipt(item);
                    if (receipt?.id) beforeReceipts.ids.add(receipt.id);
                    else beforeReceipts.unreadable.add(item);
                }
            }
        }
        if (expectedBetZero) {
            // BetZero takes 1-4 numbers: the main prediction places 4, the BZ Single Rollover 1.
            const count = expectedBetZero.numbers.length;
            if (count < 1 || count > 4 || new Set(expectedBetZero.numbers).size !== count || expectedBetZero.numbers.some(n => !Number.isInteger(n) || n < 1 || n > 49) || !Number.isFinite(expectedBetZero.stake) || expectedBetZero.stake <= 0)
                throw new Error('Invalid BetZero receipt expectations');
            expectedBetZero = { ...expectedBetZero, drawId: String(instruction.drawId) };
            for (const item of document.querySelectorAll('.bets__item')) {
                if (!item.querySelector('.bet-zero-b')) continue;
                beforeReceipts.items.add(item);
                if (!item.querySelector('.bets__detail')) item.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
                const receipt = readBetZeroReceipt(item);
                if (receipt?.id) beforeReceipts.ids.add(receipt.id);
                else beforeReceipts.unreadable.add(item);
            }
        }

        // Mark uncertainty BEFORE the click: exceptions must never cause a repeat bet.
        betBalanceUnconfirmed = true;
        placementFailureReason = 'Bet was submitted, but its balance confirmation is still pending';
        safeClick(btn);
        // Bet9ja is sometimes slow to show the new balance. Wait longer and ask
        // the site to refresh the balance; this only reads, it never re-submits.
        const clickedAt = Date.now();
        // While Bet9ja's live balance is running late, a short wait is enough: the
        // other markets of this draw still have to be placed before betting closes.
        const deadline = clickedAt + (liveBalanceLagging ? 6000 : 25000);
        const refreshAt = [4000, 10000, 17000];
        executionNotice = `Confirming submission for draw #${lastExecutedDrawId}. No repeat bet will be sent.`;
        setOverlayDecisionReason(executionNotice);
        while (Date.now() < deadline) {
            await sleep(500);
            if (refreshAt.length && Date.now() - clickedAt >= refreshAt[0]) {
                refreshAt.shift();
                const refreshBtn = document.querySelector('.rs-menu__balance--refresh');
                if (refreshBtn) safeClick(refreshBtn);
            }
            if ((expectedBetZero && matchingNewBetZeroReceipt(expectedBetZero, beforeReceipts))
                || (expectedReceipt && matchingNewBetReceipt(expectedReceipt, beforeReceipts))) {
                betBalanceUnconfirmed = false;
                placementFailureReason = '';
                executionNotice = '';
                return true;
            }
            const afterBal = getLiveAccountBalance();
            if (beforeBal !== null && afterBal !== null && beforeBal - afterBal >= 1) {
                liveBalanceLagging = false;
                betBalanceUnconfirmed = false;
                placementFailureReason = '';
                executionNotice = '';
                return true;
            }
        }
        // Bet9ja's live balance sometimes updates several draws late. The bet was
        // clicked once on an enabled Place Bet button, so count it as placed and
        // keep going on the virtual balance instead of stopping the automation.
        liveBalanceLagging = true;
        betBalanceUnconfirmed = false;
        placementFailureReason = '';
        executionNotice = `Draw #${lastExecutedDrawId}: bet submitted, but the live balance has not updated yet. Continuing on the virtual balance.`;
        setOverlayDecisionReason(executionNotice);
        return true;
    } catch (error) {
        placementFailureReason = betBalanceUnconfirmed
            ? 'Submission outcome is uncertain; check the bet slip'
            : error.message || 'Betting controls failed before submission';
        executionNotice = placementFailureReason;
        setOverlayDecisionReason(executionNotice);
        console.error('[Balls49] Placement interrupted:', error);
        return betBalanceUnconfirmed;
    }
}

async function runBetZero(numbers, stake) { 
    try { 
        const tab = getTabByText('betzero') || getEl(XPATHS.TAB_BETZERO); if (tab) safeClick(tab); await sleep(300); 
        const clear = getEl(XPATHS.CLEAR_BTN); if (clear) safeClick(clear); await sleep(150); 
        for (let num of numbers) { const ballEl = getEl(getBallXPath(num)); if (ballEl) safeClick(ballEl); await sleep(100); } 
        const input = document.querySelector('input[type="number"]') || getEl(XPATHS.STAKE_INPUT); if (input) { input.value = stake; input.dispatchEvent(new Event('input', { bubbles: true })); } 
        await sleep(200); return await placeBet({ numbers: numbers.map(Number), stake: Number(stake) });
    } catch (e) { placementFailureReason = e.message || 'BetZero controls failed'; console.error('[Balls49] BetZero execution error:', e); return false; } 
}

async function runBet49(number, stake) {
    const selectedNumber = Number(number);
    const bet49Tab = getTabByText('bet49') || getTabByText('bet 49');
    if (!bet49Tab) {
        setOverlayDecisionReason('Bet49 bet not placed: the Bet49 tab was not found.');
        return false;
    }
    if (!Number.isInteger(selectedNumber) || selectedNumber < 1 || selectedNumber > 49 || !Number.isFinite(Number(stake)) || Number(stake) <= 0) {
        setOverlayDecisionReason('Bet49 bet not placed: the selected number or stake is invalid.');
        return false;
    }

    safeClick(bet49Tab);
    await sleep(300);
    const clearSelection = () => {
        const clearButton = getEl(XPATHS.CLEAR_BTN);
        if (clearButton) safeClick(clearButton);
        return Boolean(clearButton);
    };

    if (!clearSelection()) {
        setOverlayDecisionReason('Bet49 bet not placed: the clear-selection control was not found.');
        return false;
    }
    await sleep(150);

    let betPlaced = false;
    try {
        const numberButton = getEl(getBallXPath(selectedNumber));
        if (!numberButton) {
            setOverlayDecisionReason(`Bet49 bet not placed: number ${selectedNumber} was not found.`);
            return false;
        }
        safeClick(numberButton);
        await sleep(150);

        const stakeInput = document.querySelector('input[type="number"]') || getEl(XPATHS.STAKE_INPUT);
        if (!stakeInput) {
            setOverlayDecisionReason('Bet49 bet not placed: the stake input was not found.');
            return false;
        }
        stakeInput.value = String(Math.round(Number(stake)));
        stakeInput.dispatchEvent(new Event('input', { bubbles: true }));
        stakeInput.dispatchEvent(new Event('change', { bubbles: true }));
        await sleep(200);
        betPlaced = await placeBet();
        if (!betPlaced) setOverlayDecisionReason('Bet49 bet not placed: Bet9ja did not confirm the bet.');
        return betPlaced;
    } catch (error) {
        console.error('[Balls49] runBet49 error:', error);
        setOverlayDecisionReason(`Bet49 bet not placed: ${error.message || 'execution error'}.`);
        return false;
    } finally {
        const cleared = clearSelection();
        if (!cleared) {
            console.warn('[Balls49] Bet49 selection could not be cleared: the clear control was not found.');
            if (betPlaced) setOverlayDecisionReason('Bet49 bet placed, but the clear-selection control was not found.');
        }
    }
}

function setOverlayDecisionReason(message) {
    const reason = document.getElementById('overlayDecisionReason');
    if (reason) reason.innerText = message;
}

async function runRainbow(color, stake) { 
    try { 
        const tab = getTabByText('rainbow') || getEl(XPATHS.TAB_RAINBOW); 
        if (tab) safeClick(tab); 
        await sleep(400); 

        const targetColor = color.toLowerCase().trim();
        let colorBtn = null;
        
        const possibleBtns = document.querySelectorAll(`.rainbow__ball.${targetColor}, .g-rainbow__btn.${targetColor}`);
        for (let btn of possibleBtns) {
            if ((btn.innerText || btn.textContent || '').trim() === '2+') {
                colorBtn = btn;
                break;
            }
        }

        if (!colorBtn) {
            const allRainbowBtns = Array.from(document.querySelectorAll('.rainbow__ball, [class*="rainbow"]'));
            colorBtn = allRainbowBtns.find(el => {
                const hasColor = el.classList.contains(targetColor);
                const hasText = (el.innerText || el.textContent || '').trim() === '2+';
                return hasColor && hasText;
            });
        }

        if (colorBtn) { 
            safeClick(colorBtn); 
            await sleep(250); 
        } else {
            console.warn(`[Balls49] Rainbow "2+" button for "${color}" not found in DOM.`);
            setOverlayDecisionReason(`Rainbow bet not placed: the ${color} 2+ control was not found.`);
            return false;
        }
        
        const input = document.querySelector('input[type="number"]') || getEl(XPATHS.STAKE_INPUT); 
        if (input) { 
            input.value = stake; 
            input.dispatchEvent(new Event('input', { bubbles: true })); 
            input.dispatchEvent(new Event('change', { bubbles: true }));
        } 
        
        await sleep(300); 
        const success = await placeBet(); 
        await sleep(200); 
        
        if (colorBtn) safeClick(colorBtn); 
        return success;
    } catch (e) { 
        console.error('[Balls49] runRainbow error:', e);
        setOverlayDecisionReason(`Rainbow bet not placed: ${e.message || 'execution error'}.`);
        return false; 
    } 
}

async function runHiLo(range, stake) { 
    try { 
        const tab = getTabByText('hi/lo') || getEl(XPATHS.TAB_HILO); 
        if (tab) safeClick(tab); 
        await sleep(300); 

        const targetText = range.toUpperCase() === 'HIGH' ? 'high' : 'low';
        const button = getMarketButton('.hilo-btn', targetText) || 
                       (range.toUpperCase() === 'HIGH' ? getEl("/html/body/div[1]/div/div/div/main/div[2]/div[2]/div[1]/div[1]/div[2]/div/div/div[1]/div[1]") : getEl("/html/body/div[1]/div/div/div/main/div[2]/div[2]/div[1]/div[1]/div[2]/div/div/div[3]/div[1]"));
                       
        if (button) { safeClick(button); await sleep(150); } 
        
        const input = document.querySelector('input[type="number"]') || getEl(XPATHS.STAKE_INPUT); 
        if (input) { input.value = stake; input.dispatchEvent(new Event('input', { bubbles: true })); } 
        
        await sleep(200); 
        const success = await placeBet(); 
        await sleep(200); 
        if (button) safeClick(button); 
        return success;
    } catch (e) { return false; } 
}

async function runTotalColor(topColors, stake) {
    try {
        if (!Array.isArray(topColors)) return false;
        const targets = topColors.map(color => String(color).toLowerCase());
        // Older bot payloads carry only two colors and implicitly include DRAW.
        if (targets.length === 2 && targets.every(color => ['red', 'blue', 'green'].includes(color))) targets.push('black');
        if (targets.length !== 3 || new Set(targets).size !== 3
            || targets.some(color => !['red', 'blue', 'green', 'black'].includes(color))) return false;
        const tabIcon = document.querySelector('.total-colour');
        if (tabIcon) { const tab = tabIcon.closest('a'); if (tab) safeClick(tab); }
        await sleep(300);

        if (targets.some(color => !document.querySelector(`.g-total__btn.${color}`))
            || !document.querySelector('input[type="number"]')) return false;
        let allSuccess = true;
        for (let colorClass of targets) {
            const btn = document.querySelector(`.g-total__btn.${colorClass}`);
            if (btn) {
                safeClick(btn); await sleep(150);
                const input = document.querySelector('input[type="number"]');
                if (!input) return false;
                input.value = stake; input.dispatchEvent(new Event('input', { bubbles: true }));
                await sleep(200);
                
                const placed = await placeBet();
                if (placed) currentPlacementReport?.colorSelections.totalColor.push(colorClass);
                if (!placed) return false;
                await sleep(200);
            } else {
                allSuccess = false;
            }
        }
        return allSuccess;
    } catch (e) { return false; }
}

async function runTotalColor2(top2Colors, stake) {
    try {
        const tabIcon = document.querySelector('.total-colour');
        if (tabIcon) { const tab = tabIcon.closest('a'); if (tab) safeClick(tab); }
        await sleep(300);

        const targets = [top2Colors[0].toLowerCase(), top2Colors[1].toLowerCase()];
        let allSuccess = true;
        for (let colorClass of targets) {
            const btn = document.querySelector(`.g-total__btn.${colorClass}`);
            if (btn) {
                safeClick(btn); await sleep(150);
                const input = document.querySelector('input[type="number"]');
                if (input) { input.value = stake; input.dispatchEvent(new Event('input', { bubbles: true })); }
                await sleep(200);
                
                const placed = await placeBet();
                if (placed) currentPlacementReport?.colorSelections.totalColor2.push(colorClass);
                if (!placed) return false;
                await sleep(200); 
            }
        }
        return allSuccess;
    } catch (e) { return false; }
}

async function runTotalColor1(top1Colors, stake) {
    try {
        if (!Array.isArray(top1Colors) || top1Colors.length !== 1
            || !['red', 'blue', 'green', 'black'].includes(top1Colors[0])
            || !Number.isFinite(stake) || stake <= 0) return false;
        const tabIcon = document.querySelector('.total-colour');
        if (tabIcon) { const tab = tabIcon.closest('a'); if (tab) safeClick(tab); }
        await sleep(300);

        const selector = `.g-total__btn.${top1Colors[0]}`;
        const btn = document.querySelector(selector);
        const input = document.querySelector('input[type="number"]');
        if (!btn || !input) return false;

        safeClick(btn);
        try {
            await sleep(150);
            input.value = stake;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            await sleep(200);
            return await placeBet();
        } finally {
            // Toggle the color off before the next market or draw is processed.
            // Fetch it again because submitting the bet can replace the DOM node.
            try {
                await sleep(200);
                const selectedButton = document.querySelector(selector);
                if (selectedButton) safeClick(selectedButton);
                else console.warn('[Balls49] Winning Color selection could not be cleared: color button missing.');
            } catch (error) {
                // Cleanup failure must not turn a submitted bet into a retry.
                console.warn('[Balls49] Winning Color selection cleanup failed:', error);
            }
        }
    } catch (e) { return false; }
}

function injectLiveOverlay() {
    if (document.getElementById('balls49-overlay-root')) return;

    const style = document.createElement('style');
    style.innerHTML = `
        @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500;700&display=swap');

        #balls49-overlay-root {
            position: fixed;
            top: 20px;
            right: 20px;
            left: auto;
            z-index: 999999;
            font-family: 'Inter', system-ui, -apple-system, sans-serif;
            font-size: 12px;
            color: #f4f4f5;
            user-select: none;
        }

        .b49-panel {
            width: 310px;
            background: rgba(15, 15, 18, 0.62);
            backdrop-filter: blur(12px);
            -webkit-backdrop-filter: blur(12px);
            border: 1px solid rgba(255, 255, 255, 0.08);
            border-radius: 14px;
            box-shadow: 0 20px 40px rgba(0, 0, 0, 0.6), 0 0 0 1px rgba(255, 255, 255, 0.05);
            overflow: auto;
            transition: opacity 0.25s cubic-bezier(0.16, 1, 0.3, 1);
            resize: both;
            min-width: 150px;
            min-height: 80px;
            box-sizing: border-box;
            container-type: inline-size;
            container-name: b49-overlay;
        }

        #balls49-overlay-root .b49-panel {
            scrollbar-width: thin;
            scrollbar-color: #52525b #111114;
            color-scheme: dark;
        }

        #balls49-overlay-root .b49-panel::-webkit-scrollbar {
            width: 6px;
            height: 6px;
        }

        #balls49-overlay-root .b49-panel::-webkit-scrollbar-track,
        #balls49-overlay-root .b49-panel::-webkit-scrollbar-corner,
        #balls49-overlay-root .b49-panel::-webkit-resizer {
            background: #111114;
        }

        #balls49-overlay-root .b49-panel::-webkit-scrollbar-thumb {
            background: #52525b;
            border-radius: 8px;
        }

        #balls49-overlay-root .b49-panel::-webkit-scrollbar-thumb:hover {
            background: #71717a;
        }

        .b49-header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 12px 14px;
            background: rgba(255, 255, 255, 0.02);
            border-bottom: 1px solid rgba(255, 255, 255, 0.06);
            cursor: move;
            touch-action: none;
        }

        .b49-title {
            display: flex;
            align-items: center;
            gap: 8px;
            font-weight: 700;
            font-size: 11px;
            letter-spacing: 0.8px;
            text-transform: uppercase;
            color: #e4e4e7;
        }

        .b49-logo-icon {
            width: 8px;
            height: 8px;
            border-radius: 50%;
            background: #10b981;
            box-shadow: 0 0 10px #10b981;
            animation: b49-pulse 2s infinite;
        }

        @keyframes b49-pulse {
            0% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.7); }
            70% { box-shadow: 0 0 0 8px rgba(16, 185, 129, 0); }
            100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
        }

        .b49-controls { display: flex; gap: 6px; }
        
        .b49-btn-icon {
            background: rgba(255, 255, 255, 0.05);
            border: 1px solid rgba(255, 255, 255, 0.08);
            color: #a1a1aa;
            width: 22px; height: 22px;
            border-radius: 6px;
            display: flex; align-items: center; justify-content: center;
            cursor: pointer; font-size: 11px; transition: all 0.15s;
        }
        .b49-btn-icon:hover { background: rgba(255, 255, 255, 0.15); color: #fff; }

        .b49-body { padding: 14px; display: flex; flex-direction: column; gap: 12px; }

        .b49-directive-card {
            background: linear-gradient(135deg, rgba(251, 191, 36, 0.12) 0%, rgba(20, 20, 22, 0.4) 100%);
            border: 1px solid rgba(251, 191, 36, 0.25);
            border-radius: 10px; padding: 10px 12px;
        }
        .b49-dir-label {
            font-size: 9px; font-weight: 700; color: #fbbf24;
            letter-spacing: 0.8px; text-transform: uppercase; margin-bottom: 4px;
        }
        .b49-dir-val {
            font-size: 13px; font-weight: 700; color: #ffffff;
            display: flex; align-items: center; justify-content: space-between;
        }
        .b49-badge-action {
            background: #10b981; color: #000; font-size: 9px; font-weight: 800;
            padding: 3px 8px; border-radius: 4px; letter-spacing: 0.5px;
        }
        /* Rule tag: purple = least/fewest, orange = most/majority, grey = follows the last draw. */
        .b49-rule-line { display: flex; align-items: center; gap: 6px; margin-top: 6px; font-size: 10px; color: #a1a1aa; }
        .b49-rule-line[hidden] { display: none; }
        .b49-rule-tag {
            --tag: #a78bfa; position: relative; display: inline-flex; align-items: center; gap: 5px;
            padding: 2px 8px; border: 1px solid color-mix(in srgb, var(--tag) 60%, transparent); border-radius: 999px;
            background: color-mix(in srgb, var(--tag) 16%, transparent); color: var(--tag);
            font-size: 10px; font-weight: 700; cursor: help; outline: none;
        }
        .b49-rule-tag::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: var(--tag); }
        .b49-rule-tag.is-most { --tag: #fb923c; }
        .b49-rule-tag.is-last { --tag: #cbd5e1; }
        .b49-rule-tag.is-fast { --tag: #f472b6; }
        .b49-rule-tag.is-slow { --tag: #d6a77a; }
        .b49-rule-tag::after {
            content: attr(data-tip); position: absolute; left: 0; top: calc(100% + 6px); z-index: 5;
            width: max-content; max-width: 180px; padding: 5px 8px; border-radius: 6px;
            background: #000; color: #fff; font-size: 10px; font-weight: 600; white-space: pre-line;
            box-shadow: 0 6px 16px rgba(0, 0, 0, 0.5); opacity: 0; visibility: hidden; transition: opacity .15s;
        }
        .b49-rule-tag:hover::after, .b49-rule-tag:focus-visible::after { opacity: 1; visibility: visible; }
        .b49-rule-tag:focus-visible { box-shadow: 0 0 0 2px var(--tag); }

        .b49-decision-reason {
            background: rgba(255, 255, 255, 0.03);
            border: 1px solid rgba(255, 255, 255, 0.06);
            border-radius: 8px;
            padding: 9px 10px;
            color: #d4d4d8;
            font-size: 10px;
            line-height: 1.45;
        }
        .b49-decision-label {
            color: #fbbf24;
            font-size: 8px;
            font-weight: 700;
            letter-spacing: .8px;
            text-transform: uppercase;
            margin-bottom: 4px;
        }

        .b49-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
        .b49-metric-box {
            background: rgba(255, 255, 255, 0.03);
            border: 1px solid rgba(255, 255, 255, 0.05);
            border-radius: 8px; padding: 8px 10px;
        }
        .b49-metric-label {
            font-size: 9px; color: #71717a; text-transform: uppercase;
            font-weight: 600; margin-bottom: 2px;
        }
        .b49-metric-val {
            font-size: 14px; font-weight: 700; font-family: 'JetBrains Mono', monospace; color: #fafafa;
        }

        .text-green { color: #10b981 !important; }
        .text-red { color: #ef4444 !important; }

        .b49-footer {
            background: rgba(0, 0, 0, 0.2); border-top: 1px solid rgba(255, 255, 255, 0.04);
            padding: 8px 14px; font-size: 10px; color: #71717a;
            display: flex; justify-content: space-between; align-items: center;
        }

        #balls49-overlay-root .b49-header {
            position: sticky;
            top: 0;
            z-index: 2;
            background: #141419;
            gap: 6px;
        }
        #balls49-overlay-root .b49-controls { flex-shrink: 0; }
        #balls49-overlay-root .b49-metric-box { min-width: 0; overflow-wrap: anywhere; }
        #balls49-overlay-root .b49-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
        @container b49-overlay (max-width: 240px) {
            #balls49-overlay-root .b49-header { padding: 8px; }
            #balls49-overlay-root .b49-title { gap: 5px; font-size: 10px; }
            #balls49-overlay-root .b49-title > span:last-child { display: none; }
            #balls49-overlay-root .b49-title::after { content: 'B49'; }
            #balls49-overlay-root .b49-body { padding: 7px; gap: 7px; }
            #balls49-overlay-root .b49-directive-card { padding: 8px; }
            #balls49-overlay-root .b49-dir-val { flex-wrap: wrap; gap: 5px; font-size: 12px; }
            #balls49-overlay-root .b49-grid { grid-template-columns: minmax(0, 1fr); gap: 6px; }
            #balls49-overlay-root .b49-grid > .b49-metric-box { grid-column: 1 !important; }
            #balls49-overlay-root .b49-footer { flex-wrap: wrap; gap: 4px; padding: 8px; }
        }

        .b49-minimized .b49-body, .b49-minimized .b49-footer { display: none; }
    `;
    document.head.appendChild(style);

    const overlayRoot = document.createElement('div');
    overlayRoot.id = 'balls49-overlay-root';
    let positionInteracted = false;
    
    // Use extension storage for the saved overlay position instead of page storage.
    // That avoids dragging the overlay back to an old coordinate on a different page context.
    const defaultPos = { top: '20px', right: '20px', left: 'auto', bottom: 'auto' };
    overlayRoot.style.top = defaultPos.top;
    overlayRoot.style.right = defaultPos.right;
    overlayRoot.style.left = defaultPos.left;
    overlayRoot.style.bottom = defaultPos.bottom;

    chrome.storage.local.get(OVERLAY_POS_KEY, (result) => {
        if (positionInteracted) return;
        const raw = result?.[OVERLAY_POS_KEY];
        if (!raw) return;

        try {
            const savedPos = JSON.parse(raw);
            if (savedPos && savedPos.top && savedPos.left) {
                overlayRoot.style.top = savedPos.top;
                overlayRoot.style.left = savedPos.left;
                overlayRoot.style.right = 'auto';
                overlayRoot.style.bottom = 'auto';
            }
        } catch (e) {
            chrome.storage.local.remove(OVERLAY_POS_KEY);
        }
    });

    overlayRoot.innerHTML = `
        <div class="b49-panel" id="b49Panel">
            <div class="b49-header" id="b49Header">
                <div class="b49-title">
                    <span class="b49-logo-icon" id="b49StatusDot"></span>
                    <span>Quant Telemetry</span>
                </div>
                <div class="b49-controls">
                    <button class="b49-btn-icon" id="b49ResetRuntimeBtn" title="Reset runtime">⟳</button>
                    <button class="b49-btn-icon" id="b49ToggleBtn" title="Minimize">—</button>
                </div>
            </div>

            <div class="b49-body">
                <div class="b49-directive-card">
                    <div class="b49-dir-label" id="overlayDirectiveLabel">Current Market</div>
                    <div class="b49-dir-val">
                        <span id="overlayTarget">WAITING FOR DATA...</span>
                        <span class="b49-badge-action" id="overlayActionBadge">HOLD</span>
                    </div>
                    <div class="b49-rule-line" id="overlayRuleLine" hidden>Rule <span class="b49-rule-tag" id="overlayRuleTag" tabindex="0" data-tip=""></span></div>
                </div>

                <div class="b49-decision-reason">
                    <div class="b49-decision-label">Decision reason</div>
                    <div id="overlayDecisionReason">Waiting for the next draw decision.</div>
                </div>
                <div class="b49-decision-reason" id="overlaySuggestionRisk" role="status" hidden></div>

                <div class="b49-grid">
                    <div class="b49-metric-box">
                        <div class="b49-metric-label">Live Balance</div>
                        <div class="b49-metric-val text-green" id="overlayLiveBalance">₦0</div>
                    </div>
                    <div class="b49-metric-box">
                        <div class="b49-metric-label">Virtual Balance</div>
                        <div class="b49-metric-val text-green" id="overlayVirtualBalance">₦0</div>
                    </div>
                    <div class="b49-metric-box">
                        <div class="b49-metric-label">Session P/L</div>
                        <div class="b49-metric-val text-green" id="overlayNetPl">+0.00</div>
                    </div>
                    <div class="b49-metric-box">
                        <div class="b49-metric-label">Win Rate</div>
                        <div class="b49-metric-val" id="overlayWinRate">0.0%</div>
                    </div>
                    <div class="b49-metric-box">
                        <div class="b49-metric-label">Retry State</div>
                        <div class="b49-metric-val text-green" id="overlayRetryState">Idle</div>
                    </div>
                    <div class="b49-metric-box">
                        <div class="b49-metric-label">Current Step</div>
                        <div class="b49-metric-val" id="overlayCurrentStep">Step 1</div>
                    </div>
                    <div class="b49-metric-box">
                        <div class="b49-metric-label">Runtime</div>
                        <div class="b49-metric-val text-green" id="overlayRuntime">00:00:00</div>
                    </div>
                    <div class="b49-metric-box" style="grid-column: span 2;">
                        <div class="b49-metric-label">Total Trades</div>
                        <div class="b49-metric-val" id="overlayTotalTrades">0</div>
                    </div>
                </div>
            </div>

            <div class="b49-footer">
                <span id="overlayDrawId">Draw: #----</span>
                <span id="overlaySyncTime">Syncing...</span>
            </div>
        </div>
    `;
    document.body.appendChild(overlayRoot);
    startRuntimeClock();

    const panel = document.getElementById('b49Panel');
    const header = document.getElementById('b49Header');

    // Anchor the top-left before native resizing starts. A right-anchored
    // container moves its left edge as its width changes under the pointer.
    panel.addEventListener('pointerdown', () => {
        positionInteracted = true;
        const rect = overlayRoot.getBoundingClientRect();
        overlayRoot.style.left = `${rect.left}px`;
        overlayRoot.style.top = `${rect.top}px`;
        overlayRoot.style.right = 'auto';
        overlayRoot.style.bottom = 'auto';
    }, { capture: true });

    // --- DRAG & DROP LOGIC: pointer-friendly for mouse and touch/mobile browsers ---
    let dragStartX = 0;
    let dragStartY = 0;
    let dragStartTop = 0;
    let dragStartLeft = 0;
    let isDragging = false;

    header.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.b49-btn-icon')) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;

        e.preventDefault();
        isDragging = true;
        dragStartX = e.clientX;
        dragStartY = e.clientY;

        const rect = overlayRoot.getBoundingClientRect();
        dragStartTop = rect.top;
        dragStartLeft = rect.left;

        header.style.cursor = 'grabbing';
        header.setPointerCapture?.(e.pointerId);
    });

    document.addEventListener('pointermove', (e) => {
        if (!isDragging) return;

        e.preventDefault();
        const dx = e.clientX - dragStartX;
        const dy = e.clientY - dragStartY;

        overlayRoot.style.right = 'auto';
        overlayRoot.style.bottom = 'auto';
        overlayRoot.style.top = `${dragStartTop + dy}px`;
        overlayRoot.style.left = `${dragStartLeft + dx}px`;
    });

    document.addEventListener('pointerup', () => {
        if (!isDragging) return;

        isDragging = false;
        header.style.cursor = 'move';

        chrome.storage.local.set({ [OVERLAY_POS_KEY]: JSON.stringify({
            top: overlayRoot.style.top,
            left: overlayRoot.style.left
        }) });

        try {
            localStorage.removeItem(OVERLAY_POS_KEY);
        } catch (e) {}
    });

    // Native CSS resizing controls the outer dimensions. Keep text at its
    // normal size and let content reflow/scroll; never zoom the resize handle.

    const runtimeResetBtn = document.getElementById('b49ResetRuntimeBtn');
    runtimeResetBtn.addEventListener('click', () => {
        resetRuntimeClock();
        const badge = document.getElementById('overlayActionBadge');
        if (badge) {
            badge.innerText = 'RESET';
            badge.style.background = '#10b981';
            badge.style.color = '#000';
            setTimeout(() => {
                if (badge) {
                    badge.innerText = 'HOLD';
                    badge.style.background = '#10b981';
                    badge.style.color = '#000';
                }
            }, 800);
        }
    });

    const toggleBtn = document.getElementById('b49ToggleBtn');
    toggleBtn.addEventListener('click', () => {
        panel.classList.toggle('b49-minimized');
        toggleBtn.innerText = panel.classList.contains('b49-minimized') ? '+' : '—';
    });
}

function updateLiveOverlay(data) {
    if (!document.getElementById('balls49-overlay-root')) injectLiveOverlay();

    if (data && data.error) {
        const dot = document.getElementById('b49StatusDot');
        if (dot) {
            dot.style.background = '#f43f5e';
            dot.style.boxShadow = '0 0 10px #f43f5e';
        }
        const badge = document.getElementById('overlayActionBadge');
        if (badge) {
            badge.innerText = 'LOCKED';
            badge.style.background = '#f43f5e';
            badge.style.color = '#fff';
        }
        const reason = document.getElementById('overlayDecisionReason');
        if (reason) reason.innerText = data.message || data.error || 'Unable to read the current automation state.';
        return;
    }

    if (!data) return;

    const reasonEl = document.getElementById('overlayDecisionReason');
    if (reasonEl) reasonEl.innerText = executionNotice || data.decisionReason || 'Waiting for the next draw decision.';
    const riskEl = document.getElementById('overlaySuggestionRisk');
    const suggestion = data.automationControl?.suggestionStrategy;
    const risk = suggestion?.request?.riskWarningOnly && suggestion?.risk;
    if (riskEl) {
        riskEl.hidden = !risk;
        if (risk) {
            const money = value => `NGN ${Number(value).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
            riskEl.textContent = `${risk.warnedAt ? 'RISK WARNING: threshold reached. Automation continues. ' : 'Auto suggestion: ' }Net loss since applied ${money(risk.loss)} / warning ${money(risk.threshold)}. ${suggestion.message || ''}`;
        }
    }

    const balEl = document.getElementById('overlayLiveBalance');
    if (balEl) {
        const localBalance = getLiveAccountBalance();
        const balVal = localBalance !== null ? localBalance : data.liveAccountBalance;
        if (!Number.isFinite(balVal)) { balEl.innerText = 'Unavailable'; }
        else
        balEl.innerText = `₦${Math.round(balVal).toLocaleString()}`;
    }
    const virtEl = document.getElementById('overlayVirtualBalance');
    if (virtEl) {
        const virtVal = data.virtualBalance !== undefined ? data.virtualBalance : 0;
        virtEl.innerText = `₦${Math.round(virtVal).toLocaleString()}`;
        virtEl.className = 'b49-metric-val ' + (virtVal >= 0 ? 'text-green' : 'text-red');
    }

    if (data.wins === 0 && data.losses === 0) {
        lastWins = 0; lastLosses = 0;
        currentWinStreak = 0; currentLossStreak = 0;
        maxWinStreak = 0; maxLossStreak = 0;
    }

    if (data.wins > lastWins) {
        currentWinStreak += (data.wins - lastWins); currentLossStreak = 0;
        if (currentWinStreak > maxWinStreak) { maxWinStreak = currentWinStreak; localStorage.setItem('b49_maxWinStreak', maxWinStreak); }
        lastWins = data.wins;
    }

    if (data.losses > lastLosses) {
        currentLossStreak += (data.losses - lastLosses); currentWinStreak = 0;
        if (currentLossStreak > maxLossStreak) { maxLossStreak = currentLossStreak; localStorage.setItem('b49_maxLossStreak', maxLossStreak); }
        lastLosses = data.losses;
    }
    if (lastWins === 0 && data.wins > 0) lastWins = data.wins;
    if (lastLosses === 0 && data.losses > 0) lastLosses = data.losses;

    const isHalted = data.status && data.status.includes('Halted');
    const isCbActive = data.cbStatus && data.cbStatus.active;
    const isWarning = data.status && (data.status.includes('WAITING') || data.status.includes('CB'));

    const dot = document.getElementById('b49StatusDot');
    if (dot) {
        let color = '#10b981';
        if (isHalted) color = '#f43f5e';
        else if (isCbActive) color = '#f97316'; 
        else if (isWarning) color = '#fbbf24';
        
        dot.style.background = color;
        dot.style.boxShadow = `0 0 10px ${color}`;
    }

    const wins = data.wins || 0;
    const losses = data.losses || 0;
    const total = wins + losses;
    const winRate = total > 0 ? ((wins / total) * 100).toFixed(1) : '0.0';
    const profit = data.totalReturned || data.profit || 0;
    const betsPlaced = data.betsPlaced || total;

    const targetEl = document.getElementById('overlayTarget');
    const directiveLabel = document.getElementById('overlayDirectiveLabel');
    if (directiveLabel) directiveLabel.innerText = IS_UNIFIED_MODE ? '👑 Unified Directive' : 'Current Market';
    if (targetEl) {
        let targetText = 'WAITING...';
        if (SELECTED_GAME === 'betzero') targetText = '🎯 BetZero';
        else if (SELECTED_GAME === 'bet49') targetText = '🟠 Bet49';
        else if (SELECTED_GAME === 'rainbow') targetText = '🌈 Rainbow';
        else if (SELECTED_GAME === 'totalcolor') targetText = '🎨 Total Color 3W';
        else if (SELECTED_GAME === 'totalcolor2') targetText = '🎭 Total Color 2W';
        else if (SELECTED_GAME === 'totalcolor1') targetText = '🎭 Winning Color';
        else if (SELECTED_GAME === 'hilo') targetText = '📊 High/Low';
        // Follow best against luck: the server picks the game each draw.
        const best = data?.automationControl?.bestLuck;
        if (best) {
            const names = { betzero: 'BetZero', bet49: 'Bet49', rainbow: 'Rainbow', hilo: 'High/Low', totalColor: 'Total Color 3W', totalColor1: 'Winning Color' };
            const game = names[best.next] || names[best.last];
            targetText = `🏆 ${game ? `Best vs luck: ${game}` : 'Best vs luck: waiting'}${best.deficit > 0 ? ` · to recover ₦${Number(best.deficit).toLocaleString()}` : ''}`;
        }
        targetEl.innerText = targetText;

        // The short tag naming the rule behind this market's current pick (sent by the server as ruleTags).
        const ruleLine = document.getElementById('overlayRuleLine');
        const ruleTag = document.getElementById('overlayRuleTag');
        if (ruleLine && ruleTag) {
            const marketOf = { betzero: 'betzero', bet49: 'bet49', rainbow: 'rainbow', totalcolor: 'totalColor', totalcolor1: 'totalColor1', hilo: 'hilo' };
            const market = best ? (best.next || best.last) : marketOf[SELECTED_GAME];
            const tag = data?.ruleTags?.[market];
            ruleLine.hidden = !tag;
            if (tag) {
                ruleTag.textContent = String(tag.short || '');
                const worst = Number.isInteger(tag.worst) ? tag.worst : null;
                ruleTag.dataset.tip = `${tag.long || ''}${worst !== null ? `\nWorst losing streak: ${worst}` : ''}`;
                ruleTag.setAttribute('aria-label', `Prediction rule: ${tag.short}, ${tag.long}${worst !== null ? `, worst losing streak ${worst}` : ''}`);
                ruleTag.className = `b49-rule-tag is-${['least', 'most', 'last', 'fast', 'slow'].includes(tag.tone) ? tag.tone : 'last'}`;
            }
        }
    }

    const badge = document.getElementById('overlayActionBadge');
    if (badge) {
        if (isHalted) {
            badge.innerText = 'LOCKED';
            badge.style.background = '#f43f5e';
            badge.style.color = '#fff';
        } else if (isCbActive) {
            badge.innerText = `CB PAUSE (${data.cbStatus.remainingMin}m)`;
            badge.style.background = '#f97316';
            badge.style.color = '#fff';
        } else if (data.decisionReason && /held|skipped|waiting|no enabled|no prediction/i.test(data.decisionReason)) {
            badge.innerText = 'HOLD';
            badge.style.background = '#f59e0b';
            badge.style.color = '#000';
        } else {
            const action = (data.status && data.status.includes('Active')) ? 'ENTER' : 'HOLD';
            badge.innerText = action;
            badge.style.background = action === 'ENTER' ? '#10b981' : '#f59e0b';
            badge.style.color = '#000';
        }
    }

    const plEl = document.getElementById('overlayNetPl');
    if (plEl) {
        plEl.innerText = (profit >= 0 ? '+' : '-') + `₦${Math.abs(Math.round(profit)).toLocaleString()}`;
        plEl.className = `b49-metric-val ${profit >= 0 ? 'text-green' : 'text-red'}`;
    }

    const wrEl = document.getElementById('overlayWinRate');
    if (wrEl) wrEl.innerText = `${winRate}%`;

    const tradesEl = document.getElementById('overlayTotalTrades');
    if (tradesEl) tradesEl.innerText = betsPlaced;

    const stepEl = document.getElementById('overlayCurrentStep');
    if (stepEl && data.currentStep) {
        let currentStep = 1;
        if (SELECTED_GAME === 'betzero') currentStep = data.currentStep.u4 || 1;
        else if (SELECTED_GAME === 'bet49') currentStep = data.currentStep.bet49 || 1;
        else if (SELECTED_GAME === 'rainbow') currentStep = data.currentStep.color || 1;
        else if (SELECTED_GAME === 'totalcolor') currentStep = data.currentStep.totalColor || 1;
        else if (SELECTED_GAME === 'totalcolor2') currentStep = data.currentStep.totalColor2 || 1;
        else if (SELECTED_GAME === 'totalcolor1') currentStep = data.currentStep.totalColor1 || 1;
        else if (SELECTED_GAME === 'hilo') currentStep = data.currentStep.sum || 1;
        
        stepEl.innerText = `Step ${currentStep}`;
    }

    const retryEl = document.getElementById('overlayRetryState');
    if (retryEl) {
        if (isCbActive) {
            retryEl.innerText = data.cbStatus.mode === 'SHADOW' ? 'Shadow mode' : `CB pause (${data.cbStatus.drawsLeft} draws)`;
            retryEl.className = 'b49-metric-val text-red';
        } else if (data.retryStatus && data.retryStatus.active) {
            // The API reports a queued payload, not a scheduled retry deadline.
            const attempts = Math.max(0, Number(data.retryStatus.retries) || 0);
            retryEl.innerText = attempts > 0 ? 'Placement needs review' : 'Awaiting execution';
            retryEl.className = 'b49-metric-val text-red';
        } else {
            retryEl.innerText = 'Idle';
            retryEl.className = 'b49-metric-val text-green';
        }
    }

    updateOverlayRuntime();

    const syncEl = document.getElementById('overlaySyncTime');
    if (syncEl) syncEl.innerText = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

async function pollOverlayData() {
    if (!LICENSE_KEY) return setTimeout(pollOverlayData, 2000); 
    
    syncLiveBalanceWithServer();

    try {
        const settings = await getStorage(['enabledGames', 'unifiedMode']);
        setSelectedGameFromSettings(settings);

        const runtimeStorage = await chrome.storage.local.get(RUNTIME_START_KEY);
        const runtimeStart = Number(runtimeStorage[RUNTIME_START_KEY]) || 0;
        const statsRes = await extensionFetch(`${SERVER_URL}/stats?clientId=${CLIENT_ID}&dashboardProtocol=1&executor=${EXECUTION_CLIENT_TOKEN}&runtimeStartedAt=${runtimeStart}`);
        const stats = statsRes.ok ? await statsRes.json() : null;
        const control = stats?.automationControl;
        let resetOverlay = false;
        if (control) {
            // The site owner paused this member: show automation as stopped here too.
            if (control.ownerPaused) await chrome.storage.sync.set({ running: false });
            if (control.resetAt && control.resetAt > lastDashboardResetAt) {
                lastDashboardResetAt = control.resetAt;
                if (!control.running) {
                    resetOverlay = true;
                    await chrome.storage.sync.set({ running: false });
                }
            }
            const wasWebsite = websiteController;
            websiteController = control.controller === 'website';
            if (websiteController) {
                if (dashboardRevision !== control.revision) {
                    await chrome.storage.sync.set({ ...control.settings, running: control.running });
                    setSelectedGameFromSettings(control.settings);
                    dashboardRevision = control.revision;
                } else if (!control.running) await chrome.storage.sync.set({ running: false });
            } else if (wasWebsite) { await chrome.storage.sync.set({ ...control.settings, running: false }); dashboardRevision = -1; }
        }
        updateLiveOverlay(stats);
        if (resetOverlay) wipeExecutionOverlay();
    } catch(e) {}
    setTimeout(pollOverlayData, 1500);
}

function setSelectedGameFromSettings(settings) {
    IS_UNIFIED_MODE = false;
    if (IS_UNIFIED_MODE || !settings?.enabledGames) return;

    const enabledGames = settings.enabledGames;
    if (enabledGames.bet49) SELECTED_GAME = 'bet49';
    else if (enabledGames.totalColor2) SELECTED_GAME = 'totalcolor2';
    else if (enabledGames.totalColor1) SELECTED_GAME = 'totalcolor1';
    else if (enabledGames.totalColor) SELECTED_GAME = 'totalcolor';
    else if (enabledGames.rainbow || enabledGames.color) SELECTED_GAME = 'rainbow';
    else if (enabledGames.hilo || enabledGames.sum) SELECTED_GAME = 'hilo';
    else if (enabledGames.betzero || enabledGames.u4) SELECTED_GAME = 'betzero';
}

function getStorage(keys) {
    return new Promise(resolve => chrome.storage.sync.get(keys, resolve));
}

function calcLocalStake(key, currentStep, userStakes, gameStepsLimits, hiloMultiplier = 2.0) {
    let gameKey = 'betzero';
    if (key === 'color') gameKey = 'rainbow';
    if (key === 'sum') gameKey = 'hilo';
    if (key === 'totalColor') gameKey = 'totalColor';
    if (key === 'totalColor2') gameKey = 'totalColor2';

    if (key === 'bet49') gameKey = 'bet49';
    const base  = userStakes[gameKey] || 500;
    const maxLimit = Number(gameStepsLimits[gameKey]) || 0;
    const requestedStep = currentStep || 1;
    const step = maxLimit > 0 ? Math.min(requestedStep, maxLimit) : requestedStep;

    if (key === 'totalColor') {
        let totalLost = 0;
        let stake = base;
        for (let i = 1; i <= step; i++) {
            if (i === 1) {
                stake = base;
            } else {
                stake = totalLost / 0.8;
            }
            totalLost += (stake * 3);
        }
        return Math.round(stake);
    }

    if (key === 'totalColor2') {
        let totalLost = 0;
        let stake = base;
        for (let i = 1; i <= step; i++) {
            if (i === 1) {
                stake = base;
            } else {
                stake = (totalLost + base) / 1.8;
            }
            totalLost += (stake * 2);
        }
        return Math.round(stake);
    }

    if (key === 'sum') {
        const MULTIPLIER = parseFloat(hiloMultiplier) || 2.0;
        let currentStake = base * Math.pow(MULTIPLIER, step - 1);
        return Math.round(currentStake);
    }

    const ODDS = { u4: 1.65, bet49: 7.80, color: 1.50 };
    const odds  = ODDS[key];
    const tgt   = base * (odds - 1);
    let lost = 0, stake = base;
    for (let i = 1; i <= step; i++) {
        stake = i === 1 ? base : (lost + tgt) / (odds - 1);
        lost += stake;
    }
    return Math.round(stake);
}

async function listen() {
    if (!LICENSE_KEY) return setTimeout(listen, 2000);
    if (pendingExecutionReceipt) {
        if (Date.now() >= receiptRetryAt) await deliverExecutionReceipt(pendingExecutionReceipt);
        return setTimeout(listen, 1200);
    }

    try {
        const r = await extensionFetch(`${SERVER_URL}/stream?clientId=${CLIENT_ID}&executionToken=${EXECUTION_CLIENT_TOKEN}&bet49Batch=1`);
        if (r.ok) {
            const m = await r.json();
            
            if (m.error) {
                isBettingActive = false;
                setTimeout(listen, 5000);
                return;
            }

            if (m && m.action === "FORCE_RELOAD") {
                console.warn("[Balls49] Autonomous healing trigger received. Reloading page...");
                window.location.reload();
                return;
            }
            
            if (m && m.action === "REFRESH_BALANCE") {
                const refreshBtn = document.querySelector('.rs-menu__balance--refresh');
                if (refreshBtn) {
                    safeClick(refreshBtn);
                }

                extensionFetch(`${SERVER_URL}/ack?clientId=${CLIENT_ID}`, { 
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ action: "REFRESH_BALANCE" })
                }).catch(()=>{});

                setTimeout(syncLiveBalanceWithServer, 500);
                return setTimeout(listen, 500);
            }

            if (m && m.action === "EXECUTE_BET" && !isBettingActive) {
                const storage = await getStorage(['running', 'stakes', 'gameSteps', 'hiloMultiplier']);
                if (!m.websiteControl && storage.running !== true) {
                    isBettingActive = false;
                    extensionFetch(`${SERVER_URL}/ack?clientId=${CLIENT_ID}`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ drawId: m.drawId, status: 'CANCELLED', executionToken: m.executionToken })
                    }).catch(() => {});
                    return setTimeout(listen, 1200);
                }

                if (m.drawId && String(m.drawId) === String(lastExecutedDrawId)) {
                    if (lastExecutionReceipt) await deliverExecutionReceipt(lastExecutionReceipt);
                    else executionNotice = 'Execution already attempted for this draw. Check the bet slip before restarting.';
                    return setTimeout(listen, 1200);
                }

                isBettingActive = true;

                const userStakes = storage.stakes || { betzero: 500, bet49: 500, rainbow: 500, hilo: 500, totalColor: 500, totalColor2: 500 };
                const gameStepsLimits = storage.gameSteps || { betzero: 8, bet49: 8, rainbow: 8, hilo: 8, totalColor: 8, totalColor2: 8 };
                const hiloMult   = parseFloat(storage.hiloMultiplier) || 2.0;
                const serverSteps = m.steps || { betzero: 1, bet49: 1, rainbow: 1, hilo: 1, totalColor: 1, totalColor2: 1 };

                const bzStake  = m.stake || calcLocalStake('u4', serverSteps.betzero, userStakes, gameStepsLimits, hiloMult);
                const bet49Stake = Number(m.bet49Stake) || 0;
                const rbStake  = m.colorStake || calcLocalStake('color', serverSteps.rainbow, userStakes, gameStepsLimits, hiloMult);
                const serverHiLoStake = Number(m.sumStake);
                const hlStake = Number.isFinite(serverHiLoStake) && serverHiLoStake > 0
                    ? Math.round(serverHiLoStake)
                    : m.hiloRollover
                        ? 0
                        : calcLocalStake('sum', serverSteps.hilo, userStakes, gameStepsLimits, hiloMult);
                const tcStake  = m.tcStake || calcLocalStake('totalColor', serverSteps.totalColor, userStakes, gameStepsLimits, hiloMult);
                const tc1Stake = Number(m.tc1Stake) || 0;


                const executionReport = { version: 2, games: [], bet49Numbers: [], unconfirmedBet49: [], colorSelections: { totalColor: [], totalColor2: [] } };
                currentPlacementReport = executionReport;
                const batchBet49 = Array.isArray(m.bet49) ? m.bet49 : m.bet49 == null ? [] : [Number(m.bet49)];
                // A failure before betting closed is a real fault; one after it only cut the draw short.
                let hardFailure = false;
                const markWindowClosed = () => {
                    executionReport.windowClosed = placementWindowClosed && !hardFailure && !betBalanceUnconfirmed && !executionReport.unconfirmedBet49.length;
                };
                placementWindowClosed = false;
                try {
                    lastExecutedDrawId = String(m.drawId);
                    lastExecutionReceipt = null;
                    betBalanceUnconfirmed = false;
                    placementFailureReason = '';
                    executionNotice = '';
                    let playedAny = false;
                    let betSuccess = true;
                    const failed = () => { betSuccess = false; if (!placementWindowClosed) hardFailure = true; };

                    if (m.numbers && m.stake > 0) {
                        SELECTED_GAME = 'betzero';
                        let res = await runBetZero(m.numbers, bzStake);
                        if (res) executionReport.games.push('u4');
                        if (!res) failed();
                        playedAny = true;
                    }
                    // BetZero Single Number Rollover: the Bet49 number on BetZero (1.10), its own stake.
                    if (m.rollover && Number(m.rolloverStake) > 0) {
                        const rolloverNumber = Number(m.rollover);
                        if (!Number.isInteger(rolloverNumber) || rolloverNumber < 1 || rolloverNumber > 49) throw new Error('Invalid rollover number');
                        SELECTED_GAME = 'betzero';
                        const res = await runBetZero([rolloverNumber], Math.round(Number(m.rolloverStake)));
                        if (res) executionReport.games.push('rollover');
                        if (!res) failed();
                        playedAny = true;
                    }
                    if (batchBet49.length && bet49Stake > 0) {
                        SELECTED_GAME = 'bet49';
                        if (batchBet49.length > 6 || new Set(batchBet49).size !== batchBet49.length
                            || batchBet49.some(n => !Number.isInteger(n) || n < 1 || n > 49)) throw new Error('Invalid Bet49 numbers');
                        for (const number of batchBet49) {
                            const currentSettings = await chrome.storage.sync.get(['running']);
                            if (!m.websiteControl && !currentSettings.running) throw new Error('Automation stopped during Bet49 placement');
                            const checkStarted = Date.now();
                            const check = await extensionFetch(`${SERVER_URL}/stream?clientId=${CLIENT_ID}&executionToken=${EXECUTION_CLIENT_TOKEN}&bet49Batch=1`);
                            const current = await check.json();
                            if (current.action !== 'EXECUTE_BET' || String(current.drawId) !== String(m.drawId)
                                || current.timeLeftMs - (Date.now() - checkStarted) < 5000) {
                                if (current.action === 'EXECUTE_BET' && String(current.drawId) === String(m.drawId)) placementWindowClosed = true;
                                throw new Error('Bet49 placement window closed');
                            }
                            const res = await runBet49(number, bet49Stake);
                            playedAny = true;
                            if (!res) { failed(); break; }
                            executionReport.bet49Numbers.push(number);
                            // An unconfirmed submission must never be retried or followed by more bets.
                            if (betBalanceUnconfirmed) { executionReport.unconfirmedBet49.push(number); betSuccess = false; break; }
                        }
                        if (!betSuccess) throw new Error('Bet49 batch stopped. Review confirmed placements before resuming.');
                    }
                    if (m.color && m.colorStake > 0) {
                        SELECTED_GAME = 'rainbow';
                        let res = await runRainbow(m.color, rbStake);
                        if (res) executionReport.games.push('color');
                        if (!res) failed();
                        playedAny = true;
                    }
                    if (m.sumRange && hlStake > 0) {
                        SELECTED_GAME = 'hilo';
                        let res = await runHiLo(m.sumRange, hlStake);
                        if (res) executionReport.games.push('sum');
                        if (!res) failed();
                        playedAny = true;
                    }
                    if (m.totalColor1 && m.tc1Stake > 0) {
                        SELECTED_GAME = 'totalcolor1';
                        let res = await runTotalColor1(m.totalColor1, tc1Stake);
                        if (res) executionReport.games.push('totalColor1');
                        if (!res) failed();
                        playedAny = true;
                    } 
                    if (m.totalColor && m.tcStake > 0) {
                        SELECTED_GAME = 'totalcolor';
                        let res = await runTotalColor(m.totalColor, tcStake);
                        if (res) executionReport.games.push('totalColor');
                        if (!res) failed();
                        playedAny = true;
                    }
                    
                    if (playedAny && m.drawId) {
                        startRuntimeOnFirstBet();

                        markWindowClosed();
                        setOverlayDecisionReason(executionReport.windowClosed
                            ? `Draw #${m.drawId}: betting closed before every selection was placed. Continuing with the next draw.`
                            : betSuccess
                            ? betBalanceUnconfirmed
                                ? `Bet submitted for draw #${m.drawId}; balance change not confirmed. Verify the account manually. No retry was sent to avoid a duplicate.`
                                : `Bet placed for draw #${m.drawId}.`
                            : 'Bet was not placed: the market control reported an execution failure.');

                        const drawEl = document.getElementById('overlayDrawId');
                        if (drawEl) drawEl.innerText = `Draw: #${m.drawId}`;

                        lastExecutionReceipt = { drawId: m.drawId, status: betSuccess && !betBalanceUnconfirmed ? 'SUCCESS' : 'FAILED', executionToken: m.executionToken, executionReport };
                        await deliverExecutionReceipt(lastExecutionReceipt);
                    }
                    if (!playedAny) {
                        setOverlayDecisionReason('Bet was not placed: no eligible market was included in the instruction.');
                        placementFailureReason = 'No eligible market was included in the instruction';
                        await deliverExecutionReceipt(lastExecutionReceipt = { drawId: m.drawId, status: 'FAILED', executionToken: m.executionToken, executionReport });
                    }
                } catch(e) {
                    console.error('[Balls49] Execution interrupted; reporting submitted placements:', e);
                    placementFailureReason ||= e.message || 'Execution error';
                    if (!placementWindowClosed) hardFailure = true;
                    markWindowClosed();
                    await deliverExecutionReceipt(lastExecutionReceipt = { drawId: m.drawId, status: 'FAILED', executionToken: m.executionToken, executionReport });
                }

                isBettingActive = false;
            }
        }
    } catch (e) {
        console.error('[Balls49] Listen loop error:', e);
    }
    setTimeout(listen, 1200);
}

document.addEventListener('keydown', function(e) {
    if (e.key.toLowerCase() === 'b' && e.target && !e.target.matches('input, textarea')) {
        const overlay = document.getElementById('balls49-overlay-root');
        if (!overlay) return;
        const isHidden = overlay.style.display === 'none';
        overlay.style.display = isHidden ? 'block' : 'none';
    }
    if (e.key.toLowerCase() === 'r' && e.target && !e.target.matches('input, textarea') && LICENSE_KEY) {
        extensionFetch(`${SERVER_URL}/reset?clientId=${CLIENT_ID}`, { method: 'POST' })
            .then(() => {
                const badge = document.getElementById('overlayActionBadge');
                if (badge) {
                    badge.innerText = 'RESET!';
                    setTimeout(() => { if (badge) badge.innerText = 'HOLD'; }, 1500);
                }
            });
    }
});

function wipeExecutionOverlay() {
        const elementsToClear = [
            'overlayCurrentStep', 'overlayWinRate', 'overlayTotalTrades', 
            'overlayVirtualBalance', 'overlayNetPl'
        ];
        elementsToClear.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                if (id.includes('VirtualBalance') || id.includes('NetPl')) el.innerText = '₦0';
                else if (id.includes('Rate')) el.innerText = '0.0%';
                else if (id.includes('Step')) el.innerText = 'Step 1';
                else el.innerText = '0';
            }
        });

        resetRuntimeClock();

        const badge = document.getElementById('overlayActionBadge');
        if (badge) {
            badge.innerText = 'WIPED';
            badge.style.background = '#f59e0b';
            badge.style.color = '#000';
        }
        lastWins = 0; lastLosses = 0;
        currentWinStreak = 0; currentLossStreak = 0;
        maxWinStreak = 0; maxLossStreak = 0;
        for (const key of ['b49_maxWinStreak','b49_maxLossStreak','b49_currWinStreak','b49_currLossStreak']) localStorage.removeItem(key);
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    // --- FIX: WIPES DATA ON THE LIVE WEBPAGE OVERLAY WHEN TRIGGERED ---
    if (msg.type === 'WIPE_OVERLAY') {
        wipeExecutionOverlay();
        sendResponse({ ok: true });
        return true;
    }

    if (msg.type === 'RESET_MARTINGALE') {
        if (LICENSE_KEY) {
            extensionFetch(`${SERVER_URL}/reset?clientId=${CLIENT_ID}`, { method: 'POST' })
                .then(res => res.json()).then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
        }
        resetRuntimeClock();
        const badge = document.getElementById('overlayActionBadge');
        if (badge) {
            badge.innerText = 'RESET!';
            setTimeout(() => { if (badge) badge.innerText = 'HOLD'; }, 1500);
        }
        return true; 
    }
    
    if (msg.type === 'FACTORY_RESET') {
        lastWins = 0; 
        lastLosses = 0; 
        currentWinStreak = 0; 
        currentLossStreak = 0; 
        maxWinStreak = 0; 
        maxLossStreak = 0;
        resetRuntimeClock();
        
        const badge = document.getElementById('overlayActionBadge');
        if (badge) {
            badge.innerText = 'WIPED';
            setTimeout(() => { if (badge) badge.innerText = 'HOLD'; }, 1500);
        }
        sendResponse({ ok: true });
        return true;
    }
    
    if (msg.type === 'UPDATE_LICENSE') {
        LICENSE_KEY = msg.key;
        injectLiveOverlay(); 
        sendResponse({ ok: true });
    }
});

async function startApp() {
    CLIENT_ID = await initializeClient();
    
    if (LICENSE_KEY) {
        chrome.storage.sync.get([
            'stakes', 'gameSteps', 'takeProfit', 'stopLoss', 
            'enabledGames', 'schedule', 'telegramChatId', 'step1Only', 
            'hiloStrategy', 'flatBetting', 'sniperSettings', 'sniperMode', 'sniperStep', 'sniperResetLosses',
            'dynamicStakePercent', 'cbMaxLosses', 'cbCooldown',
            'unifiedMode', 'hiloMultiplier', 'tc1ProfitMode', 'bet49ProfitMode', 'accumulatingProfit', 'summaryModelMarkets', 'summaryModelTargets', 'optimizerGate', 'optimizerLossPlay', 'tipFollow', 'logicFilter', 'logicPlay', 'logicTest', 'bet49Test', 'strategyFilters'
        ], (data) => {
            if (data) {
                data.unifiedMode = false;
                // Per-game sniper settings replace the old shared fields. Sending the old fields
                // made the bot copy one shared profile over every game on each page load.
                if (data.sniperSettings) { delete data.sniperMode; delete data.sniperStep; delete data.sniperResetLosses; }
                if(data.enabledGames) data.enabledGames.totalColor2 = false;
                if(data.stakes) data.stakes.totalColor2 = 0;
                // Strategy selection is automatic; retire any saved specific-strategy gate.
                data.strategyFilters = { u4: 'follow', color: 'follow' };
                setSelectedGameFromSettings(data);
                
                extensionFetch(`${SERVER_URL}/config?clientId=${CLIENT_ID}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data)
                }).catch(() => {});
            }
        });
    }

    injectLiveOverlay();
    pollOverlayData();
    listen();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startApp);
} else {
    startApp();
}

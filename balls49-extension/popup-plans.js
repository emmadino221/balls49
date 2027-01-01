// Popup: gap playing windows and suggested strategies (the same plans as the website's
// Strategies tab). Loaded after popup.js and uses its CLIENT_ID, SERVER_URL and helpers.
const PLAN_MARKETS = [['betzero', 'BetZero'], ['bet49', 'Bet49'], ['rainbow', 'Rainbow'], ['hilo', 'High/Low'], ['totalColor', 'Total Color'], ['totalColor1', 'Winning Color']];
const GAP_POLICY = 'CONTINUOUS_GAP_WINDOWS_V2';
const naira = value => `₦${Math.round(Number(value) || 0).toLocaleString()}`;
let planControl = null;      // the bot's automation control view: controller, revision, settings, plan
let planPreview = null;      // the last preview, whose token "Save this plan" sends back

// How the plan plays one game. Each game has its own rules.
const lossCount = n => `${n} ${n === 1 ? 'loss' : 'losses'}`;
const planRules = p => `${naira(p.base)} per selection · enters ${p.waitLosses ? `after ${lossCount(p.waitLosses)}` : 'after a win'} · pauses after ${lossCount(p.pauseLosses)} · up to ${p.steps} steps`;

function buildPlanRows() {
    const games = document.getElementById('strategy-games');
    if (games && !games.children.length) games.innerHTML = PLAN_MARKETS.map(([id, label]) =>
        `<label class="check"><input type="checkbox" id="strategy-game-${id}"> ${label}</label>`).join('');
}

// Gap windows for the Save Settings payload, or an error message.
function readGapEntry() {
    const out = {};
    for (const [id, label] of PLAN_MARKETS) {
        const enabled = !!document.getElementById(`gap-enabled-${id}`)?.checked;
        const losses = parseInt(document.getElementById(`gap-losses-${id}`)?.value, 10);
        if (enabled && !(Number.isInteger(losses) && losses >= 1 && losses <= 100)) return `${label} gap windows need a loss level from 1 to 100.`;
        out[id] = { enabled, losses: Number.isInteger(losses) && losses >= 1 && losses <= 100 ? losses : 3,
            autoSelect: !!document.getElementById(`gap-auto-${id}`)?.checked, policy: GAP_POLICY };
    }
    return out;
}

async function fetchControl() {
    const response = await extensionFetch(`${SERVER_URL}/stats?clientId=${CLIENT_ID}&dashboard=1`);
    if (!response.ok) throw new Error('Cannot reach the bot.');
    return (await response.json()).control;
}

function fillGapInputs(settings) {
    for (const [id] of PLAN_MARKETS) {
        const saved = settings?.gapEntry?.[id] || {};
        const set = (key, apply) => { const el = document.getElementById(`gap-${key}-${id}`); if (el) apply(el); };
        set('enabled', el => { el.checked = saved.enabled === true; });
        set('losses', el => { el.value = saved.losses ?? 3; });
        set('auto', el => { el.checked = saved.autoSelect === true; });
    }
    refreshLayout();
}

// Stop betting while the losing streak warning is on: saved in the bot at once, apart from Save settings.
let warningBusy = false;
function showWarningPause(message = '') {
    const box = document.getElementById('warning-pause'), note = document.getElementById('warning-pause-note');
    if (!box || warningBusy) return;
    const from = planControl?.warningFrom;
    box.disabled = !from;
    if (from) box.checked = planControl.settings?.warningPause === true;
    note.textContent = message || (from ? `Stops after this many losses in a row: ${PLAN_MARKETS.map(([id, label]) => `${label} ${from[id]}`).join(', ')}.`
        : planControl ? 'The bot is not updated yet, so this cannot be used.' : 'Connecting to the bot…');
}
async function saveWarningPause(event) {
    const on = event.target.checked;
    let message = '';
    warningBusy = true; event.target.disabled = true;
    try {
        await strategyCommand('warning-pause', { on });
        planControl = await fetchControl();
    } catch (error) { message = `Not changed. ${error.message}`; }
    warningBusy = false;
    showWarningPause(message);
}

function showPlanStatus() {
    if (!document.getElementById('warning-pause-note')?.textContent.startsWith('Not changed')) showWarningPause();
    const c = planControl;
    // The website's own Start and Stop show here too, with the way to take control back.
    const byWebsite = c?.controller === 'website';
    document.getElementById('control-row').hidden = !byWebsite;
    if (byWebsite) setToggleBtn(c.running === true);
    document.getElementById('gap-section').hidden = !Object.keys(c?.gapEntry || {}).length;
    const gapStatus = document.getElementById('gap-status');
    if (gapStatus) {
        const rows = Object.entries(c?.gapEntry || {});
        gapStatus.textContent = rows.length ? rows.map(([id, st]) => {
            const label = PLAN_MARKETS.find(m => m[0] === id)?.[1] || id;
            const window = st.windowStart ? `window #${st.windowStart}–#${st.windowEnd} (${st.completedDraws ?? 0}/${st.windowLength} draws)` : 'waiting for history to size the first window';
            return `${label}: ${st.phase} · level ${st.threshold}${st.autoSelect ? ' (auto)' : ''} · ${window}`;
        }).join('\n') : 'No gap windows saved.';
        gapStatus.style.whiteSpace = 'pre-line';
    }
    const current = document.getElementById('strategy-current');
    const plan = c?.suggestionStrategy;
    if (current) {
        current.style.whiteSpace = 'pre-line';
        const old = plan && (plan.needsReview || (!byWebsite && !plan.extension));
        current.textContent = old
            ? 'Your saved plan is not in use. Test it and press Save this plan to use it again, or press Save settings to play your own settings.'
            : plan
            ? `Plan in use (${plan.request.autoUpdate ? 'auto updates ON' : 'auto updates OFF'}): ${plan.message}\n` +
              plan.plans.map(p => `${p.name}: ${planRules(p)}`).join('\n') +
              (plan.capital !== null ? `\nCapital ${naira(plan.capital)} · available ${naira(plan.available)}` : '') +
              '\nThe plan sets the stakes and when to bet. Follow wins, Follow losses, tips and chosen logics wait until you replace it.\nSave settings removes the plan and plays your own settings.'
            : 'No suggested plan saved. Choose games and test one below.';
    }
    // Each screen changes plans only while it is in control, like every other setting.
    const website = c?.controller === 'website', locked = !c || website || c.running || c.busy;
    for (const id of ['strategy-preview-btn', 'strategy-apply-btn']) {
        const el = document.getElementById(id); if (!el) continue;
        el.disabled = locked || (id === 'strategy-apply-btn' && (!planPreview || (planPreview.good === false && !document.getElementById('strategy-accept').checked)));
    }
    const error = document.getElementById('strategy-error');
    if (error && locked && c) {
        error.style.display = 'block';
        error.textContent = website ? 'The website controls this session: use its Strategies tab, or switch to extension control.'
            : c.running ? 'Stop automation to change the plan; progression is kept.'
            : 'A placed bet or recovery is still in progress; plans can be changed once it settles.';
    } else if (error && error.dataset.kind !== 'request') error.style.display = 'none';
}

function strategyInput() {
    const capitalMode = document.getElementById('strategy-stake-mode').value === 'capital';
    const amount = Number(document.getElementById('strategy-amount').value);
    return {
        games: PLAN_MARKETS.map(([id]) => id).filter(id => document.getElementById(`strategy-game-${id}`)?.checked),
        window: Number(document.getElementById('strategy-window').value) || document.getElementById('strategy-window').value,
        capitalMode, capital: capitalMode ? amount : '', base: capitalMode ? 50 : amount,
        riskLevel: capitalMode ? document.getElementById('strategy-risk').value : 'off',
        bet49ProfitMode: document.getElementById('strategy-bet49-profit').value,
        autoUpdate: document.getElementById('strategy-auto').checked,
        riskWarningOnly: document.getElementById('strategy-auto').checked && document.getElementById('strategy-warn-only').checked
    };
}

// The plan form is remembered between popup openings: the last choices typed (a draft in Chrome),
// or, when a plan was saved after them, the choices of that saved plan.
const STRATEGY_DRAFT_KEY = 'balls49_strategyDraft';
function fillStrategyInputs(r) {
    const set = (id, apply) => { const el = document.getElementById(id); if (el) apply(el); };
    for (const [id] of PLAN_MARKETS) set(`strategy-game-${id}`, el => { el.checked = Array.isArray(r.games) && r.games.includes(id); });
    set('strategy-window', el => { if ([...el.options].some(o => o.value === String(r.window))) el.value = String(r.window); });
    set('strategy-stake-mode', el => { el.value = r.capitalMode === false ? 'base' : 'capital'; });
    const amount = r.capitalMode === false ? r.base : r.capital;
    set('strategy-amount', el => { el.value = Number(amount) > 0 ? amount : ''; });
    set('strategy-risk', el => { if (r.riskLevel && [...el.options].some(o => o.value === r.riskLevel)) el.value = r.riskLevel; });
    set('strategy-bet49-profit', el => { if (r.bet49ProfitMode) el.value = r.bet49ProfitMode; });
    set('strategy-auto', el => { el.checked = r.autoUpdate === true; });
    set('strategy-warn-only', el => { el.checked = r.riskWarningOnly === true; });
    document.getElementById('strategy-stake-mode')?.dispatchEvent(new Event('change'));   // placeholder and risk box
}
function saveStrategyDraft() {
    chrome.storage.local.set({ [STRATEGY_DRAFT_KEY]: { ...strategyInput(), savedAt: Date.now() } });
}
async function restoreStrategyInputs(plan) {
    const { [STRATEGY_DRAFT_KEY]: draft } = await chrome.storage.local.get(STRATEGY_DRAFT_KEY);
    const pick = draft && (!plan || (draft.savedAt || 0) >= (plan.appliedAt || 0)) ? draft : plan?.request;
    if (pick) fillStrategyInputs(pick);
}

function showStrategyError(message) {
    const error = document.getElementById('strategy-error');
    error.dataset.kind = message ? 'request' : '';
    error.textContent = message || '';
    error.style.display = message ? 'block' : 'none';
}

async function strategyCommand(action, settings) {
    const control = await fetchControl();       // the latest revision, so a stale popup cannot apply
    const response = await extensionFetch(`${SERVER_URL}/config?clientId=${CLIENT_ID}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dashboardAction: action, revision: control.revision, settings })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);
    return result;
}

// One card for each game: good or not good, and what the plan did in its test.
function planTestCard(plan, test) {
    const card = document.createElement('section'), add = (parent, tag, text) => { const el = document.createElement(tag); el.textContent = text; parent.append(el); return el; };
    card.className = `plan-test${test.good ? ' is-good' : ''}`;
    const head = add(card, 'header', ''); add(head, 'strong', plan.name); add(head, 'span', test.good ? 'Good' : 'Not good');
    add(card, 'p', planRules(plan));
    const facts = add(card, 'dl', ''), fact = (name, value) => { const row = add(facts, 'div', ''); add(row, 'dt', name); add(row, 'dd', value); };
    fact('Newest draws: this plan won', `${test.newest.winRate ?? '--'}%`);
    fact('Newest draws: every pick won', `${test.newest.everyRate ?? '--'}%`);
    const o = test.older;
    if (o) {
        fact('Older draws tested', o.draws.toLocaleString());
        fact('Would have ended', `${naira(Math.abs(o.net))} ${o.net < 0 ? 'down' : 'up'}`);
        fact('Most it fell at any time', naira(o.worstDrop));
        fact('Ran out of steps', `${o.ranOut.toLocaleString()} ${o.ranOut === 1 ? 'time' : 'times'}`);
        fact('Biggest bet on one draw', naira(o.biggest));
    }
    const why = [];
    if (test.status === 'weaker') why.push('won less often than playing every pick on the newest draws');
    if (test.status === 'insufficient') why.push('has too few plays on the newest draws to judge');
    if (o && o.net <= 0) why.push(o.bets ? 'lost money on the older draws' : 'never played on the older draws');
    if (!o) why.push('could not be tested on older draws just now');
    add(card, 'p', test.good ? 'It passed on the newest draws and ended up on the older ones. That is not a promise for the next draws.' : `It ${why.join(' and ')}.`);
    return card;
}

// Every plan for the ticked games (all games when none is ticked), safest first. Pressing one puts it in the form
// and tests it, so it is saved the usual way.
const RANKS_SHOWN = 5;
async function rankStrategies() {
    showStrategyError(''); planPreview = null; showAccept(); showPlanStatus();
    const out = document.getElementById('strategy-preview'), button = document.getElementById('strategy-rank-btn');
    out.style.whiteSpace = ''; out.textContent = 'Testing every plan…'; button.disabled = true;
    try {
        const { ranking } = await strategyCommand('strategy-rank', strategyInput());
        const el = (parent, tag, text = '', name = '') => { const node = document.createElement(tag); node.textContent = text; node.className = name; parent.append(node); return node; };
        const names = Object.fromEntries([...document.getElementById('strategy-window').options].map(o => [o.value, o.textContent]));
        out.textContent = '';
        el(out, 'p', 'Safest first: the plans that fell least and bet least with your stake. All were tested on the same 7 days of older draws. Any of them can still lose.');
        const list = el(out, 'ol', '', 'plan-rank');
        ranking.plans.forEach((plan, i) => {
            const item = el(list, 'li'); item.hidden = i >= RANKS_SHOWN;
            const row = el(item, 'button'); row.type = 'button';
            el(row, 'i', String(i + 1));
            el(el(row, 'strong', plan.name), 'small', `${[plan.window, ...plan.also].map(id => names[id]).join(', ')}`);
            if (plan.good) el(row, 'em', 'Good');
            el(row, 'p', `${planRules(plan)} · ${plan.bets.toLocaleString()} bets in the test`);
            const facts = el(row, 'dl');
            for (const [name, value] of [['Most it fell', naira(plan.fell)], ['Biggest bet', naira(plan.biggest)], ['Ended', `${naira(Math.abs(plan.net))} ${plan.net < 0 ? 'down' : 'up'}`]]) { const fact = el(facts, 'div'); el(fact, 'dt', name); el(fact, 'dd', value, name !== 'Ended' ? '' : plan.net < 0 ? 'is-down' : 'is-up'); }
            row.addEventListener('click', () => {
                for (const [id] of PLAN_MARKETS) document.getElementById(`strategy-game-${id}`).checked = id === plan.key;
                document.getElementById('strategy-window').value = String(plan.window);
                saveStrategyDraft(); previewStrategy();
            });
        });
        if (ranking.plans.length > RANKS_SHOWN) {
            const more = el(out, 'button', `Show all ${ranking.plans.length} plans`, 'btn-outline plan-total'); more.type = 'button';
            more.addEventListener('click', () => { for (const item of list.children) item.hidden = false; more.remove(); });
        }
        if (ranking.left) el(out, 'p', `${ranking.left} more could not be ranked: too few results, or a stake that does not fit.`, 'plan-total');
    } catch (error) { out.textContent = ''; showStrategyError(error.message); }
    button.disabled = false;
}

async function previewStrategy() {
    showStrategyError(''); planPreview = null; showAccept();
    const out = document.getElementById('strategy-preview');
    const input = { ...strategyInput(), tested: true };
    if (!input.games.length) return showStrategyError('Select at least one game.');
    out.textContent = 'Testing the plan…';
    try {
        const { preview } = await strategyCommand('strategy-preview', input);
        planPreview = preview;
        const total = document.createElement('p');
        total.className = 'plan-total';
        total.textContent = `Made from the last ${preview.draws.toLocaleString()} draws · planned reserve ${naira(preview.reserve)}` +
            (preview.sizingBudget ? ` · risk budget ${naira(preview.sizingBudget)}` : '') + '. All of it can be lost.';
        if (preview.tests) out.replaceChildren(...preview.plans.map((p, i) => planTestCard(p, preview.tests[i])), total);
        else {   // a bot not updated yet gives the plan without a test
            out.style.whiteSpace = 'pre-line';
            out.textContent = `${total.textContent}\n${preview.plans.map(p => `${p.name}: ${planRules(p)}`).join('\n')}`;
        }
        showAccept();
    } catch (error) { out.textContent = ''; showStrategyError(error.message); }
    showPlanStatus();
}

// The box to use a plan that did badly is offered only for such a plan, and never stays ticked for the next one.
function showAccept() {
    document.getElementById('strategy-accept').checked = false;
    document.getElementById('strategy-accept-row').hidden = planPreview?.good !== false;
}

async function applyStrategy() {
    if (!planPreview) return;
    if (!confirm('Save this plan? It replaces your games, stakes and max steps with the plan. Warning-only mode, if selected, bypasses stop loss, take profit and recovery limits. Automation stays stopped; press Start separately.')) return;
    showStrategyError('');
    try {
        await strategyCommand('strategy-apply', { ...planPreview.request, token: planPreview.token, ...(planPreview.tests ? { toDraw: planPreview.toDraw, fromDraw: planPreview.fromDraw, accept: document.getElementById('strategy-accept').checked } : {}) });
        planPreview = null; showAccept();
        saveStrategyDraft();
        document.getElementById('strategy-preview').textContent = 'Plan saved and in use. Press Start when ready. Do not press Save settings: that removes the plan.';
        await refreshPlans(true);
        // Copy the plan's games and stakes into Chrome, so the form and the page-load sync match it.
        await chrome.storage.sync.set({ ...planControl.settings });
        loadParameters();
    } catch (error) { showStrategyError(error.message); }
}

// fillInputs: replace the gap form with the saved settings (on open and after saving a plan).
async function refreshPlans(fillInputs = false) {
    try {
        planControl = await fetchControl();
        if (fillInputs) { fillGapInputs(planControl.settings); await restoreStrategyInputs(planControl.suggestionStrategy); }
        showPlanStatus();
    } catch (error) {
        // The bot status line already reports connection problems; still show the last choices.
        if (fillInputs) restoreStrategyInputs(null).catch(() => {});
    }
}

// Save settings removes a plan in use, so the first press only says so. Returns true when it may save.
let planWarned = false;
function mayReplacePlan(plan) {
    if (!plan || planWarned) { planWarned = false; return true; }
    planWarned = true; setTimeout(() => { planWarned = false; }, 15000);
    return false;
}

function initPlans() {
    buildPlanRows();
    refreshPlans(true);
    setInterval(() => refreshPlans(false), 5000);
    const amount = document.getElementById('strategy-amount');
    document.getElementById('strategy-stake-mode')?.addEventListener('change', e => {
        amount.placeholder = e.target.value === 'capital' ? 'Capital (₦)' : 'Base per selection (₦)';
        document.getElementById('strategy-risk').disabled = e.target.value !== 'capital';
    });
    // Any change to the plan inputs needs a fresh preview before it can be saved.
    document.getElementById('strategy-section')?.addEventListener('input', e => {
        if (e.target.closest('button')) return;
        if (e.target.id === 'strategy-accept') return showPlanStatus();
        planPreview = null; document.getElementById('strategy-preview').textContent = ''; showAccept(); showPlanStatus();
    });
    // Remember the plan form as it is typed, so closing the popup does not lose it.
    for (const type of ['input', 'change']) document.getElementById('strategy-section')?.addEventListener(type, e => {
        if (!e.target.closest('button') && e.isTrusted) saveStrategyDraft();
    });
    document.getElementById('warning-pause')?.addEventListener('change', saveWarningPause);
    document.getElementById('strategy-preview-btn')?.addEventListener('click', previewStrategy);
    document.getElementById('strategy-apply-btn')?.addEventListener('click', applyStrategy);
    document.getElementById('strategy-rank-btn')?.addEventListener('click', rankStrategies);
    // After Save Settings the bot holds the gap windows; show its status again.
    document.getElementById('save-btn')?.addEventListener('click', () => setTimeout(() => refreshPlans(false), 1500));
}

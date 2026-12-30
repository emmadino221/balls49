// Popup layout: one card per game holding every setting of that game, the tabs, the colour
// theme and the "not saved" note. Loaded before popup.js, which reads and fills the inputs by id.
const CARD_GAMES = [
    { id: 'betzero', key: 'u4', name: 'BetZero' },
    { id: 'rainbow', key: 'color', name: 'Rainbow' },
    { id: 'hilo', key: 'sum', name: 'High/Low' },
    { id: 'totalColor', key: 'totalColor', name: 'Total Color' },
    { id: 'totalColor1', key: 'totalColor1', name: 'Winning Color' },
    { id: 'bet49', key: 'bet49', name: 'Bet49' }
];

const PROFIT_PER_LOSS = id => `
    <label class="check"><input type="checkbox" id="accumulating-${id}"> Add one base stake of profit for each loss</label>
    <p class="note">A win then covers the losses, the normal profit and one extra base stake per loss. Starts with the next recovery. Not with flat betting${id === 'hilo' ? ' or the High/Low rollover, and it replaces the High/Low multiplier' : ' or the BetZero and Rainbow rollover'}.</p>`;

// Settings only one game has.
const CARD_EXTRAS = {
    betzero: PROFIT_PER_LOSS('betzero') + `
        <label class="check"><input type="checkbox" id="bzrb-rollover-toggle"> Rollover after a win (BetZero and Rainbow together)</label>`,
    rainbow: PROFIT_PER_LOSS('rainbow') + '<p class="note">The BetZero and Rainbow rollover is in the BetZero options.</p>',
    hilo: `
        <label class="field">Stake multiplier after a loss
            <select id="hilo-multiplier"><option value="1.40">1.40x</option><option value="2.00">2.00x</option></select></label>` + PROFIT_PER_LOSS('hilo') + `
        <label class="check"><input type="checkbox" id="hilo-rollover-toggle"> Rollover after a win</label>`,
    totalColor: `
        <div class="rule"><label class="check"><input type="checkbox" id="tc3-rollover-toggle"> Rollover after a win</label>
            <div class="rule-fields one"><label class="field">Stop at stage (2 to 10)<input type="number" id="tc3-rollover-target" min="2" max="10" step="1" value="3"></label></div></div>`,
    totalColor1: `
        <label class="field">Recovery aims for
            <select id="tc1-profit-mode"><option value="fixed">The same profit as the base bet</option><option value="accumulating">More profit after each loss</option></select></label>
        <p class="note">Pays 3.80, No Winning Color included. A change starts after the current run wins.</p>`,
    bet49: `
        <label class="field">Recovery aims for
            <select id="bet49-profit-mode"><option value="fixed">The same profit</option><option value="accumulating">More profit after each loss</option></select></label>
        <p class="note">Pays 7.80. A change starts with the next recovery. Skipped draws do not add to it.</p>`
};

function gameCard({ id, key, name }) {
    return `<article class="game" data-game="${id}">
        <div class="game-head">
            <button type="button" id="btn-${id}" class="game-btn" aria-pressed="false"><span class="ball ball-${id}" aria-hidden="true"></span><span class="game-name">${name}</span><span class="switch" aria-hidden="true"></span></button>
        </div>
        <div class="game-basics">
            <label class="field">${id === 'bet49' ? 'Stake per number (₦)' : 'Base stake (₦)'}<input type="number" id="stake-${id}" min="0" step="1" placeholder="0"></label>
            <label class="field">Max steps<input type="number" id="step-${id}" min="0" step="1" placeholder="0"></label>
            <div class="step-now"><span>Step now</span><b id="stats-step-${id}">0</b></div>
        </div>
        <details class="game-more"><summary><span>Options</span><em id="options-${id}"></em></summary>
            <div class="game-options">
                <div id="logic-slot-${id}"></div>
                ${CARD_EXTRAS[id]}
                <h3>Wait for a better moment</h3>
                <div class="rule"><label class="check"><input type="checkbox" id="win-follow-${key}"> Follow wins</label>
                    <div class="rule-fields"><label class="field">Start after wins in a row<input type="number" id="win-follow-wins-${key}" min="1" max="50" step="1" value="1"></label>
                    <label class="field">Wait again after losses<input type="number" id="win-follow-losses-${key}" min="1" max="50" step="1" value="1"></label></div></div>
                <div class="rule"><label class="check"><input type="checkbox" id="loss-follow-${key}"> Follow losses</label>
                    <div class="rule-fields"><label class="field">Start after losses in a row<input type="number" id="loss-follow-losses-${key}" min="1" max="50" step="1" value="1"></label>
                    <label class="field">Stop after wins in a row<input type="number" id="loss-follow-wins-${key}" min="1" max="50" step="1" value="1"></label>
                    <label class="field" style="grid-column: 1 / -1;">Stop after more losses in a row (0 = never)<input type="number" id="loss-follow-stop-${key}" min="0" max="50" step="1" value="0"></label></div></div>
                <div class="rule"><label class="check"><input type="checkbox" id="optimizer-gate-${key}"> Only when AI Optimize says PLAY</label>
                    <div class="rule-fields one"><label class="field">Also play after this many losses (0 = never)<input type="number" id="optimizer-loss-${key}" min="0" max="50" step="1" value="0"></label></div></div>
                <div class="rule"><label class="check"><input type="checkbox" id="gap-enabled-${id}"> Gap window</label>
                    <div class="rule-fields"><label class="field">Losses in a row<input type="number" id="gap-losses-${id}" min="1" max="100" value="3"></label>
                    <label class="check"><input type="checkbox" id="gap-auto-${id}"> Pick it for me</label></div></div>
                <div class="rule"><label class="check"><input type="checkbox" id="sniper-enabled-${id}"> Sniper</label>
                    <div class="rule-fields"><label class="field">Start at step (1 to 10)<input type="number" id="sniper-step-${id}" min="1" max="10"></label>
                    <label class="field">Pause after losses<input type="number" id="sniper-losses-${id}" min="1" max="50"></label></div></div>
            </div>
        </details>
    </article>`;
}
document.getElementById('game-cards').innerHTML = CARD_GAMES.map(gameCard).join('');

// What is switched on inside a game's options, so a closed card hides nothing.
function cardSummary({ id, key }) {
    const on = elementId => document.getElementById(elementId)?.checked === true;
    const value = elementId => document.getElementById(elementId)?.value || '';
    const out = [];
    const play = document.getElementById(`logic-play-${id}`);
    const ticks = [...document.querySelectorAll(`#logic-slot-${id} input[type="checkbox"]`)];
    if (play?.value) out.push(play.selectedOptions[0].textContent.split(':')[0]);
    else if (ticks.some(box => !box.checked)) out.push(`${ticks.filter(box => box.checked).length} of ${ticks.length} logics`);
    if (on(`accumulating-${id}`) || value(`${id === 'totalColor1' ? 'tc1' : id}-profit-mode`) === 'accumulating') out.push('more profit per loss');
    if (id === 'hilo' && value('hilo-multiplier')) out.push(`${value('hilo-multiplier')}x`);
    if (on({ betzero: 'bzrb-rollover-toggle', rainbow: 'bzrb-rollover-toggle', hilo: 'hilo-rollover-toggle', totalColor: 'tc3-rollover-toggle' }[id])) out.push('rollover');
    if (on(`win-follow-${key}`)) out.push(`after ${value(`win-follow-wins-${key}`) || 1} ${value(`win-follow-wins-${key}`) > 1 ? 'wins' : 'win'}`);
    if (on(`loss-follow-${key}`)) out.push(`after ${value(`loss-follow-losses-${key}`) || 1} ${value(`loss-follow-losses-${key}`) > 1 ? 'losses' : 'loss'}${Number(value(`loss-follow-stop-${key}`)) > 0 ? `, stop after ${value(`loss-follow-stop-${key}`)} more` : ''}`);
    if (on(`optimizer-gate-${key}`)) out.push('AI Optimize');
    if (on(`gap-enabled-${id}`)) out.push('gap window');
    if (on(`sniper-enabled-${id}`)) out.push('sniper');
    return out.join(', ');
}

const TIP_NOTES = {
    off: 'Each game plays every draw its own options allow.',
    chosen: 'Each game bets only on draws where its own tip says PLAY.',
    all: 'Only the one game with the best PLAY tip bets on each draw.',
    wait: 'Each game bets only on draws where its own tip says WAIT.',
    both: 'Each game bets whether its own tip says PLAY or WAIT, so on every draw that has a tip.'
};

function refreshLayout() {
    for (const game of CARD_GAMES) {
        const line = document.getElementById(`options-${game.id}`);
        if (line) line.textContent = cardSummary(game);
    }
    document.querySelectorAll('.game-btn').forEach(button => button.setAttribute('aria-pressed', String(button.classList.contains('active'))));
    const tip = document.getElementById('tip-follow').value;
    document.getElementById('tip-note').textContent = TIP_NOTES[tip] || TIP_NOTES.off;
    document.getElementById('tip-pause-row').hidden = tip === 'off';
    document.getElementById('rollover-multiplier-wrap').hidden = document.getElementById('rollover-recovery-mode').value !== 'multiplier';
    // BetZero Single: playing normally has no runs, so their settings are hidden.
    const normal = document.getElementById('rollover-play').value === 'normal';
    const manual = document.getElementById('rollover-window-mode').value === 'manual';
    document.getElementById('rollover-window-row').hidden = normal;
    document.getElementById('rollover-manual-row').hidden = normal || !manual;
    document.getElementById('rollover-gap-row').hidden = normal || manual;
    const base = Number(document.getElementById('stake-rollover').value), times = Number(document.getElementById('rollover-recovery-multiplier').value);
    const steps = Math.min(20, Math.max(1, Number(document.getElementById('rollover-steps').value) || 1)), stakes = document.getElementById('rollover-stakes');
    stakes.hidden = !(base > 0 && times > 1) || document.getElementById('rollover-recovery-mode').value !== 'multiplier';
    if (!stakes.hidden) {
        const list = Array.from({ length: steps }, (_, i) => Math.ceil(base * times ** i)), money = n => `₦${n.toLocaleString('en-NG')}`;
        stakes.textContent = `Stakes after each loss: ${steps > 5 ? `${list.slice(0, 4).map(money).join(', ')} … ${money(list.at(-1))}` : list.map(money).join(', ')}.${normal && times < 11 ? ' A win at 1.10 pays 10% of the stake, so it takes about 11 times to win back a loss with profit.' : ''}`;
    }
    // The old entry gate shows only for someone who still has it on. Once off and reopened, it is gone.
    if ([...document.querySelectorAll('#old-gate select')].some(select => select.value !== 'OFF')) document.getElementById('old-gate').hidden = false;
}

function showTab(name) {
    document.querySelectorAll('[role="tab"]').forEach(tab => {
        const chosen = tab.dataset.tab === name;
        tab.setAttribute('aria-selected', String(chosen)); tab.tabIndex = chosen ? 0 : -1;
    });
    document.querySelectorAll('[role="tabpanel"]').forEach(panel => { panel.hidden = panel.id !== `tab-${name}`; });
    document.getElementById('tab-body').scrollTop = 0;
}
document.querySelector('[role="tablist"]').addEventListener('click', event => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) showTab(tab.dataset.tab);
});
document.querySelector('[role="tablist"]').addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    const tabs = [...document.querySelectorAll('[role="tab"]')], at = tabs.indexOf(document.activeElement);
    const next = tabs[(at + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    showTab(next.dataset.tab); next.focus();
});

// "Not saved yet": any change by hand to a setting that Save settings sends.
function setUnsaved(unsaved) { document.getElementById('save-bar').classList.toggle('unsaved', unsaved); }
document.getElementById('tab-body').addEventListener('input', event => {
    if (!event.target.closest('#strategy-section, [data-instant]')) setUnsaved(true);
    if (event.target.closest('#rollover-card')) refreshLayout();   // its stakes follow the typing
});
document.getElementById('tab-body').addEventListener('click', event => { if (event.target.closest('.game-btn')) setUnsaved(true); });
// Follow wins and Follow losses are opposites: ticking one unticks the other on that game.
document.getElementById('tab-body').addEventListener('change', event => {
    const [, kind, key] = /^(win|loss)-follow-([^-]+)$/.exec(event.target.id) || [];
    if (kind && event.target.checked) document.getElementById(`${kind === 'win' ? 'loss' : 'win'}-follow-${key}`).checked = false;
});
document.getElementById('tab-body').addEventListener('change', refreshLayout);
new MutationObserver(refreshLayout).observe(document.getElementById('tab-body'), { subtree: true, attributes: true, attributeFilter: ['class'] });

// Colours: the website's light and dark themes. Follows the computer until one is chosen.
const THEME_KEY = 'balls49_theme';
function applyTheme(theme) {
    if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
    else delete document.documentElement.dataset.theme;
}
applyTheme(localStorage.getItem(THEME_KEY));
const themeSelect = document.getElementById('theme-select');
themeSelect.value = localStorage.getItem(THEME_KEY) || 'auto';
themeSelect.addEventListener('change', () => { localStorage.setItem(THEME_KEY, themeSelect.value); applyTheme(themeSelect.value); });
refreshLayout();

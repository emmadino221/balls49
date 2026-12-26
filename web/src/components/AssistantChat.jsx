import React, { useEffect, useRef, useState } from 'react';
import { API_BASE, apiRequest } from '../auth.js';
import { useMemberTools } from '../member-tools.js';
import { ColourBall, FootballTipCard, PickBall, TipCard } from './AssistantTips.jsx';
import { answerParts } from '../answer-picks.js';
import host from '../assets/presenter/host.webp';
import './assistant-chat.css';

// Member AI assistant: a chat panel on every page for signed-in members the owner has turned it on
// for (the owner always has it). The conversation lives in this browser tab only; the server keeps
// no copy. Answers stream in as they are written.
const STORAGE_KEY = 'emmy-assistant-chat', GAME_KEY = 'emmy-assistant-game', TIPS_KEY = 'emmy-assistant-auto-tips';
const TIP_POLL_MS = 5000;
// On wider screens the member can drag the window by its header and resize it from any corner.
// The place and size are kept in this browser. Phones keep the bottom sheet.
const LAYOUT_KEY = 'emmy-assistant-layout', WIDE = '(min-width: 768px)';
const MIN_W = 320, MIN_H = 360, EDGE = 8;
const CORNERS = ['nw', 'ne', 'sw', 'se'];
function fitLayout(l) {
  if (!l || ![l.left, l.top, l.width, l.height].every(Number.isFinite)) return null;
  const vw = window.innerWidth, vh = window.innerHeight;
  const width = Math.min(Math.max(l.width, MIN_W), vw - 2 * EDGE), height = Math.min(Math.max(l.height, MIN_H), vh - 2 * EDGE);
  return { width, height, left: Math.min(Math.max(l.left, EDGE), vw - width - EDGE), top: Math.min(Math.max(l.top, EDGE), vh - height - EDGE) };
}
// Everything inside grows and shrinks with the window: 1 at the size it opens with.
function contentScale({ width, height }) {
  const normal = Math.min(700, window.innerHeight - 120);       // the opening size in assistant-chat.css
  return Math.min(1.5, Math.max(.7, Math.min(width / 440, height / normal)));
}
function loadLayout() { try { return fitLayout(JSON.parse(localStorage.getItem(LAYOUT_KEY))); } catch { return null; } }
function isWide() { try { return window.matchMedia(WIDE).matches; } catch { return true; } }
// The games the member wants suggestions for: any number of them. None picked = all games.
const GAMES = [
  ['', 'All games'],
  ['hilo', 'High / Low'],
  ['rainbow', 'Rainbow'],
  ['totalColor1', 'Winning Color'],
  ['totalColor', 'Total Color'],
  ['betzero', 'BetZero'],
  ['betzeroSingle', 'BetZero Single'],
  ['bet49', 'Bet49'],
  ['vfootball', 'Virtual Football'],
];
const GAME_IDS = GAMES.map(([id]) => id).filter(Boolean);
// The Virtual Football predictions the member wants, shown when Virtual Football is picked. None = all.
const FOOTBALL_KEY = 'emmy-assistant-football';
const FOOTBALL = [['', 'All markets'], ['win', 'Win'], ['over', 'Over 1.5'], ['over25', 'Over 2.5'], ['under', 'Under 1.5'], ['gg', 'GG'], ['ng', 'NG']];
const FOOTBALL_IDS = FOOTBALL.map(([id]) => id).filter(Boolean);
function loadFootball() {
  try { const saved = (sessionStorage.getItem(FOOTBALL_KEY) || '').split(','); return FOOTBALL_IDS.filter(id => saved.includes(id)); } catch { return []; }
}
// Saved as a comma list ('' = all games). The older single-game value reads the same way.
function loadGames() {
  try { const saved = (sessionStorage.getItem(GAME_KEY) || '').split(','); return GAME_IDS.filter(id => saved.includes(id)); } catch { return []; }
}
const gameNames = games => games.length ? games.map(id => GAMES.find(([g]) => g === id)[1]).join(', ') : 'All games';
const STARTERS = [
  'What should I play now?',
  'Play or wait on the next 2 draws?',
  'Which market is best today?',
  'How did my last session go?',
  'Safe settings for my balance?',
  'Why did my automation stop?',
];

// The assistant ends each answer with "NEXT: question | question | question". Split that line off
// for the follow-up buttons. While an answer is still arriving, a half-written NEXT line is hidden.
function splitAnswer(content, streaming) {
  const lines = content.split('\n');
  let next = [];
  const index = lines.findLastIndex(line => /^\s*NEXT:/i.test(line));
  if (index >= 0) {
    next = lines[index].replace(/^\s*NEXT:\s*/i, '').split('|').map(q => q.trim().replace(/^["']|["']$/g, '')).filter(q => q && q.length <= 80).slice(0, 3);
    lines.splice(index, 1);
  } else if (streaming && /^\s*N(E(X(T)?)?)?$/i.test(lines.at(-1) || '')) lines.pop();
  return { text: lines.join('\n').trim(), next };
}

function loadChat() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter(m => ((m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content)
      || (m.role === 'tip' && (m.tip || m.tips) && Number.isFinite(m.draw))
      || (m.role === 'ftip' && m.football && Array.isArray(m.football.picks))) : [];
  } catch { return []; }
}

// Number picks and colours in an answer are drawn as the game's balls (answer-picks.js).
const Balls = ({ text, line }) => answerParts(text, line).map((part, i) => part.numbers
  ? <span className="answer-balls" key={i}>{part.numbers.map((n, j) => <PickBall key={j} number={n} small />)}</span>
  : part.colour ? <span className="answer-colour" key={i}><ColourBall colour={part.colour} small />{part.colour}</span>
  : <React.Fragment key={i}>{part.text}</React.Fragment>);
// Bold (**text**) and the PLAY / WAIT call inside a line, without inserting HTML.
function Inline({ text }) {
  return text.split(/((?:🟢|🔴)\s*\*{0,2}(?:PLAY|WAIT)\*{0,2}|\*\*[^*]+\*\*)/g).map((part, i) => {
    const call = i % 2 ? /^(?:🟢|🔴)\s*\*{0,2}(PLAY|WAIT)/.exec(part) : null;
    if (call) return <span key={i} className={`tip-call is-${call[1].toLowerCase()}`}>{call[1]}</span>;
    return i % 2 ? <strong key={i}><Balls text={part.slice(2, -2)} line={text} /></strong> : <Balls key={i} text={part} line={text} />;
  });
}

// Paragraphs and bullet lists from the assistant's plain text.
function Answer({ text }) {
  const blocks = [];
  let gap = false;
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) { gap = blocks.length > 0; continue; }
    const bullet = /^\s*(?:[-*•]|\d+[.)])\s+(.*)$/.exec(line);
    const heading = /^#{1,4}\s+(.*)$/.exec(line);
    if (bullet) {
      const last = blocks[blocks.length - 1];
      if (last?.type === 'list') last.items.push(bullet[1]); else blocks.push({ type: 'list', items: [bullet[1]] });
    } else blocks.push({ type: heading ? 'heading' : 'text', text: heading ? heading[1] : line, gap });
    gap = false;
  }
  return blocks.map((block, i) => block.type === 'list'
    ? <ul key={i}>{block.items.map((item, j) => <li key={j}><Inline text={item} /></li>)}</ul>
    : <p key={i} className={[block.type === 'heading' && 'assistant-answer-heading', block.gap && 'is-gap'].filter(Boolean).join(' ') || undefined}><Inline text={block.text} /></p>);
}

export default function AssistantChat({ session }) {
  const { betting } = useMemberTools();
  const signedIn = Boolean(session.user || session.admin);
  const [status, setStatus] = useState(null);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState(loadChat);
  const [picked, setGames] = useState(loadGames);
  // The owner can turn the assistant on for some predictions only (status.markets); null = every game.
  const covers = status?.markets || null;
  const games = !covers ? picked : covers.length === 1 ? covers : picked.filter(id => covers.includes(id));
  const gameChoices = !covers ? GAMES : GAMES.filter(([id]) => id ? covers.includes(id) : covers.length > 1);
  const [football, setFootball] = useState(loadFootball);
  const footballKey = football.join(',');     // '' = all football markets
  const pickFootball = id => setFootball(current => !id ? [] : current.includes(id) ? current.filter(m => m !== id) : FOOTBALL_IDS.filter(m => m === id || current.includes(m)));
  const footballRound = useRef(null);
  const game = games.join(',');               // '' = all games
  // All games clears the picks; any other game is added or removed.
  const pickGame = id => setGames(current => !id ? [] : current.includes(id) ? current.filter(g => g !== id) : GAME_IDS.filter(g => g === id || current.includes(g)));
  const [autoTips, setAutoTips] = useState(() => { try { return localStorage.getItem(TIPS_KEY) === 'on'; } catch { return false; } });
  const [unseen, setUnseen] = useState(0);
  const busyRef = useRef(false), openRef = useRef(false), tipDraw = useRef(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [notice, setNotice] = useState('');
  const launcher = useRef(null), input = useRef(null), log = useRef(null), abort = useRef(null);
  const panel = useRef(null), gesture = useRef(null);
  const [layout, setLayout] = useState(loadLayout);
  const [wide, setWide] = useState(isWide);
  const [moving, setMoving] = useState(false);

  // Keep the window on screen when the browser is resized; phones go back to the bottom sheet.
  useEffect(() => {
    const media = window.matchMedia?.(WIDE);
    const refit = () => { setWide(isWide()); setLayout(current => fitLayout(current)); };
    window.addEventListener('resize', refit);
    media?.addEventListener?.('change', refit);
    return () => { window.removeEventListener('resize', refit); media?.removeEventListener?.('change', refit); };
  }, []);

  function startGesture(event, mode) {
    if (!wide || event.button !== 0 || !panel.current) return;
    if (mode === 'move' && event.target.closest('button, a, input, textarea, select')) return;
    event.preventDefault();
    const r = panel.current.getBoundingClientRect();
    gesture.current = { mode, x: event.clientX, y: event.clientY, l: r.left, t: r.top, r: r.right, b: r.bottom, id: event.pointerId };
    event.currentTarget.setPointerCapture?.(event.pointerId);
    setMoving(true);
  }
  function moveGesture(event) {
    const g = gesture.current;
    if (!g || event.pointerId !== g.id) return;
    const dx = event.clientX - g.x, dy = event.clientY - g.y, vw = window.innerWidth, vh = window.innerHeight;
    if (g.mode === 'move') { setLayout(fitLayout({ left: g.l + dx, top: g.t + dy, width: g.r - g.l, height: g.b - g.t })); return; }
    let { l, t, r, b } = g;
    if (g.mode.includes('w')) l = Math.min(Math.max(l + dx, EDGE), r - MIN_W);
    if (g.mode.includes('e')) r = Math.max(Math.min(r + dx, vw - EDGE), l + MIN_W);
    if (g.mode.includes('n')) t = Math.min(Math.max(t + dy, EDGE), b - MIN_H);
    if (g.mode.includes('s')) b = Math.max(Math.min(b + dy, vh - EDGE), t + MIN_H);
    setLayout({ left: l, top: t, width: r - l, height: b - t });
  }
  function endGesture(event) {
    const g = gesture.current;
    if (!g || event.pointerId !== g.id) return;
    gesture.current = null;
    setMoving(false);
    setLayout(current => { try { if (current) localStorage.setItem(LAYOUT_KEY, JSON.stringify(current)); } catch { /* optional */ } return current; });
  }
  function resetLayout() {
    setLayout(null);
    try { localStorage.removeItem(LAYOUT_KEY); } catch { /* optional */ }
  }
  const gestureEvents = { onPointerMove: moveGesture, onPointerUp: endGesture, onPointerCancel: endGesture };
  const placed = wide && layout ? { left: layout.left, top: layout.top, width: layout.width, height: layout.height, right: 'auto', bottom: 'auto', '--assistant-scale': contentScale(layout) } : undefined;

  useEffect(() => {
    if (!signedIn) { setStatus(null); return undefined; }
    let active = true;
    apiRequest('/account/assistant').then(result => { if (active) setStatus(result); }).catch(() => { if (active) setStatus(null); });
    return () => { active = false; };
  }, [signedIn, session.admin, session.user?.email]);

  useEffect(() => {
    try { sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-40))); } catch { /* the chat still works without storage */ }
  }, [messages]);

  useEffect(() => { try { sessionStorage.setItem(GAME_KEY, game); } catch { /* optional */ } tipDraw.current = null; footballRound.current = null; }, [game]);
  useEffect(() => { try { sessionStorage.setItem(FOOTBALL_KEY, footballKey); } catch { /* optional */ } footballRound.current = null; }, [footballKey]);
  useEffect(() => { try { localStorage.setItem(TIPS_KEY, autoTips ? 'on' : 'off'); } catch { /* optional */ } tipDraw.current = null; footballRound.current = null; }, [autoTips]);
  useEffect(() => { busyRef.current = busy; }, [busy]);
  useEffect(() => { openRef.current = open; if (open) { setUnseen(0); input.current?.focus(); } }, [open]);
  // Auto tips: ask the server every few seconds while the page is visible; add a tip when a new draw opens.
  // Never while an answer is arriving (the answer is always the last message).
  useEffect(() => {
    if (!autoTips || !status?.available) return undefined;
    let active = true, timer;
    async function poll() {
      if (!active) return;
      if (document.visibilityState === 'visible' && !busyRef.current) {
        try {
          const query = new URLSearchParams();
          if (game) query.set('market', game);
          if (games.includes('vfootball') && footballKey) query.set('football', footballKey);
          const result = await apiRequest(`/account/assistant/tip${query.size ? `?${query}` : ''}`);
          if (active && result.ready && result.draw !== tipDraw.current && !busyRef.current) {
            tipDraw.current = result.draw;
            setMessages(current => current.some(m => m.role === 'tip' && m.draw === result.draw && m.game === game) ? current
              : [...current, { role: 'tip', draw: result.draw, game, until: Number(result.secondsLeft) > 0 ? Date.now() + result.secondsLeft * 1000 : null, tips: result.tips || [result.tip], extension: result.extension ?? result.tip?.extension }]);
            if (!openRef.current) setUnseen(count => count + 1);
          }
          // Virtual Football: one card per new round.
          const fb = result.football;
          if (active && fb?.round && fb.round !== footballRound.current && !busyRef.current) {
            footballRound.current = fb.round;
            const key = `${fb.round}|${footballKey}`;
            setMessages(current => current.some(m => m.role === 'ftip' && m.key === key) ? current : [...current, { role: 'ftip', key, football: fb }]);
            if (!openRef.current) setUnseen(count => count + 1);
          }
        } catch { /* try again on the next round */ }
      }
      if (active) timer = setTimeout(poll, TIP_POLL_MS);
    }
    poll();
    return () => { active = false; clearTimeout(timer); };
  }, [autoTips, game, footballKey, status?.available]);
  // Follow the newest message. A tip card taller than the window opens at its top.
  useEffect(() => {
    const box = log.current, last = box?.lastElementChild;
    if (!box || !messages.length) return;
    box.scrollTop = last?.classList.contains('tip-card') ? last.offsetTop - 12 : box.scrollHeight;
  }, [messages, waiting, open]);
  useEffect(() => () => abort.current?.abort(), []);

  // The owner sees the button even while it is switched off or not set up, to see why.
  const visible = status && (status.available || (session.admin && status.access));
  if (!visible) return null;

  function close() {
    setOpen(false);
    launcher.current?.focus();
  }

  async function send(text) {
    const question = text.trim();
    if (!question || busy) return;
    if (!status.available) { setNotice(status.configured ? 'The assistant is switched off. Turn it on in the owner workspace.' : 'The assistant needs an Anthropic API key on the website server before it can answer.'); return; }
    const history = [...messages, { role: 'user', content: question }];
    // Tips are not part of the conversation with the assistant.
    const conversation = history.filter(m => m.role === 'user' || m.role === 'assistant');
    setMessages(history);
    setDraft('');
    if (input.current) input.current.style.height = '';
    setNotice('');
    busyRef.current = true;
    setBusy(true);
    setWaiting(true);
    const controller = new AbortController();
    abort.current = controller;
    let answer = '';
    try {
      const response = await fetch(`${API_BASE}/account/assistant`, {
        method: 'POST', credentials: 'include', cache: 'no-store', signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: conversation.slice(-12), markets: games.length ? games : undefined,
          footballMarkets: games.includes('vfootball') && football.length ? football : undefined }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || 'The assistant could not answer. Please try again.');
      }
      const reader = response.body.getReader(), decoder = new TextDecoder();
      setMessages(current => [...current, { role: 'assistant', content: '' }]);
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        if (answer) setWaiting(false);
        const shown = answer;
        setMessages(current => [...current.slice(0, -1), { role: 'assistant', content: shown }]);
      }
      if (!answer.trim()) {
        setMessages(current => current.slice(0, -1));
        throw new Error('No answer came back. Please ask again.');
      }
    } catch (error) {
      if (error.name !== 'AbortError') {
        // Take the unanswered question back off the chat so the conversation stays in turns.
        if (!answer.trim()) { setMessages(current => current.filter((m, i) => !(i === current.length - 1 && m.role === 'user' && m.content === question))); setDraft(question); }
        setNotice(error.message);
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
      setWaiting(false);
      abort.current = null;
      apiRequest('/account/assistant').then(setStatus).catch(() => {});
    }
  }

  function newChat() {
    abort.current?.abort();
    setMessages([]);
    setNotice('');
    input.current?.focus();
  }

  const left = status.remaining;
  return <>
    <button ref={launcher} type="button" className={`assistant-launcher${open ? ' is-open' : ''}`} aria-expanded={open} aria-controls="assistant-panel"
      onClick={() => (open ? close() : setOpen(true))}>
      <i className="assistant-face" aria-hidden="true">{open
        ? <svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg>
        : <img src={host} alt="" draggable="false" />}</i>
      <span>{open ? 'Close assistant' : 'Ask the assistant'}</span>
      {!open && unseen > 0 && <b className="assistant-badge" aria-label={`${unseen} new ${unseen === 1 ? 'tip' : 'tips'}`}>{unseen > 9 ? '9+' : unseen}</b>}
    </button>
    {open && <div className="assistant-backdrop" aria-hidden="true" onClick={close} />}
    {open && <section ref={panel} id="assistant-panel" className={`assistant-panel${moving ? ' is-moving' : ''}`} style={placed} role="dialog" aria-modal="false" aria-labelledby="assistant-title"
      onKeyDown={event => { if (event.key === 'Escape') close(); }}>
      {wide && CORNERS.map(corner => <span key={corner} className={`assistant-resize is-${corner}`} aria-hidden="true"
        onPointerDown={event => startGesture(event, corner)} {...gestureEvents} />)}
      <header className="assistant-head" title={wide ? 'Drag to move. Double-click to put it back.' : undefined}
        onPointerDown={event => startGesture(event, 'move')} {...gestureEvents}
        onDoubleClick={event => { if (wide && !event.target.closest('button')) resetLayout(); }}>
        <img className="assistant-host" src={host} alt="" draggable="false" />
        <div className="assistant-title"><h2 id="assistant-title">Emmy Assistant</h2><p>Draws are random</p></div>
        <div className="assistant-head-actions">
          <button type="button" className="assistant-tips-toggle" aria-pressed={autoTips} aria-label={`Auto tips: ${autoTips ? 'On' : 'Off'}`}
            title={autoTips ? `A tip for ${gameNames(games)} appears every new draw. Tap to turn off.` : 'Turn on for a free tip every draw.'}
            onClick={() => setAutoTips(on => !on)}>
            <i aria-hidden="true" />Tips {autoTips ? 'on' : 'off'}
          </button>
          <button type="button" className="assistant-close" aria-label="Close assistant" onClick={close}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
      </header>
      <div className="assistant-games" role="group" aria-label="Games to get suggestions for (pick one or more)">
        {gameChoices.map(([id, name]) => <button type="button" key={id || 'all'} aria-pressed={id ? games.includes(id) : !games.length} disabled={busy}
          onClick={() => pickGame(id)}>{name}</button>)}
      </div>
      {games.includes('vfootball') && <div className="assistant-games is-football" role="group" aria-label="Virtual Football predictions to get (pick one or more)">
        {FOOTBALL.map(([id, name]) => <button type="button" key={id || 'all'} aria-pressed={id ? football.includes(id) : !football.length} disabled={busy}
          onClick={() => pickFootball(id)}>{name}</button>)}
      </div>}
      <div className="assistant-log" ref={log} aria-live="polite">
        {!messages.length && <div className="assistant-empty">
          <h3>Hi{session.user?.name ? ` ${String(session.user.name).split(' ')[0]}` : ''}! What do you want to play?</h3>
          <p>{covers?.length === 1 ? 'Ask me' : 'Pick one or more games above, then ask me'} what to play, how your sessions went, or how a feature works.</p>
          <div className="assistant-starters">{STARTERS.filter(text => (betting || !/automation/.test(text)) && (covers?.length !== 1 || !/Which market/.test(text))).map(starter => <button type="button" key={starter} disabled={busy} onClick={() => send(starter)}>{starter}</button>)}</div>
        </div>}
        {messages.map((message, i) => {
          if (message.role === 'ftip') return <FootballTipCard key={i} football={message.football} fresh={i === messages.length - 1} />;
          if (message.role === 'tip') return <TipCard key={i} draw={message.draw} tips={message.tips} tip={message.tip} extension={message.extension} until={message.until} fresh={i === messages.length - 1} />;
          if (!message.content) return null;
          if (message.role === 'user') return <div key={i} className="assistant-message is-user"><p>{message.content}</p></div>;
          const last = i === messages.findLastIndex(m => m.role === 'assistant');
          const { text, next } = splitAnswer(message.content, busy && last);
          return <React.Fragment key={i}>
            {text && <div className="assistant-message is-assistant"><Answer text={text} /></div>}
            {last && !busy && next.length > 0 && <div className="assistant-next" aria-label="Suggested questions">
              {next.map(question => <button type="button" key={question} onClick={() => send(question)}>{question}</button>)}
            </div>}
          </React.Fragment>;
        })}
        {waiting && <div className="assistant-message is-assistant is-thinking" role="status"><span className="assistant-dots" aria-hidden="true"><i /><i /><i /></span>Checking the history…</div>}
      </div>
      {notice && <p className="assistant-notice" role="alert">{notice}</p>}
      <form className="assistant-form" onSubmit={event => { event.preventDefault(); send(draft); }}>
        <label htmlFor="assistant-input" className="assistant-sr">Your question</label>
        <textarea id="assistant-input" ref={input} rows={1} maxLength={1000} value={draft} placeholder="Ask me anything…"
          onChange={event => { setDraft(event.target.value); const box = event.target; box.style.height = 'auto'; box.style.height = `${box.scrollHeight + 2}px`; }}
          onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); send(draft); } }} />
        <button type="submit" className="btn btn-primary" disabled={busy || !draft.trim()}>{busy ? 'Answering…' : 'Send'}</button>
      </form>
      <div className="assistant-foot"><p>{left} of {status.limit} questions left today</p>
        {messages.length > 0 && <button type="button" className="assistant-text-button" onClick={newChat}>New chat</button>}</div>
    </section>}
  </>;
}

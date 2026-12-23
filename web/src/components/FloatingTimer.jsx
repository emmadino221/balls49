import React, { useEffect, useRef, useState } from 'react';
import DrawTimer from './DrawTimer.jsx';
import './logic-board.css';

const KEY = 'statsTimerPlace', EDGE = 8, STEP = 24;
const saved = () => { try { const p = JSON.parse(localStorage.getItem(KEY)); return Number.isFinite(p?.x) && Number.isFinite(p?.y) ? p : null; } catch { return null; } };

// The draw countdown, always on screen: drag it anywhere, or move it with the arrow keys.
// The place is remembered on this device and kept inside the window.
export default function FloatingTimer() {
  const box = useRef(null), grab = useRef(null);
  const [place, setPlace] = useState(saved);   // null: its usual corner
  const inside = (x, y) => {
    const { offsetWidth: w, offsetHeight: h } = box.current, page = document.documentElement;
    const menu = document.querySelector('.app-mobile-bottom-nav')?.offsetHeight || 0;   // phones: stay above the bottom menu
    return { x: Math.max(EDGE, Math.min(x, page.clientWidth - w - EDGE)), y: Math.max(EDGE, Math.min(y, window.innerHeight - menu - h - EDGE)) };
  };
  const keep = p => { setPlace(p); try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* it still moves */ } };
  useEffect(() => {
    const fit = () => setPlace(p => p && inside(p.x, p.y));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  const down = e => {
    if (e.button) return;
    const r = box.current.getBoundingClientRect();
    grab.current = { x: e.clientX - r.left, y: e.clientY - r.top };
    box.current.setPointerCapture(e.pointerId);
  };
  const move = e => { if (grab.current) setPlace(inside(e.clientX - grab.current.x, e.clientY - grab.current.y)); };
  const up = e => { if (!grab.current) return; const g = grab.current; grab.current = null; keep(inside(e.clientX - g.x, e.clientY - g.y)); };
  const key = e => {
    const by = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] }[e.key];
    if (!by) return;
    e.preventDefault();
    const r = box.current.getBoundingClientRect();
    keep(inside(r.left + by[0], r.top + by[1]));
  };
  return <div ref={box} className="float-timer" style={place ? { left: place.x, top: place.y, bottom: 'auto' } : undefined}
    tabIndex={0} role="group" aria-label="Draw countdown. Drag it, or use the arrow keys, to move it." title="Drag to move"
    onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { grab.current = null; }} onKeyDown={key}>
    <i className="float-grip" aria-hidden="true" /><DrawTimer bar />
  </div>;
}

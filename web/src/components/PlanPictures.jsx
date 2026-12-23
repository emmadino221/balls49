import React, { useEffect, useRef, useState } from 'react';
import { planScenes } from '../plan-pictures.js';
import './plan-pictures.css';

const short = v => `₦${v >= 1e6 ? `${(v / 1e6).toFixed(v < 1e7 ? 1 : 0)}m` : v >= 1e4 ? `${Math.round(v / 1e3)}k` : v >= 1e3 ? `${(v / 1e3).toFixed(1).replace(/\.0$/, '')}k` : Math.round(v * 100) / 100}`;
const full = v => `₦${v.toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;
const MARKS = { win: <path d="m6 12.5 4 4 8-9" />, loss: <path d="m7 7 10 10M17 7 7 17" />, lost: <path d="m7 7 10 10M17 7 7 17" />, pause: <path d="M9 7v10M15 7v10" />, bet: <path d="M6 12h12m-5-5 5 5-5 5" /> };
const WORDS = { win: 'Won', loss: 'Lost', lost: 'Bet lost', pause: 'Pause', bet: 'Bet' };

function Draws({ items }) {
  return <ol className="pp-draws">{items.map((item, i) => <li key={i} className={`is-${item.kind}`} style={{ '--turn': i }}>
    <svg viewBox="0 0 24 24" aria-hidden="true">{MARKS[item.kind]}</svg><b>{WORDS[item.kind]}</b>{item.amount > 0 && <span>{short(item.amount)}</span>}</li>)}</ol>;
}

// The game plan as four pictures in a pop-up, one at a time. path: the money put down at each attempt.
export default function PlanPictures({ name, plan, path, rows, supported, onClose }) {
  const dialog = useRef(null), [at, setAt] = useState(0);
  useEffect(() => { if (!dialog.current.open) dialog.current.showModal(); dialog.current.querySelector('.pp-next').focus(); }, []);
  const scenes = planScenes(plan, path), { waitLosses: wait, pauseLosses: pause } = plan;
  const reserve = rows.at(-1).reserve, biggest = rows.at(-1).total;
  const steps = [
    { tab: 'Enter', title: wait ? `Wait for ${wait} ${wait === 1 ? 'loss' : 'losses'}, then bet` : 'After a win, bet the next pick', picture: <Draws items={scenes.enter} />,
      text: wait ? 'Only watch at first. Start counting after a win. Do not bet yet.' : 'Only watch at first. When a pick wins, bet the next one.' },
    { tab: 'Pause', title: pause === 1 ? 'Bet lost? Stop betting' : `${pause} bets lost in a row? Stop betting`, picture: <Draws items={scenes.pause} />,
      text: 'Take a break here. If a bet wins before this, go back to your first stake.' },
    { tab: 'Resume', title: 'Wait for a win, then come back', picture: <Draws items={scenes.resume} />,
      text: `Only watch until a pick wins. ${wait ? `Then wait for ${wait} ${wait === 1 ? 'loss' : 'losses'} again. ` : ''}Your next bet carries on from your last stake.` },
    { tab: 'Stop', title: `Stop when ${full(reserve)} is gone`, picture: <ol className="pp-stakes">{rows.map(r => <li key={r.step} style={{ '--share': Math.max(.02, r.total / biggest), '--turn': r.step - 1 }}><span>{short(r.total)}</span><i /><b>{r.step}</b></li>)}</ol>,
      text: `Each column is one bet, after the one before it lost. ${rows.length === 1 ? 'One loss costs' : `${rows.length} losses cost`} ${full(reserve)}. Only use money you can lose.` },
  ];
  const step = steps[at], last = at === steps.length - 1;
  return <dialog ref={dialog} className="pp-dialog" aria-labelledby="pp-title" onClose={onClose} onClick={e => { if (e.target === dialog.current) dialog.current.close(); }}>
    <div className="pp-body">
      <header><h2 id="pp-title">{name} plan in pictures</h2><button type="button" className="pp-close" aria-label="Close" onClick={() => dialog.current.close()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button></header>
      <nav aria-label="Plan steps">{steps.map((s, i) => <button type="button" key={s.tab} aria-current={i === at ? 'step' : undefined} className={i < at ? 'is-done' : ''} onClick={() => setAt(i)}><span>{i + 1}</span>{s.tab}</button>)}</nav>
      <div className="pp-scene" aria-live="polite" key={at}><h3>{step.title}</h3>{step.picture}<p>{step.text}</p></div>
      <p className="pp-note">{supported ? 'Example draws. Past results do not promise future wins.' : 'Example only. This plan has not done well enough on newer results, so watch and do not bet it.'}</p>
      <footer><button type="button" className="btn btn-secondary" disabled={!at} onClick={() => setAt(at - 1)}>Back</button>
        <button type="button" className="btn pp-next" onClick={() => last ? dialog.current.close() : setAt(at + 1)}>{last ? 'Got it' : 'Next'}</button></footer>
    </div>
  </dialog>;
}

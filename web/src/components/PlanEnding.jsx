import React, { useState } from 'react';

const KEY = 'emmy-bet-plan-ending';
const idOf = item => `${item.kind}:${item.endsAt}`;
function hiddenIds() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } }

// A line under the header when something of the member's ends in the next days. Closing it hides it for that end date.
export default function PlanEnding({ items }) {
  const [hidden, setHidden] = useState(hiddenIds);
  const shown = (items || []).filter(item => !hidden.includes(idOf(item)));
  if (!shown.length) return null;
  const close = () => {
    const next = shown.map(idOf);
    setHidden(hidden.concat(next));
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* It comes back on the next page. */ }
  };
  return <aside className="plan-ending" aria-label="Plan ending soon"><div className="page-container">
    <p>{shown.map(item => <span key={idOf(item)}>Your {item.name} ends <strong>{item.when}</strong>. </span>)}</p>
    <a href="pricing.html">See how to renew</a>
    <button type="button" aria-label="Hide this message" onClick={close}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
  </div></aside>;
}

import React, { useEffect, useRef, useState } from 'react';
import './rule-tag.css';

// A short coloured tag naming the rule behind a pick (adaptive-rules.js TAGS). Hovering shows the
// longer name; on a phone, tapping opens it and tapping anywhere else (or Escape) closes it.
// tag: { short, long, tone: 'least' | 'most' | 'last', worst? } or null; worst is the rule's longest
// losing streak in this market since rule switching started.
export default function RuleTag({ tag }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = event => { if (!ref.current?.contains(event.target)) setOpen(false); };
    const escape = event => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', escape); };
  }, [open]);
  useEffect(() => setOpen(false), [tag?.short]);
  if (!tag?.short) return null;
  const tone = ['least', 'most', 'last', 'fast', 'slow', 'learn'].includes(tag.tone) ? tag.tone : 'last';
  const worst = Number.isInteger(tag.worst) ? tag.worst : null;
  return <span ref={ref} className={`rule-tag is-${tone}${open ? ' is-open' : ''}`}>
    <button type="button" aria-expanded={open} aria-label={`Prediction rule: ${tag.short}, ${tag.long}${worst !== null ? `, worst losing streak ${worst}` : ''}`} onClick={() => setOpen(v => !v)}>
      <i aria-hidden="true" />{tag.short}
    </button>
    <span className="rule-tag-tip" role="tooltip">{tag.long}{worst !== null && <small>Worst losing streak: <b>{worst}</b></small>}</span>
  </span>;
}

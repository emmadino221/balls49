import React from 'react';
import './prediction-insight.css';

// A share of the whole as a ring, 0 to 1, with an optional mark (what luck alone gives) and content in the middle.
export function Ring({ value, mark, size = 112, label, children }) {
  const r = 44, round = 2 * Math.PI * r, share = Math.max(0, Math.min(1, value || 0)), angle = (mark || 0) * 2 * Math.PI - Math.PI / 2;
  return <div className="pi-ring" style={{ width: size, height: size }} role="img" aria-label={label}>
    <svg viewBox="0 0 100 100" aria-hidden="true"><circle className="is-back" cx="50" cy="50" r={r} />
      {share > 0 && <circle className="is-value" cx="50" cy="50" r={r} strokeDasharray={`${share * round} ${round}`} transform="rotate(-90 50 50)" />}
      {mark > 0 && <line className="is-mark" x1={50 + 38 * Math.cos(angle)} y1={50 + 38 * Math.sin(angle)} x2={50 + 49 * Math.cos(angle)} y2={50 + 49 * Math.sin(angle)} />}</svg>
    <div>{children}</div></div>;
}

// Parts of a whole: [{ key, label, count, tone }]. The list beside it carries the names and numbers.
export function Donut({ parts, middle, caption }) {
  const total = parts.reduce((sum, p) => sum + p.count, 0), round = 2 * Math.PI * 40;
  let before = 0;
  return <div className="pi-donut"><div className="pi-ring" style={{ width: 150, height: 150 }}>
    <svg viewBox="0 0 100 100" aria-hidden="true"><circle className="is-back is-thick" cx="50" cy="50" r="40" />{total > 0 && parts.filter(p => p.count).map(p => {
      const length = p.count / total * round, gap = p.count === total ? 0 : 1.6, start = before; before += length;
      return <circle key={p.key} className={`is-thick tone-${p.tone}`} cx="50" cy="50" r="40" strokeDasharray={`${Math.max(.5, length - gap)} ${round}`} strokeDashoffset={-start} transform="rotate(-90 50 50)" />; })}</svg>
    <div><strong>{middle}</strong><span>{caption}</span></div></div>
    <ul>{parts.map(p => <li key={p.key}><i className={`tone-${p.tone}`} />{p.label}<b>{p.count}</b></li>)}</ul></div>;
}

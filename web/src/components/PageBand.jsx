import React from 'react';
import { HeroBoard } from './HomeHero.jsx';
import './clean-pages.css';

// The green heading shared by the data pages: title and one line on the left, the page's live fact on the right.
export default function PageBand({ title, text, balls, children }) {
  return <header className="cp-band">
    <HeroBoard balls={balls} />
    <div className="cp-wrap cp-band-row"><div className="cp-band-copy"><h1>{title}</h1><p>{text}</p></div>{children && <div className="cp-band-side">{children}</div>}</div>
  </header>;
}

// One button per game. `items` is [id, name] pairs.
export function GameTabs({ items, value, onChange, label = 'Choose a game', disabled }) {
  return <div className="cp-tabs" role="group" aria-label={label}>{items.map(([id, name]) =>
    <button type="button" key={id} aria-pressed={value === id} disabled={disabled} onClick={() => onChange(id)}>{name}</button>)}</div>;
}

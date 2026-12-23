import React from 'react';
import { useCountdown } from '../draw-clock.js';
import './market-dashboard.css';

// The countdown to the next draw. bar: one slim line instead of the large box.
export default function DrawTimer({ bar = false }) {
  const { drawId, seconds, live, text } = useCountdown();
  return <div className={`ld-clock${bar ? ' is-bar' : ''}${seconds !== null && seconds <= 10 ? ' is-final' : ''}`} role="group" aria-label="Time left until the next draw">
    <span>{drawId ? `Next draw #${drawId}` : 'Waiting for the live clock…'}</span>
    <strong aria-live="off">{text}</strong>
    <small className={live ? 'is-live' : ''}><i />{live ? 'Live' : 'Connecting'}</small>
  </div>;
}

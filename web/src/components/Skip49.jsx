import React from 'react';
import './skip-49.css';

// Rainbow's Last win logic skips the draw after one with ball 49 (adaptive-rules.js skips49).
export default function Skip49() {
  return <span className="skip-49"><span className="ball-number ball-yellow" aria-hidden="true">49</span>
    <span className="skip-49-text"><strong>Skipped because of 49</strong><small>49 came out in the draw before</small></span></span>;
}

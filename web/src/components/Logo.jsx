import React from 'react';

export default function Logo({ className = '' }) {
  return <a className={`site-logo ${className}`.trim()} href="index.html" aria-label="Emmy-Bet home">emmy<span>-</span>bet</a>;
}

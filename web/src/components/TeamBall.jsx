import React, { useEffect, useState } from 'react';

// NBA team logos, by the letters ESPN's picture address uses and the team's nickname. (The NBA's own address refuses some browsers.) The nickname
// is checked too, because a EuroLeague club can have the same letters. Shown only to say who is playing.
const LOGOS = {
  ATL: ['atl', 'Hawks'], BOS: ['bos', 'Celtics'], CLE: ['cle', 'Cavaliers'], NOP: ['no', 'Pelicans'], CHI: ['chi', 'Bulls'], DAL: ['dal', 'Mavericks'],
  DEN: ['den', 'Nuggets'], GSW: ['gs', 'Warriors'], HOU: ['hou', 'Rockets'], LAC: ['lac', 'Clippers'], LAL: ['lal', 'Lakers'], MIA: ['mia', 'Heat'],
  MIL: ['mil', 'Bucks'], MIN: ['min', 'Timberwolves'], BKN: ['bkn', 'Nets'], NYK: ['ny', 'Knicks'], ORL: ['orl', 'Magic'], IND: ['ind', 'Pacers'],
  PHI: ['phi', '76ers'], PHX: ['phx', 'Suns'], POR: ['por', 'Blazers'], SAC: ['sac', 'Kings'], SAS: ['sa', 'Spurs'], OKC: ['okc', 'Thunder'],
  TOR: ['tor', 'Raptors'], UTA: ['utah', 'Jazz'], MEM: ['mem', 'Grizzlies'], WAS: ['wsh', 'Wizards'], DET: ['det', 'Pistons'], CHA: ['cha', 'Hornets']
};
const logoOf = (short, name) => (LOGOS[short] && String(name).endsWith(LOGOS[short][1]) ? `https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500/${LOGOS[short][0]}.png&w=200&h=200` : null);

// Each NBA team's main colour, for the coloured basketball shown when there is no logo or it cannot be loaded.
const COLOURS = {
  ATL: '#c8102e', BOS: '#007a33', BKN: '#2b2f33', CHA: '#1d1160', CHI: '#ba0c2f', CLE: '#860038', DAL: '#0053bc', DEN: '#0e2240',
  DET: '#1d42ba', GSW: '#1d428a', HOU: '#ce1141', IND: '#002d62', LAC: '#c8102e', LAL: '#552583', MEM: '#3d5a94', MIA: '#98002e',
  MIL: '#00471b', MIN: '#0c2340', NOP: '#0c2340', NYK: '#d6490f', OKC: '#0069a8', ORL: '#0068b0', PHI: '#006bb6', PHX: '#4b2a86',
  POR: '#b3202e', SAC: '#5a2d81', SAS: '#3a4248', TOR: '#b4122f', UTA: '#4a2c83', WAS: '#002b5c'
};
const OTHERS = ['#0f5f3c', '#8a1c33', '#1f4b99', '#6a2c70', '#8a4b08', '#1a5b66', '#394150', '#7a1f1f'];
const colourOf = short => COLOURS[short] || OTHERS[[...String(short || '?')].reduce((sum, letter) => sum + letter.charCodeAt(0), 0) % OTHERS.length];

export default function TeamBall({ short, name, size = 'md' }) {
  const logo = logoOf(short, name), [failed, setFailed] = useState(null);
  useEffect(() => setFailed(null), [logo]);
  if (logo && failed !== logo) return <span className={`bk-ball bk-logo bk-ball-${size}`} aria-hidden="true">
    <img src={logo} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(logo)} />
  </span>;
  const text = short || String(name || '?').slice(0, 3).toUpperCase();
  return <span className={`bk-ball bk-ball-${size}`} aria-hidden="true">
    <svg viewBox="0 0 60 60">
      <circle cx="30" cy="30" r="29" fill={colourOf(text)} />
      <g fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth="1.6">
        <path d="M30 1v58M1 30h58M9.5 9.5c11 11 11 30 0 41M50.5 9.5c-11 11-11 30 0 41" />
      </g>
      <circle cx="30" cy="30" r="28.2" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="1.6" />
      <text x="30" y="30" dy=".36em" textAnchor="middle" fill="#fff" fontSize={text.length > 3 ? 15 : 19} fontWeight="800" stroke={colourOf(text)} strokeWidth="5" paintOrder="stroke" strokeLinejoin="round">{text}</text>
    </svg>
  </span>;
}

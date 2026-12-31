// Small helpers shared by the basketball page parts. `p` is a saved prediction (basketball-service.js).
// Its `homeWin` is the home team's chance; `home` and `away` are the team names.
export const tipOff = value => new Date(value).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function clock(milliseconds) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000)), two = value => String(value).padStart(2, '0');
  const days = Math.floor(seconds / 86400);
  return `${days ? `${days}d ` : ''}${two(Math.floor(seconds % 86400 / 3600))}:${two(Math.floor(seconds % 3600 / 60))}:${two(seconds % 60)}`;
}

export const winnerLabel = p => `${p.winner.pick === 'HOME' ? p.home : p.away} to win`;
export const totalLabel = p => `${p.total.pick === 'OVER' ? 'Over' : 'Under'} ${p.total.line} points`;

// The surer of the two picks of a game not finished yet, or null.
export function bestPick(p) {
  if (p?.outcome !== 'PENDING') return null;
  return p.winner.probability >= p.total.probability ? { label: winnerLabel(p), probability: p.winner.probability } : { label: totalLabel(p), probability: p.total.probability };
}

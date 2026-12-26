// How often a price has won: the band it falls in, from the collector's count of finished matches.
// Bands are [from, to, matches, won]; `to` is not included. Null until the band has enough matches.
export const LEAST_MATCHES = 200;
export function priceRate(bands, price) {
  const band = Number.isFinite(price) && Array.isArray(bands) ? bands.find(([from, to]) => price >= from && price < to) : null;
  if (!band || band[2] < LEAST_MATCHES) return null;
  const [from, to, matches, won] = band, share = won / matches;
  // "Often" is 55% or more, and above half even after allowing for luck in the count: 51% is close to a coin toss.
  const often = share >= .55 && share - 1.96 * Math.sqrt(share * (1 - share) / matches) > .5;
  return { percent: Math.round(share * 100), matches, often, from: Math.max(from, 1.01).toFixed(2), to: to >= 10000 ? 'any higher price' : (to - .01).toFixed(2) };
}

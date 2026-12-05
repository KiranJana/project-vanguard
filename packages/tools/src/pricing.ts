/** Price grid used by autotune: 1 g steps under 100 g, 5 g steps from 100 g, never under 10 g. */
export const snapCost = (cost: number): number => {
  const step = cost < 100 ? 1 : 5;
  return Math.max(10, Math.round(cost / step) * step);
};
const up = (cost: number): number => snapCost(cost < 100 ? cost + 1 : cost + 5);
const down = (cost: number): number => snapCost(cost <= 100 ? cost - 1 : cost - 5);

/**
 * Next cost for one unit: `scaled` is the proposed (rescaled, unrounded) price. An out-of-band unit always moves at
 * least one grid step the right way (favor high → dearer, low → cheaper), so the average-price rescale and the
 * rounding cannot freeze it in place.
 */
export function nextCost(cost: number, scaled: number, favor: number): number {
  const c = snapCost(scaled);
  if (favor >= 0.4 && favor <= 0.6) return c;
  if (favor > 0.5) return c > cost ? c : up(cost);
  return c < cost ? c : down(cost);
}

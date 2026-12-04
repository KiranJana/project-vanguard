import type { Unit } from './types';

export interface SpatialIndex { bySide: [Unit[], Unit[]] }

const byXThenId = (a: Unit, b: Unit): number => a.x - b.x || a.id - b.id;

/** Per-side arrays sorted by x (ties by id). A total order, so the result is deterministic. */
export function buildIndex(units: readonly Unit[]): SpatialIndex {
  const bySide: [Unit[], Unit[]] = [[], []];
  for (const u of units) bySide[u.side].push(u);
  bySide[0].sort(byXThenId);
  bySide[1].sort(byXThenId);
  return { bySide };
}

/** First index whose x >= value. */
export function lowerBound(arr: readonly Unit[], value: number): number {
  let lo = 0, hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid]!.x < value) lo = mid + 1; else hi = mid;
  }
  return lo;
}

/** Enemy with the smallest |dx| to `unit` (ties → lower id), or null if none within maxDx. */
export function nearestEnemy(index: SpatialIndex, unit: Unit, maxDx: number): Unit | null {
  const arr = index.bySide[unit.side === 0 ? 1 : 0];
  const i = lowerBound(arr, unit.x);
  // Right candidate: arr[i] is the lowest id among units at that exact x (sorted x, then id).
  const right = arr[i];
  // Left candidate: walk to the start of the run of equal x to get its lowest id.
  let j = i - 1;
  while (j > 0 && arr[j - 1]!.x === arr[i - 1]!.x) j--;
  const left = i > 0 ? arr[j] : undefined;
  let best: Unit | undefined;
  if (left && right) {
    const dl = unit.x - left.x, dr = right.x - unit.x;
    best = dl < dr ? left : dr < dl ? right : (left.id < right.id ? left : right);
  } else {
    best = left ?? right;
  }
  if (!best || Math.abs(best.x - unit.x) > maxDx) return null;
  return best;
}

/** Units of `side` whose x lies within [x - r, x + r]. */
export function unitsWithin(index: SpatialIndex, side: 0 | 1, x: number, r: number): Unit[] {
  const arr = index.bySide[side];
  const out: Unit[] = [];
  for (let i = lowerBound(arr, x - r); i < arr.length && arr[i]!.x <= x + r; i++) out.push(arr[i]!);
  return out;
}

/**
 * Enemy with the smallest 2D distance to `unit` (ties → lower id), or null if none within maxDist.
 * Walks outward from unit.x in |dx| order and stops once |dx| alone exceeds the best distance.
 */
export function nearestEnemy2D(index: SpatialIndex, unit: Unit, maxDist: number, ok?: (e: Unit) => boolean, depthWeight = 1): Unit | null {
  const arr = index.bySide[unit.side === 0 ? 1 : 0];
  let l = lowerBound(arr, unit.x) - 1, r = l + 1;
  const max2 = maxDist * maxDist, w2 = depthWeight * depthWeight;
  let best: Unit | null = null, bestRank = Infinity;
  while (l >= 0 || r < arr.length) {
    const dl = l >= 0 ? unit.x - arr[l]!.x : Infinity;
    const dr = r < arr.length ? arr[r]!.x - unit.x : Infinity;
    const left = dl <= dr;
    const dx = left ? dl : dr;
    if (dx * dx > max2 || dx * dx > bestRank) break; // rank >= dx², so nothing further out can win
    const e = left ? arr[l--]! : arr[r++]!;
    if (ok && !ok(e)) continue;
    const dz = e.z - unit.z;
    if (dx * dx + dz * dz > max2) continue; // sight is true distance
    const rank = dx * dx + w2 * dz * dz;
    if (rank < bestRank || (rank === bestRank && best !== null && e.id < best.id)) { best = e; bestRank = rank; }
  }
  return best;
}

/** Units of `side` within distance r of (x, z), in x order. */
export function unitsWithinCircle(index: SpatialIndex, side: 0 | 1, x: number, z: number, r: number): Unit[] {
  const r2 = r * r;
  return unitsWithin(index, side, x, r).filter((u) => (u.x - x) * (u.x - x) + (u.z - z) * (u.z - z) <= r2);
}

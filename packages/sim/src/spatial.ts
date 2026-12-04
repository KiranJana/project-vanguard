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

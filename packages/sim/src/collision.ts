import { baseFront } from './state';
import type { Content, Unit } from './types';

const byXThenId = (a: Unit, b: Unit): number => a.x - b.x || a.id - b.id;

/**
 * Units are circles: every overlapping pair (either side) is pushed apart along the line between them.
 * The bigger unit moves less. Exact overlaps split on z (lower in sort order goes -z). Allies crowd into
 * ranks and enemies block each other, which is what turns a stream of units into a battle line.
 *
 * Jacobi passes: each iteration reads frozen positions, sums every pair's push into per-unit deltas, and only
 * then moves the units, so the result never depends on which pair was visited first. Pair order is a total
 * order (x, then id) so it is deterministic. Units stay on the field: z within the lane, x between the base fronts.
 */
export function separate(units: readonly Unit[], content: Content): void {
  const n = units.length;
  if (n < 2) return;
  const { rules } = content;
  const radius = (u: Unit): number => content.units[u.defId]!.radius;
  let maxR = 0;
  for (const u of units) maxR = Math.max(maxR, radius(u));
  const halfW = rules.laneWidth / 2;
  const xMin = baseFront(content, 0), xMax = baseFront(content, 1);
  const ddx = new Float64Array(n), ddz = new Float64Array(n);

  for (let it = 0; it < rules.separationIterations; it++) {
    const arr = [...units].sort(byXThenId);
    ddx.fill(0); ddz.fill(0);
    for (let i = 0; i < n; i++) {
      const a = arr[i]!, ra = radius(a);
      for (let j = i + 1; j < n; j++) {
        const b = arr[j]!;
        const dx = b.x - a.x;
        if (dx >= ra + maxR) break;
        const rb = radius(b), min = ra + rb, dz = b.z - a.z, d2 = dx * dx + dz * dz;
        if (d2 >= min * min) continue;
        let nx = 0, nz = 1, d = 0;
        if (d2 > 0) { d = Math.sqrt(d2); nx = dx / d; nz = dz / d; }
        const push = min - d, wa = (push * rb) / min, wb = (push * ra) / min;
        ddx[i]! -= nx * wa; ddz[i]! -= nz * wa;
        ddx[j]! += nx * wb; ddz[j]! += nz * wb;
      }
    }
    for (let i = 0; i < n; i++) {
      const u = arr[i]!;
      const lim = Math.max(0, halfW - radius(u));
      u.z = Math.min(lim, Math.max(-lim, u.z + ddz[i]!));
      u.x = Math.min(xMax, Math.max(xMin, u.x + ddx[i]!));
    }
  }
}

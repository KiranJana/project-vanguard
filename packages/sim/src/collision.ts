import type { Content, Unit } from './types';

const byXThenId = (a: Unit, b: Unit): number => a.x - b.x || a.id - b.id;

/**
 * Units are circles: every overlapping pair (either side) is pushed apart along the line between them.
 * The bigger unit moves less. Exact overlaps split on z (lower in sort order goes -z). Allies crowd into
 * ranks and enemies block each other, which is what turns a stream of units into a battle line.
 * Pair order is a total order (x, then id) so the result is deterministic.
 */
export function separate(units: readonly Unit[], content: Content): void {
  if (units.length < 2) return;
  const { rules } = content;
  const radius = (u: Unit): number => content.units[u.defId]!.radius;
  let maxR = 0;
  for (const u of units) maxR = Math.max(maxR, radius(u));
  const halfW = rules.laneWidth / 2;

  for (let it = 0; it < rules.separationIterations; it++) {
    const arr = [...units].sort(byXThenId);
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i]!, ra = radius(a);
      for (let j = i + 1; j < arr.length; j++) {
        const b = arr[j]!;
        const dx = b.x - a.x;
        if (dx >= ra + maxR) break;
        const rb = radius(b), min = ra + rb, dz = b.z - a.z, d2 = dx * dx + dz * dz;
        if (d2 >= min * min) continue;
        let nx = 0, nz = 1, d = 0;
        if (d2 > 0) { d = Math.sqrt(d2); nx = dx / d; nz = dz / d; }
        const push = min - d, wa = (push * rb) / min, wb = (push * ra) / min;
        a.x -= nx * wa; a.z -= nz * wa;
        b.x += nx * wb; b.z += nz * wb;
      }
    }
    for (const u of units) {
      const lim = Math.max(0, halfW - radius(u));
      u.z = Math.min(lim, Math.max(-lim, u.z));
      u.x = Math.min(rules.laneLength, Math.max(0, u.x));
    }
  }
}

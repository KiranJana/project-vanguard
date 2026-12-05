import type { Content } from '@vanguard/sim';

/**
 * Cross-field sanity checks the schema cannot express. Applied to the shipped content (validate-content and the
 * content test), not inside parseContent: the frozen mechanics fixture deliberately breaks some of them (towers off).
 */
export function semanticErrors(c: Content): string[] {
  const r = c.rules, errors: string[] = [];
  const maxRange = Math.max(...Object.values(c.units).map((u) => u.range));
  const longest = Object.values(c.units).find((u) => u.range === maxRange)!;
  if (r.towerRange <= maxRange) errors.push(`rules.towerRange ${r.towerRange} must outrange every unit (${longest.id} has ${maxRange})`);
  if (r.towerFalloffStartTicks >= r.towerFalloffEndTicks) errors.push(`rules.towerFalloffStartTicks ${r.towerFalloffStartTicks} must be before towerFalloffEndTicks ${r.towerFalloffEndTicks}`);
  if (r.baseFrontOffset * 2 >= r.laneLength) errors.push(`rules.baseFrontOffset ${r.baseFrontOffset} leaves no field on a ${r.laneLength} lane`);
  if (r.baseHalfWidth > r.laneWidth / 2) errors.push(`rules.baseHalfWidth ${r.baseHalfWidth} is wider than half the lane (${r.laneWidth / 2})`);
  if (r.maxIncomeTenths > 0 && r.maxIncomeTenths < r.baseIncomeTenths) errors.push(`rules.maxIncomeTenths ${r.maxIncomeTenths} is below baseIncomeTenths ${r.baseIncomeTenths}`);
  return errors;
}

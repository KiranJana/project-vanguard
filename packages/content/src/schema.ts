import { z } from 'zod';
import type { FactionDef, Rules, UnitDef } from '@vanguard/sim';

const int0 = z.number().int().min(0);
const int1 = z.number().int().min(1);

export const unitSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9-]*$/),
  name: z.string().min(1),
  role: z.string().min(1),
  hotkey: z.string().length(1),
  color: z.string().regex(/^#[0-9a-f]{6}$/),
  cost: int1, supply: int1, incomeBoostTenths: int0,
  hp: int1, armor: z.enum(['light', 'armored']), dmgVsLight: int0, dmgVsArmored: int0,
  cooldownTicks: int1, range: int0, speed: int0,
  radius: int1, projectileSpeed: int0,
  aoeRadius: int0, heal: int0,
}).strict() satisfies z.ZodType<UnitDef>;

export const rulesSchema = z.object({
  tickHz: z.literal(30),
  startGold: int0, baseIncomeTenths: int0, maxIncomeTenths: int0, incomeIntervalTicks: int1,
  firstWaveTicks: int1, waveIntervalTicks: int1, supplyCap: int1,
  laneLength: int1, laneWidth: int1, baseHp: int1, baseFrontOffset: int0,
  sightRange: int1, timeLimitTicks: int1,
  formationSpacing: int1, separationIterations: z.number().int().min(0).max(4), holdAggro: int0, rallyOffset: int0, siegeBlockRange: int0, baseHalfWidth: int1, siegeSpread: z.boolean(), siegeDamagePct: int1, lateralSteerPct: z.number().int().min(1).max(100), targetDepthWeight: z.number().min(1).max(6),
  towerDamage: int0, towerCooldownTicks: int1, towerRange: int0,
  towerFalloffStartTicks: int0, towerFalloffEndTicks: int0,
  damageVariancePct: z.number().int().min(0).max(50),
}).strict() satisfies z.ZodType<Rules>;

export const factionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  roster: z.array(z.string()).min(1),
}).strict() satisfies z.ZodType<FactionDef>;

export const unitsSchema = z.array(unitSchema).min(1);

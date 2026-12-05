// Shared domain types. The sim owns them; content validates JSON into them; game and tools read them.

export type Side = 0 | 1;
export type Armor = 'light' | 'armored';

export interface UnitDef {
  id: string; name: string; role: string; hotkey: string; color: string; // color "#rrggbb"
  cost: number; supply: number; incomeBoostTenths: number;            // +0.1 g/s per point
  hp: number; armor: Armor; dmgVsLight: number; dmgVsArmored: number;
  cooldownTicks: number; range: number; speed: number;                // speed: lane units / second
  radius: number; projectileSpeed: number;                            // 0 = instant (melee)
  aoeRadius: number; heal: number;                                    // 0 = none
}

export interface Rules {
  tickHz: 30; startGold: number; baseIncomeTenths: number; incomeIntervalTicks: number;
  /** Income ceiling in tenths of a gold per second: spawn-time boosts stop adding past it (0 = uncapped). Keeps late-game
   *  income from outgrowing the supply cap, which is what lets a beaten side rebuy everything every wave. */
  maxIncomeTenths: number;
  firstWaveTicks: number; waveIntervalTicks: number; supplyCap: number;
  laneLength: number; laneWidth: number; baseHp: number; baseFrontOffset: number;
  sightRange: number; timeLimitTicks: number;
  /** Wave formation: units spawn in ranks this far apart, as many columns as fit across laneWidth. */
  formationSpacing: number;
  /** Overlap-resolution passes per tick (units are circles that push each other apart). */
  separationIterations: number;
  /** Hold/fall back: units engage only enemies up to this far beyond their stance line. */
  holdAggro: number;
  /** Fall back: the rally line sits this far in front of the side's own base front. */
  rallyOffset: number;
  /** Siege: a (non-healer) unit within range of the enemy base front hits the base only while no enemy unit stands within
   *  max(siegeBlockRange, its own range) of it. Defenders at the gate must be beaten first; unopposed attackers break the wall. */
  siegeBlockRange: number;
  /** Half the depth (z) of a fortress front: the gatehouse and flank towers span ±baseHalfWidth, and sieging units spread over it. */
  baseHalfWidth: number;
  /** Marching on an undefended wall, units spread out to their own slot across the lane depth instead of piling onto one spot. */
  siegeSpread: boolean;
  /** Wall hits deal this percent of the attacker's vs-armored damage (100 = as is), so a broken defence actually falls. */
  siegeDamagePct: number;
  /** Chasing a target, a unit's sideways (z) step is capped at this percent of its full step, so armies close as lines, not a ball. */
  lateralSteerPct: number;
  /** Target choice weighs sideways (z) distance this many times over lane (x) distance, so units fight the enemy in front of them. Sight stays true distance. */
  targetDepthWeight: number;
  /** Each base has a tower that shoots the nearest enemy within towerRange of its base front (0 damage = off). */
  towerDamage: number; towerCooldownTicks: number; towerRange: number;
  /** Escalation: tower damage fades linearly to 0 between these ticks, so late game turns decisive. */
  towerFalloffStartTicks: number; towerFalloffEndTicks: number;
  /** Each unit hit rolls ±this percent of its base damage (seeded; 0 = exact). */
  damageVariancePct: number;
}

export interface FactionDef { id: string; name: string; roster: string[] }
export interface Content { rules: Rules; units: Record<string, UnitDef>; faction: FactionDef; hash: string }

export interface Unit {
  id: number; defId: string; side: Side; hp: number; maxHp: number;
  x: number; z: number; prevX: number; prevZ: number;
  cooldown: number; targetId: number; // -1 = none
  kills: number;
}

export interface Projectile {
  id: number; side: Side; ownerId: number; ownerDefId: string; targetId: number;
  fromX: number; toX: number; fromZ: number; toZ: number; fireTick: number; impactTick: number;
}

/** Army order: advance (seek and attack), hold (stand at lineX), fall back (retreat to the rally line and hold). */
export type Stance = 'advance' | 'hold' | 'fallback';

export interface PlayerState {
  gold: number; incomeTenths: number; incomeAcc: number;
  queue: string[]; supplyUsed: number; baseHp: number; towerCooldown: number;
  stance: Stance;
  /** Lane x of the stance line (used by hold and fallback). */
  lineX: number;
  /** Auto-recruit lock: at every wave horn this unit is queued for as long as gold and supply allow (null = off). */
  autoRecruit: string | null;
}

export interface BattleState {
  tick: number; rng: number; nextId: number; waveCountdown: number;
  players: [PlayerState, PlayerState];
  units: Unit[]; projectiles: Projectile[];
  winner: Side | 'draw' | null;
}

export type Command =
  | { type: 'queue'; side: Side; unitId: string }
  | { type: 'dequeue'; side: Side; unitId: string }
  | { type: 'stance'; side: Side; stance: Stance }
  | { type: 'autoRecruit'; side: Side; unitId: string | null };

export type RejectReason = 'gold' | 'supply' | 'unknown-unit' | 'not-queued' | 'game-over';

export type SimEvent =
  | { type: 'spawn'; unitId: number }
  | { type: 'attack'; attackerId: number; targetId: number }          // targetId -1 = base
  | { type: 'projectile'; projectileId: number }
  | { type: 'hit'; targetId: number; amount: number; defId: string; x: number; z: number } // target's def and position (it may die this tick)
  | { type: 'heal'; targetId: number; amount: number }
  | { type: 'death'; unitId: number; side: Side; defId: string; x: number; z: number }
  | { type: 'baseHit'; side: Side; amount: number }
  | { type: 'towerShot'; side: Side; targetId: number; defId: string; x: number; z: number }
  | { type: 'wave'; side: Side; count: number }
  | { type: 'stance'; side: Side; stance: Stance; lineX: number }
  | { type: 'rejected'; side: Side; reason: RejectReason; unitId?: string }
  | { type: 'gameOver'; winner: Side | 'draw' };

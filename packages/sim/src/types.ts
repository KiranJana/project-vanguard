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
  firstWaveTicks: number; waveIntervalTicks: number; supplyCap: number;
  laneLength: number; laneWidth: number; baseHp: number; baseFrontOffset: number;
  sightRange: number; timeLimitTicks: number; laneSlots: number[];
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
  fromX: number; toX: number; z: number; fireTick: number; impactTick: number;
}

export interface PlayerState {
  gold: number; incomeTenths: number; incomeAcc: number;
  queue: string[]; supplyUsed: number; baseHp: number; towerCooldown: number;
}

export interface BattleState {
  tick: number; rng: number; nextId: number; waveCountdown: number;
  players: [PlayerState, PlayerState];
  units: Unit[]; projectiles: Projectile[];
  winner: Side | 'draw' | null;
}

export type Command =
  | { type: 'queue'; side: Side; unitId: string }
  | { type: 'dequeue'; side: Side; unitId: string };

export type RejectReason = 'gold' | 'supply' | 'unknown-unit' | 'not-queued' | 'game-over';

export type SimEvent =
  | { type: 'spawn'; unitId: number }
  | { type: 'attack'; attackerId: number; targetId: number }          // targetId -1 = base
  | { type: 'projectile'; projectileId: number }
  | { type: 'hit'; targetId: number; amount: number }
  | { type: 'heal'; targetId: number; amount: number }
  | { type: 'death'; unitId: number; side: Side; defId: string; x: number; z: number }
  | { type: 'baseHit'; side: Side; amount: number }
  | { type: 'towerShot'; side: Side; targetId: number }
  | { type: 'wave'; side: Side; count: number }
  | { type: 'rejected'; side: Side; reason: RejectReason }
  | { type: 'gameOver'; winner: Side | 'draw' };

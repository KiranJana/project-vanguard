import { nextRandom } from './rng';
import { baseFront } from './state';
import { separate } from './collision';
import { buildIndex, nearestEnemy2D, unitsWithin, unitsWithinCircle, type SpatialIndex } from './spatial';
import { fwd, stanceLimit } from './stance';
import type { BattleState, Content, SimEvent, Side, Unit, UnitDef } from './types';

/** Tower damage after the linear late-game falloff (integer). */
export function currentTowerDamage(rules: Content['rules'], tick: number): number {
  const { towerDamage: d, towerFalloffStartTicks: a, towerFalloffEndTicks: b } = rules;
  if (tick <= a) return d;
  if (tick >= b) return 0;
  return Math.floor((d * (b - tick)) / (b - a));
}

interface Hit { target: Unit; amount: number; attackerId: number }
/** A step decided in the decide pass and taken in the move pass (target coordinates captured at decide time). */
interface Move { u: Unit; def: UnitDef; tx: number; tz: number; stop: number; limit: number }

const enemyOf = (side: Side): Side => (side === 0 ? 1 : 0);
const damageVs = (def: UnitDef, target: UnitDef): number => (target.armor === 'light' ? def.dmgVsLight : def.dmgVsArmored);
const dist2 = (a: { x: number; z: number }, x: number, z: number): number => (a.x - x) * (a.x - x) + (a.z - z) * (a.z - z);

/** True if any unit of `side` stands within distance r of (x, z). */
function anyWithin(index: SpatialIndex, side: Side, x: number, z: number, r: number): boolean {
  const r2 = r * r;
  for (const e of unitsWithin(index, side, x, r)) if (dist2(e, x, z) <= r2) return true;
  return false;
}

/** Ally (not self) in heal range with the lowest hp/maxHp below 1; ties → lower id. */
function mostWoundedAlly(index: SpatialIndex, content: Content, u: Unit, range: number, maxRadius: number): Unit | null {
  let best: Unit | null = null;
  for (const a of unitsWithinCircle(index, u.side, u.x, u.z, range + maxRadius)) {
    if (a === u || a.hp >= a.maxHp || a.hp <= 0) continue;
    const reach = range + content.units[a.defId]!.radius;
    if (dist2(a, u.x, u.z) > reach * reach) continue;
    if (!best) { best = a; continue; }
    const lhs = a.hp * best.maxHp, rhs = best.hp * a.maxHp; // compare ratios without division
    if (lhs < rhs || (lhs === rhs && a.id < best.id)) best = a;
  }
  return best;
}

/** Siege spread: a fixed per-unit spot across the fortress front (from its id), so attackers line the whole gate. */
function wallSlotZ(content: Content, u: Unit): number {
  const { baseHalfWidth, laneWidth } = content.rules;
  const half = Math.max(0, Math.min(baseHalfWidth, laneWidth / 2) - content.units[u.defId]!.radius);
  return (((u.id * 37) % 101) / 50 - 1) * half;
}

/** Steps up to speed/30 toward (tx, tz), stopping stopDist short; never past the stance limit (fwd units). */
function moveToward(content: Content, u: Unit, def: UnitDef, tx: number, tz: number, stopDist: number, limit: number): void {
  const dx = tx - u.x, dz = tz - u.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  const gap = d - stopDist;
  if (gap <= 0 || d === 0) return;
  const step = Math.min(def.speed / 30, gap);
  let x = u.x + (dx / d) * step;
  if (limit !== Infinity && fwd(content, u.side, x) > limit) x = u.side === 0 ? limit : content.rules.laneLength - limit;
  u.x = x;
  const maxZ = (step * content.rules.lateralSteerPct) / 100;
  u.z += Math.max(-maxZ, Math.min(maxZ, (dz / d) * step));
}

/**
 * One tick of combat, in two passes so every spatial query sees the same frozen positions:
 * 1. store prev, build the index once;
 * 2. decide (positions read-only): cooldowns, targets, queued hits/heals/wall hits/projectiles, and the move each unit wants;
 * 3. towers; 4. apply this tick's instant hits, heals and wall hits simultaneously; 5. projectile impacts;
 * 6. deaths; 7. move pass (survivors take their step); 8. separation.
 * Nothing moves or dies until every unit has decided, so array order gives no side an edge.
 * Distances are 2D (x along the lane, z across it); the bases are walls, so base range uses |dx| only.
 */
export function runCombat(state: BattleState, content: Content, events: SimEvent[]): void {
  const { rules } = content;
  /** Seeded ±damageVariancePct roll on a base damage value (integer in, integer out). */
  const roll = (base: number): number => {
    const spread = Math.round((base * rules.damageVariancePct) / 100);
    return spread > 0 ? base - spread + Math.floor(nextRandom(state) * (2 * spread + 1)) : base;
  };
  const wallHit = (def: UnitDef): number => Math.floor((roll(def.dmgVsArmored) * rules.siegeDamagePct) / 100);
  for (const u of state.units) { u.prevX = u.x; u.prevZ = u.z; }
  const index = buildIndex(state.units);
  const byId = new Map<number, Unit>();
  for (const u of state.units) byId.set(u.id, u);
  const limits = [stanceLimit(state, content, 0), stanceLimit(state, content, 1)] as const;
  const sight2 = rules.sightRange * rules.sightRange;
  let maxRadius = 0;
  for (const d of Object.values(content.units)) maxRadius = Math.max(maxRadius, d.radius);

  const hits: Hit[] = [];
  const heals: { target: Unit; heal: number }[] = [];
  const baseHits: { side: Side; amount: number }[] = [];
  const moves: Move[] = [];
  const killer = new Map<number, number>();

  /** Fires at an enemy: a projectile, an instant splash, or an instant single hit. */
  const attack = (u: Unit, def: UnitDef, target: Unit, d2: number): void => {
    u.cooldown = def.cooldownTicks;
    events.push({ type: 'attack', attackerId: u.id, targetId: target.id });
    if (def.projectileSpeed > 0) {
      const p = {
        id: state.nextId++, side: u.side, ownerId: u.id, ownerDefId: def.id, targetId: target.id,
        fromX: u.x, toX: target.x, fromZ: u.z, toZ: target.z,
        fireTick: state.tick, impactTick: state.tick + Math.max(1, Math.ceil((Math.sqrt(d2) * 30) / def.projectileSpeed)),
      };
      state.projectiles.push(p);
      events.push({ type: 'projectile', projectileId: p.id });
    } else if (def.aoeRadius > 0) {
      for (const e of unitsWithinCircle(index, target.side, target.x, target.z, def.aoeRadius)) {
        hits.push({ target: e, amount: roll(damageVs(def, content.units[e.defId]!)), attackerId: u.id });
      }
    } else {
      hits.push({ target, amount: roll(damageVs(def, content.units[target.defId]!)), attackerId: u.id });
    }
  };
  const hitWall = (u: Unit, def: UnitDef): void => {
    u.cooldown = def.cooldownTicks;
    events.push({ type: 'attack', attackerId: u.id, targetId: -1 });
    baseHits.push({ side: enemyOf(u.side), amount: wallHit(def) });
  };

  // ---- 2. Decide pass: positions are read-only from here until the move pass.
  for (const u of state.units) {
    const def = content.units[u.defId]!;
    const p = state.players[u.side];
    const limit = limits[u.side];
    const enemy = enemyOf(u.side);
    if (u.cooldown > 0) u.cooldown--;

    // Out past the stance line (fall back, or a hold line behind it): retreat, but a ready unit with something
    // in reach acts instead of stepping that tick (healers heal, the rest strike back).
    if (fwd(content, u.side, u.x) > limit) {
      u.targetId = -1;
      if (u.cooldown === 0) {
        if (def.heal > 0) {
          const a = mostWoundedAlly(index, content, u, def.range, maxRadius);
          if (a) { u.cooldown = def.cooldownTicks; heals.push({ target: a, heal: def.heal }); continue; }
        } else {
          const t = nearestEnemy2D(index, u, def.range + maxRadius);
          if (t) {
            const reach = def.range + content.units[t.defId]!.radius, d2 = dist2(t, u.x, u.z);
            if (d2 <= reach * reach) { u.targetId = t.id; attack(u, def, t, d2); continue; }
          }
        }
      }
      moves.push({ u, def, tx: p.lineX, tz: u.z, stop: 0, limit: Infinity });
      continue;
    }

    // Siege: in range of the enemy wall with no enemy close by → hit the wall. Defenders near the attacker
    // (within the block range, or its own weapon range) must be fought first.
    const enemyFront = baseFront(content, enemy);
    const atWall = def.heal === 0 && Math.abs(enemyFront - u.x) <= def.range;
    if (atWall && !anyWithin(index, enemy, u.x, u.z, Math.max(rules.siegeBlockRange, def.range))) {
      u.targetId = -1;
      if (u.cooldown === 0) hitWall(u, def);
      continue;
    }

    // Target: only enemies that can be hit from inside the stance zone.
    const inZone = (e: Unit): boolean =>
      limit === Infinity || fwd(content, u.side, e.x) - def.range - content.units[e.defId]!.radius <= limit;
    let target: Unit | null = null;
    if (def.heal > 0) target = mostWoundedAlly(index, content, u, def.range, maxRadius);
    if (!target) {
      const cur = byId.get(u.targetId);
      target = cur && cur.side !== u.side && cur.hp > 0 && dist2(cur, u.x, u.z) <= sight2 && inZone(cur)
        ? cur
        : nearestEnemy2D(index, u, rules.sightRange, inZone, rules.targetDepthWeight);
    }
    u.targetId = target ? target.id : -1;

    if (target) {
      const reach = def.range + content.units[target.defId]!.radius;
      const d2 = dist2(target, u.x, u.z);
      if (d2 > reach * reach) { moves.push({ u, def, tx: target.x, tz: target.z, stop: reach, limit }); continue; }
      if (u.cooldown > 0) continue;
      if (target.side === u.side) { u.cooldown = def.cooldownTicks; heals.push({ target, heal: def.heal }); continue; }
      attack(u, def, target, d2);
    } else if (!atWall) {
      if (limit === Infinity) moves.push({ u, def, tx: enemyFront, tz: rules.siegeSpread ? wallSlotZ(content, u) : u.z, stop: def.range, limit });
      else moves.push({ u, def, tx: p.lineX, tz: u.z, stop: 0, limit }); // form up on the stance line
    }
    // else: at the wall, blocked, nothing it may target (stance zone) → stand.
  }

  // ---- 3. Base towers: shoot the nearest enemy near their own base front.
  const towerDamage = currentTowerDamage(rules, state.tick);
  if (towerDamage > 0) {
    for (const side of [0, 1] as const) {
      const p = state.players[side];
      if (p.towerCooldown > 0) { p.towerCooldown--; continue; }
      const bf = baseFront(content, side);
      let best: Unit | null = null;
      for (const e of unitsWithin(index, enemyOf(side), bf, rules.towerRange)) {
        if (!best || Math.abs(e.x - bf) < Math.abs(best.x - bf) || (Math.abs(e.x - bf) === Math.abs(best.x - bf) && e.id < best.id)) best = e;
      }
      if (!best) continue;
      p.towerCooldown = rules.towerCooldownTicks - 1;
      events.push({ type: 'towerShot', side, targetId: best.id, defId: best.defId, x: best.x, z: best.z });
      hits.push({ target: best, amount: towerDamage, attackerId: -1 });
    }
  }

  // ---- 4. Apply instant hits, heals and wall hits.
  const applyHit = (h: Hit): void => {
    const t = h.target, wasAlive = t.hp > 0;
    t.hp -= h.amount;
    events.push({ type: 'hit', targetId: t.id, amount: h.amount, defId: t.defId, x: t.x, z: t.z });
    if (wasAlive && t.hp <= 0) killer.set(t.id, h.attackerId);
  };
  for (const h of hits) applyHit(h);
  for (const { target, heal } of heals) {
    if (target.hp <= 0) continue;
    const amount = Math.min(heal, target.maxHp - target.hp);
    if (amount <= 0) continue;
    target.hp += amount;
    events.push({ type: 'heal', targetId: target.id, amount });
  }
  for (const b of baseHits) {
    const p = state.players[b.side];
    p.baseHp = Math.max(0, p.baseHp - b.amount);
    events.push({ type: 'baseHit', side: b.side, amount: b.amount });
  }

  // ---- 5. Projectile impacts (nothing has moved yet, so the index is still valid).
  const flying: typeof state.projectiles = [];
  for (const p of state.projectiles) {
    if (p.impactTick > state.tick) { flying.push(p); continue; }
    const def = content.units[p.ownerDefId]!;
    const target = byId.get(p.targetId);
    const alive = target !== undefined && target.hp > 0;
    if (def.aoeRadius > 0) {
      const cx = alive ? target.x : p.toX, cz = alive ? target.z : p.toZ;
      for (const e of unitsWithinCircle(index, enemyOf(p.side), cx, cz, def.aoeRadius)) {
        if (e.hp > 0) applyHit({ target: e, amount: roll(damageVs(def, content.units[e.defId]!)), attackerId: p.ownerId });
      }
    } else if (alive) {
      applyHit({ target, amount: roll(damageVs(def, content.units[target.defId]!)), attackerId: p.ownerId });
    }
  }
  state.projectiles = flying;

  // ---- 6. Deaths
  const dead = new Set<number>();
  for (const u of state.units) {
    if (u.hp > 0) continue;
    dead.add(u.id);
    const def = content.units[u.defId]!;
    const p = state.players[u.side];
    p.supplyUsed = Math.max(0, p.supplyUsed - def.supply);
    const k = byId.get(killer.get(u.id) ?? -1);
    if (k) k.kills++;
    events.push({ type: 'death', unitId: u.id, side: u.side, defId: u.defId, x: u.x, z: u.z });
  }
  if (dead.size > 0) {
    state.units = state.units.filter((u) => !dead.has(u.id));
    for (const u of state.units) if (dead.has(u.targetId)) u.targetId = -1;
  }

  // ---- 7. Move pass: survivors take the step they decided on.
  for (const m of moves) if (m.u.hp > 0) moveToward(content, m.u, m.def, m.tx, m.tz, m.stop, m.limit);

  // ---- 8. Separation: living units push each other apart (bodies take up room).
  separate(state.units, content);
}

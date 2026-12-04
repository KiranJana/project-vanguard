import { nextRandom } from './rng';
import { baseFront } from './state';
import { buildIndex, nearestEnemy, unitsWithin, type SpatialIndex } from './spatial';
import type { BattleState, Content, SimEvent, Side, Unit, UnitDef } from './types';

/** Tower damage after the linear late-game falloff (integer). */
export function currentTowerDamage(rules: Content['rules'], tick: number): number {
  const { towerDamage: d, towerFalloffStartTicks: a, towerFalloffEndTicks: b } = rules;
  if (tick <= a) return d;
  if (tick >= b) return 0;
  return Math.floor((d * (b - tick)) / (b - a));
}

interface Hit { target: Unit; amount: number; attackerId: number }

const enemyOf = (side: Side): Side => (side === 0 ? 1 : 0);
const damageVs = (def: UnitDef, target: UnitDef): number => (target.armor === 'light' ? def.dmgVsLight : def.dmgVsArmored);

/** Ally (not self) in heal range with the lowest hp/maxHp below 1; ties → lower id. */
function mostWoundedAlly(index: SpatialIndex, content: Content, u: Unit, range: number): Unit | null {
  let best: Unit | null = null;
  for (const a of unitsWithin(index, u.side, u.x, range + 16)) {
    if (a === u || a.hp >= a.maxHp || a.hp <= 0) continue;
    if (Math.abs(a.x - u.x) > range + content.units[a.defId]!.radius) continue;
    if (!best) { best = a; continue; }
    const lhs = a.hp * best.maxHp, rhs = best.hp * a.maxHp; // compare ratios without division
    if (lhs < rhs || (lhs === rhs && a.id < best.id)) best = a;
  }
  return best;
}

function moveToward(u: Unit, def: UnitDef, targetX: number, stopDist: number): void {
  const gap = Math.abs(targetX - u.x) - stopDist;
  if (gap <= 0) return;
  const d = Math.min(def.speed / 30, gap);
  u.x += targetX > u.x ? d : -d;
}

/**
 * One tick of combat, in spec order: store prev → index → target → act (+ base, move) →
 * apply this tick's instant hits and heals simultaneously → projectiles → deaths.
 * Instant damage is collected and applied after every unit has acted, so array order gives no side an edge.
 */
export function runCombat(state: BattleState, content: Content, events: SimEvent[]): void {
  const { rules } = content;
  /** Seeded ±damageVariancePct roll on a base damage value (integer in, integer out). */
  const roll = (base: number): number => {
    const spread = Math.round((base * rules.damageVariancePct) / 100);
    return spread > 0 ? base - spread + Math.floor(nextRandom(state) * (2 * spread + 1)) : base;
  };
  for (const u of state.units) { u.prevX = u.x; u.prevZ = u.z; }
  const index = buildIndex(state.units);
  const byId = new Map<number, Unit>();
  for (const u of state.units) byId.set(u.id, u);

  const hits: Hit[] = [];
  const heals: { target: Unit; heal: number }[] = [];
  const baseHits: { side: Side; amount: number }[] = [];
  const killer = new Map<number, number>();

  for (const u of state.units) {
    const def = content.units[u.defId]!;

    // 3. Target
    let target: Unit | null = null;
    if (def.heal > 0) target = mostWoundedAlly(index, content, u, def.range);
    if (!target) {
      const cur = byId.get(u.targetId);
      target = cur && cur.side !== u.side && cur.hp > 0 && Math.abs(cur.x - u.x) <= rules.sightRange
        ? cur
        : nearestEnemy(index, u, rules.sightRange);
    }
    u.targetId = target ? target.id : -1;

    // 4–6. Act, base, move
    if (u.cooldown > 0) u.cooldown--;
    if (target) {
      const tDef = content.units[target.defId]!;
      const reach = def.range + tDef.radius;
      const dx = Math.abs(target.x - u.x);
      if (dx > reach) { moveToward(u, def, target.x, reach); continue; }
      if (u.cooldown > 0) continue;
      u.cooldown = def.cooldownTicks;
      if (target.side === u.side) { heals.push({ target, heal: def.heal }); continue; }
      events.push({ type: 'attack', attackerId: u.id, targetId: target.id });
      if (def.projectileSpeed > 0) {
        const p = {
          id: state.nextId++, side: u.side, ownerId: u.id, ownerDefId: def.id, targetId: target.id,
          fromX: u.x, toX: target.x, z: target.z,
          fireTick: state.tick, impactTick: state.tick + Math.ceil((dx * 30) / def.projectileSpeed),
        };
        state.projectiles.push(p);
        events.push({ type: 'projectile', projectileId: p.id });
      } else if (def.aoeRadius > 0) {
        for (const e of unitsWithin(index, target.side, target.x, def.aoeRadius)) {
          hits.push({ target: e, amount: roll(damageVs(def, content.units[e.defId]!)), attackerId: u.id });
        }
      } else {
        hits.push({ target, amount: roll(damageVs(def, tDef)), attackerId: u.id });
      }
    } else {
      const bf = baseFront(content, enemyOf(u.side));
      if (Math.abs(bf - u.x) > def.range) { moveToward(u, def, bf, def.range); continue; }
      if (u.cooldown > 0) continue;
      u.cooldown = def.cooldownTicks;
      events.push({ type: 'attack', attackerId: u.id, targetId: -1 });
      baseHits.push({ side: enemyOf(u.side), amount: roll(def.dmgVsArmored) });
    }
  }

  // Base towers: shoot the nearest enemy near their own base front.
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
      events.push({ type: 'towerShot', side, targetId: best.id });
      hits.push({ target: best, amount: towerDamage, attackerId: -1 });
    }
  }

  const applyHit = (h: Hit): void => {
    const wasAlive = h.target.hp > 0;
    h.target.hp -= h.amount;
    events.push({ type: 'hit', targetId: h.target.id, amount: h.amount });
    if (wasAlive && h.target.hp <= 0) killer.set(h.target.id, h.attackerId);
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

  // 7. Projectiles
  const flying: typeof state.projectiles = [];
  for (const p of state.projectiles) {
    if (p.impactTick > state.tick) { flying.push(p); continue; }
    const def = content.units[p.ownerDefId]!;
    const target = byId.get(p.targetId);
    const alive = target !== undefined && target.hp > 0;
    if (def.aoeRadius > 0) {
      const center = alive ? target.x : p.toX;
      for (const e of state.units) {
        if (e.side === p.side || e.hp <= 0 || Math.abs(e.x - center) > def.aoeRadius) continue;
        applyHit({ target: e, amount: roll(damageVs(def, content.units[e.defId]!)), attackerId: p.ownerId });
      }
    } else if (alive) {
      applyHit({ target, amount: roll(damageVs(def, content.units[target.defId]!)), attackerId: p.ownerId });
    }
  }
  state.projectiles = flying;

  // 8. Deaths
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
}

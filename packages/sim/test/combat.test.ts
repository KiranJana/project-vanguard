import { expect, test } from 'vitest';
import { planContent } from './fixture';
import { buildIndex, createBattle, nearestEnemy, nearestEnemy2D, spawnUnit, step, type BattleState, type SimEvent, type Unit } from '../src/index';

const c = planContent;
const fresh = (): BattleState => { const s = createBattle(c, 1); s.waveCountdown = 1e9; return s; };
const run2 = (s: BattleState, k: typeof c, n: number): void => { for (let i = 0; i < n; i++) step(s, k, []); };
const run = (s: BattleState, n: number): SimEvent[] => { const all: SimEvent[] = []; for (let i = 0; i < n; i++) all.push(...step(s, c, [])); return all; };

/** Attacker (side 0) next to a passive defender (side 1); ticks until the defender dies. */
function ticksToKill(attacker: string, defender: string): number {
  const s = fresh();
  spawnUnit(s, c, 0, attacker, 500, 0);
  const d = spawnUnit(s, c, 1, defender, 510, 0);
  for (let t = 1; t < 5000; t++) {
    d.cooldown = 999; // passive
    step(s, c, []);
    if (!s.units.includes(d)) return t;
  }
  throw new Error('never died');
}

test('nearestEnemy picks smallest |dx|, ties to the lower id, respects maxDx', () => {
  const s = fresh();
  const me = spawnUnit(s, c, 0, 'levy', 500, 0);
  const a = spawnUnit(s, c, 1, 'levy', 520, 0);
  const b = spawnUnit(s, c, 1, 'levy', 480, 0);
  spawnUnit(s, c, 1, 'levy', 700, 0);
  const idx = buildIndex(s.units);
  expect(idx.bySide[1].map((u) => u.x)).toEqual([480, 520, 700]);
  expect(nearestEnemy(idx, me, 220)!.id).toBe(a.id); // a (lower id) ties with b at dx 20
  expect(nearestEnemy(idx, me, 10)).toBeNull();
  expect(b.id).toBeGreaterThan(a.id);
});

test('counters work: duelist beats levy faster than halberdier does', () => {
  expect(ticksToKill('duelist', 'levy')).toBeLessThan(ticksToKill('halberdier', 'levy'));
  expect(ticksToKill('halberdier', 'shieldbearer')).toBeLessThan(ticksToKill('duelist', 'shieldbearer'));
});

test('melee damage uses the armor column: duelist hits a levy for 22, a shieldbearer for 6', () => {
  const s = fresh();
  spawnUnit(s, c, 0, 'duelist', 500, 0); const l = spawnUnit(s, c, 1, 'levy', 510, 0); l.cooldown = 999;
  expect(run(s, 1)).toContainEqual({ type: 'hit', targetId: l.id, amount: 22, defId: 'levy', x: 510, z: 0 });
  const s2 = fresh();
  spawnUnit(s2, c, 0, 'duelist', 500, 0); const sb = spawnUnit(s2, c, 1, 'shieldbearer', 510, 0); sb.cooldown = 999;
  expect(step(s2, c, [])).toContainEqual(expect.objectContaining({ type: 'hit', targetId: sb.id, amount: 6, defId: 'shieldbearer' }));
});

test('bowman fires a projectile that lands after its flight time', () => {
  const s = fresh();
  spawnUnit(s, c, 0, 'bowman', 500, 0); const l = spawnUnit(s, c, 1, 'levy', 600, 0); l.cooldown = 999;
  const first = step(s, c, []);
  expect(first.some((e) => e.type === 'projectile')).toBe(true);
  expect(s.projectiles[0]!.impactTick).toBe(10); // ceil(dx * 30 / speed) = ceil(100 * 30 / 300)
  const later = run(s, 12);
  expect(later).toContainEqual(expect.objectContaining({ type: 'hit', targetId: l.id, amount: 9 }));
});

test('projectile fizzles if its target dies first', () => {
  const s = fresh();
  spawnUnit(s, c, 0, 'bowman', 500, 0); const l = spawnUnit(s, c, 1, 'levy', 600, 0);
  step(s, c, []);
  expect(s.projectiles).toHaveLength(1);
  s.units.splice(s.units.indexOf(l), 1);
  expect(run(s, 12).filter((e) => e.type === 'hit')).toEqual([]);
  expect(s.projectiles).toHaveLength(0);
});

test('battlemage AoE hits every levy within a 40 circle', () => {
  const s = fresh();
  spawnUnit(s, c, 0, 'battlemage', 500, 0);
  const levies = ([[640, 0], [652, 12], [652, -12], [664, 0], [660, 24]] as const).map(([x, z]) => spawnUnit(s, c, 1, 'levy', x, z));
  const ev = run(s, 25);
  const hits = ev.filter((e): e is Extract<SimEvent, { type: 'hit' }> => e.type === 'hit');
  expect(hits.map((h) => h.targetId).sort()).toEqual(levies.map((l) => l.id).sort());
  expect(hits.every((h) => h.amount === 18)).toBe(true);
});

test('cleric heals the most-wounded ally in range, capped at max hp', () => {
  const s = fresh();
  spawnUnit(s, c, 0, 'cleric', 500, 0);
  const lv = spawnUnit(s, c, 0, 'levy', 520, 0); lv.hp = 40;          // 40/65 ≈ 62%
  const sb = spawnUnit(s, c, 0, 'shieldbearer', 530, 0); sb.hp = 100; // 38%
  expect(step(s, c, [])).toContainEqual({ type: 'heal', targetId: sb.id, amount: 18 });
  expect(sb.hp).toBe(118);

  const s2 = fresh();
  spawnUnit(s2, c, 0, 'cleric', 500, 0);
  const lv2 = spawnUnit(s2, c, 0, 'levy', 520, 0); lv2.hp = lv2.maxHp - 5;
  expect(step(s2, c, [])).toContainEqual({ type: 'heal', targetId: lv2.id, amount: 5 });
  expect(lv2.hp).toBe(lv2.maxHp);
  expect(lv.hp).toBe(40);
});

test('unopposed levy walks to the enemy base and damages it', () => {
  const s = fresh();
  const lv = spawnUnit(s, c, 0, 'levy', 800, 0);
  const ev = run(s, 400);
  expect(ev).toContainEqual({ type: 'baseHit', side: 1, amount: c.units.levy!.dmgVsArmored });
  expect(lv.x).toBeGreaterThanOrEqual(960 - 12);
  expect(lv.x).toBeLessThanOrEqual(960);
  expect(s.players[1].baseHp).toBeLessThan(3000);
});

test('movement speed is speed/30 per tick and prevX tracks the previous tick', () => {
  const s = fresh();
  const lv = spawnUnit(s, c, 0, 'levy', 100, 0);
  step(s, c, []);
  expect(lv.x).toBeCloseTo(100 + 32 / 30, 10);
  expect(lv.prevX).toBe(100);
});

test('base at 0 hp ends the game; further steps are no-ops', () => {
  const s = fresh();
  s.players[1].baseHp = c.units.levy!.dmgVsArmored;
  spawnUnit(s, c, 0, 'levy', 955, 0);
  const ev = step(s, c, []);
  expect(ev).toContainEqual({ type: 'gameOver', winner: 0 });
  expect(s.winner).toBe(0);
  const tick = s.tick;
  expect(step(s, c, [{ type: 'queue', side: 0, unitId: 'levy' }])).toEqual([{ type: 'rejected', side: 0, reason: 'game-over', unitId: 'levy' }]);
  expect(s.tick).toBe(tick);
});

test('time limit: higher base hp wins; equal = draw', () => {
  const s = fresh(); s.tick = c.rules.timeLimitTicks - 1; s.players[1].baseHp = 2999;
  expect(step(s, c, [])).toContainEqual({ type: 'gameOver', winner: 0 });
  const d = fresh(); d.tick = c.rules.timeLimitTicks - 1;
  step(d, c, []);
  expect(d.winner).toBe('draw');
});

test('deaths free supply and credit the killer', () => {
  const s = fresh();
  s.players[1].supplyUsed = 1;
  const k = spawnUnit(s, c, 0, 'knight', 500, 0);
  const l = spawnUnit(s, c, 1, 'levy', 510, 0); l.hp = 1;
  const ev = step(s, c, []);
  expect(ev).toContainEqual({ type: 'death', unitId: l.id, side: 1, defId: 'levy', x: 510, z: 0 });
  expect(s.players[1].supplyUsed).toBe(0);
  expect(k.kills).toBe(1);
});

test('combat is side-symmetric: mirrored duel ends in a mutual kill', () => {
  const s = fresh();
  spawnUnit(s, c, 0, 'duelist', 495, 0); spawnUnit(s, c, 1, 'duelist', 505, 0);
  run(s, 400);
  expect(s.units).toHaveLength(0);
});

test('mass AoE wipe leaves no survivor pointing at a dead target', () => { // Review Focus #3
  const s = fresh();
  const duelists = [0, 1, 2].map((i) => spawnUnit(s, c, 0, 'duelist', 590, [-12, 0, 12][i]!));
  spawnUnit(s, c, 0, 'juggernaut', 590, 0);
  const levies: Unit[] = [];
  for (let i = 0; i < 30; i++) { const l = spawnUnit(s, c, 1, 'levy', 600 + (i % 10), [-24, -12, 0, 12, 24][i % 5]!); l.hp = 1; l.cooldown = 999; levies.push(l); } // passive levies: only the wipe matters here
  const ev = step(s, c, []);
  expect(ev.filter((e) => e.type === 'death')).toHaveLength(30);
  const ok = () => s.units.every((u) => u.targetId === -1 || s.units.some((o) => o.id === u.targetId && o.hp > 0));
  expect(ok()).toBe(true);
  expect(() => step(s, c, [])).not.toThrow();
  expect(ok()).toBe(true);
  expect(duelists.every((d) => d.hp > 0)).toBe(true);
});

test('damage variance rolls each hit within ±pct of base, deterministically per seed', () => {
  const v: typeof c = { ...c, rules: { ...c.rules, damageVariancePct: 20 } };
  const amounts = (seed: number) => {
    const s = createBattle(v, seed); s.waveCountdown = 1e9;
    spawnUnit(s, v, 0, 'duelist', 500, 0);
    const t = spawnUnit(s, v, 1, 'juggernaut', 510, 0); t.hp = t.maxHp = 1e6;
    const out: number[] = [];
    for (let i = 0; i < 2400; i++) { t.cooldown = 999; for (const e of step(s, v, [])) if (e.type === 'hit') out.push(e.amount); }
    return out;
  };
  const a = amounts(5);
  expect(a.length).toBeGreaterThan(50);
  expect(a.every((x) => Number.isInteger(x) && x >= 4 && x <= 8)).toBe(true); // duelist vs armored = 6 ± 20%
  expect(new Set(a).size).toBeGreaterThan(1);
  expect(amounts(5)).toEqual(a);
  expect(amounts(6)).not.toEqual(a);
});

test('2D range: a melee unit level on x but far across the lane must walk over before it hits', () => {
  const s = fresh();
  const d = spawnUnit(s, c, 0, 'duelist', 500, -24);
  const l = spawnUnit(s, c, 1, 'levy', 505, 24); l.cooldown = 999;
  expect(step(s, c, []).some((e) => e.type === 'hit')).toBe(false); // |dx| 5 but 48 apart on z
  expect(d.z).toBeGreaterThan(-24); // stepped toward the levy across the lane
  expect(run(s, 60).some((e) => e.type === 'hit' && e.targetId === l.id)).toBe(true);
});

test('nearestEnemy2D measures true distance, ties to the lower id', () => {
  const s = fresh();
  const me = spawnUnit(s, c, 0, 'levy', 500, 0);
  const far = spawnUnit(s, c, 1, 'levy', 505, 24);  // dx 5, dist ≈ 24.5
  const near = spawnUnit(s, c, 1, 'levy', 515, 0);  // dx 15, dist 15
  const idx = buildIndex(s.units);
  expect(nearestEnemy2D(idx, me, 220)!.id).toBe(near.id);
  expect(nearestEnemy2D(idx, me, 10)).toBeNull();
  expect(nearestEnemy2D(idx, me, 220, (e) => e !== near)!.id).toBe(far.id);
});

test('lateralSteerPct caps the sideways step while chasing (lines, not a ball)', () => {
  const lc = { ...c, rules: { ...c.rules, lateralSteerPct: 35 } };
  const s = createBattle(lc, 1); s.waveCountdown = 1e9;
  const edge = lc.rules.laneWidth / 2 - 10;
  const me = spawnUnit(s, lc, 0, 'levy', 500, -edge);
  const foe = spawnUnit(s, lc, 1, 'levy', 540, edge);
  foe.cooldown = 999;
  step(s, lc, []);
  const full = lc.units.levy!.speed / 30;
  expect(me.z + edge).toBeGreaterThan(0);
  expect(me.z + edge).toBeLessThanOrEqual(full * 0.35 + 1e-9);
  expect(me.x - 500).toBeGreaterThan(0); // still closes along the lane at its normal x rate
});

test('projectile flight is at least one tick: a point-blank shot is still in the air after the tick it was fired', () => {
  const s = fresh();
  spawnUnit(s, c, 0, 'bowman', 500, 0); const l = spawnUnit(s, c, 1, 'levy', 500.5, 0); l.cooldown = 999;
  step(s, c, []);
  expect(s.projectiles).toHaveLength(1);
  expect(s.projectiles[0]!.impactTick).toBe(1);
  expect(step(s, c, []).some((e) => e.type === 'hit' && e.targetId === l.id)).toBe(true);
});

test('hit events carry the target def and position, so a killing blow can still be drawn', () => {
  const s = fresh();
  spawnUnit(s, c, 0, 'knight', 500, 0); const l = spawnUnit(s, c, 1, 'levy', 510, 3); l.hp = 1;
  const ev = step(s, c, []);
  expect(ev).toContainEqual({ type: 'hit', targetId: l.id, amount: 26, defId: 'levy', x: 510, z: 3 });
  expect(s.units.includes(l)).toBe(false);
});

/** Shipped-like siege rules on the fixture: block range 70. */
const sc = { ...c, rules: { ...c.rules, siegeBlockRange: 70 } };
const wall = sc.rules.laneLength - sc.rules.baseFrontOffset;
const sfresh = (): BattleState => { const s = createBattle(sc, 1); s.waveCountdown = 1e9; return s; };

test('siegeBlockRange: a defender next to the attacker blocks the wall; it fights the defender, then breaks the wall', () => {
  const s = sfresh();
  spawnUnit(s, sc, 0, 'levy', wall - 5, 0);
  const guard = spawnUnit(s, sc, 1, 'levy', wall - 25, 0);
  const hp0 = s.players[1].baseHp, ghp = guard.hp;
  for (let t = 0; t < 60; t++) { guard.cooldown = 999; step(s, sc, []); }
  expect(s.players[1].baseHp).toBe(hp0); // blocked: the wall is untouched
  expect(guard.hp).toBeLessThan(ghp);    // it turned on the defender
  for (let t = 0; t < 2000 && s.units.includes(guard); t++) { guard.cooldown = 999; step(s, sc, []); }
  expect(s.units.includes(guard)).toBe(false);
  run2(s, sc, 60);
  expect(s.players[1].baseHp).toBeLessThan(hp0); // defender dead: siege resumes
});

test('siegeBlockRange: an enemy outside the block range does not stop the wall hit', () => {
  const s = sfresh();
  spawnUnit(s, sc, 0, 'levy', wall - 5, 0);
  const far = spawnUnit(s, sc, 1, 'levy', wall - 5, 90); // 90 away across the lane: outside 70
  const hp0 = s.players[1].baseHp;
  for (let t = 0; t < 40; t++) { far.cooldown = 999; step(s, sc, []); }
  expect(s.players[1].baseHp).toBeLessThan(hp0);
});

test('siegeBlockRange: a ranged attacker with a defender inside its weapon range fights it instead of the wall', () => {
  const s = sfresh();
  const bow = spawnUnit(s, sc, 0, 'bowman', wall - 130, 0);             // wall within its 140 range
  const guard = spawnUnit(s, sc, 1, 'shieldbearer', wall - 10, 0);       // 120 away: outside 70, inside 140
  const hp0 = s.players[1].baseHp, ghp = guard.hp;
  for (let t = 0; t < 120; t++) { guard.cooldown = 999; bow.x = wall - 130; step(s, sc, []); }
  expect(s.players[1].baseHp).toBe(hp0);
  expect(guard.hp).toBeLessThan(ghp);
});

test('siegeSpread: units marching on an empty wall fan out across the fortress front (±baseHalfWidth)', () => {
  const zSpread = (siegeSpread: boolean): number => {
    const k = { ...sc, rules: { ...sc.rules, siegeSpread, laneWidth: 300, baseHalfWidth: 100 } };
    const s = createBattle(k, 1); s.waveCountdown = 1e9;
    for (let i = 0; i < 12; i++) spawnUnit(s, k, 0, 'levy', 600 - i * 14, 0);
    run2(s, k, 900);
    const zs = s.units.map((u) => u.z);
    return Math.max(...zs) - Math.min(...zs);
  };
  expect(zSpread(true)).toBeGreaterThanOrEqual(100);
  expect(zSpread(true)).toBeLessThanOrEqual(2 * 100);
  expect(zSpread(true)).toBeGreaterThan(2 * zSpread(false));
});

test('targetDepthWeight prefers the enemy in front over a closer one off to the side; sight stays true distance', () => {
  const s = fresh();
  const me = spawnUnit(s, c, 0, 'levy', 500, 0);
  const side = spawnUnit(s, c, 1, 'levy', 510, 25); // true dist ~27
  const front = spawnUnit(s, c, 1, 'levy', 540, 0); // true dist 40
  const idx = buildIndex(s.units);
  expect(nearestEnemy2D(idx, me, 220, undefined, 1)!.id).toBe(side.id);
  expect(nearestEnemy2D(idx, me, 220, undefined, 3)!.id).toBe(front.id);
  expect(nearestEnemy2D(idx, me, 30, undefined, 3)!.id).toBe(side.id); // only the side one is in sight
});

import { expect, test } from 'vitest';
import { loadContent } from '@vanguard/content';
import { planContent } from './fixture';
import { createBattle, formation, step } from '../src/index';

const c = planContent;

test('first wave at tick 300 spawns queued units at base fronts', () => {
  const s = createBattle(c, 1);
  step(s, c, [{ type: 'queue', side: 0, unitId: 'levy' }, { type: 'queue', side: 1, unitId: 'bowman' }]);
  for (let i = 1; i < 300; i++) step(s, c, []);
  expect(s.units.map((u) => [u.side, u.defId, u.x])).toEqual([[0, 'levy', 40], [1, 'bowman', 960]]);
  expect(s.players[0].queue).toEqual([]); expect(s.waveCountdown).toBe(450);
});
test('no spawn one tick before the wave', () => {
  const s = createBattle(c, 1);
  step(s, c, [{ type: 'queue', side: 0, unitId: 'levy' }]);
  for (let i = 1; i < 299; i++) step(s, c, []);
  expect(s.units).toHaveLength(0);
});
test('wave emits spawn and wave events, melee ranks in front of ranged, ranks centred and stacked forward from the base front', () => {
  const s = createBattle(c, 1); s.players[0].gold = 9999;
  const order = ['bowman', 'levy', 'bowman', 'levy', 'levy', 'levy', 'levy', 'levy'];
  step(s, c, order.map((unitId) => ({ type: 'queue' as const, side: 0 as const, unitId })));
  let ev: ReturnType<typeof step> = [];
  for (let i = 1; i < 300; i++) ev = step(s, c, []);
  expect(ev).toContainEqual({ type: 'wave', side: 0, count: 8 });
  expect(ev.filter((e) => e.type === 'spawn')).toHaveLength(8);
  // 6 levies (melee) first, then 2 bowmen
  expect(s.units.map((u) => u.defId)).toEqual(['levy', 'levy', 'levy', 'levy', 'levy', 'levy', 'bowman', 'bowman']);
  // a full melee rank of 5 in front, a lone levy centred behind it, then the bowmen centred on the base front
  expect(s.units.map((u) => u.z)).toEqual([-24, -12, 0, 12, 24, 0, -6, 6]);
  expect(s.units.map((u) => u.x)).toEqual([64, 64, 64, 64, 64, 52, 40, 40]);
  expect(new Set(s.units.map((u) => u.id)).size).toBe(8);
});
test('side 1 stacks forward too (toward -x)', () => {
  const s = createBattle(c, 1); s.players[1].gold = 9999;
  step(s, c, Array.from({ length: 6 }, () => ({ type: 'queue' as const, side: 1 as const, unitId: 'levy' })));
  for (let i = 1; i < 300; i++) step(s, c, []);
  expect(s.units.map((u) => u.x)).toEqual([948, 948, 948, 948, 948, 960]);
});
test('the next wave comes 450 ticks later', () => {
  const s = createBattle(c, 1);
  for (let i = 0; i < 300; i++) step(s, c, []);
  step(s, c, [{ type: 'queue', side: 0, unitId: 'levy' }]);
  for (let i = 1; i < 449; i++) step(s, c, []);
  expect(s.units).toHaveLength(0);
  step(s, c, []);
  expect(s.units).toHaveLength(1);
});

test('a full 50-supply wave stays inside the lane on both sides', () => {
  const s = createBattle(c, 1); s.players[0].gold = s.players[1].gold = 99999;
  const cmds = [0, 1].flatMap((side) => Array.from({ length: 50 }, () => ({ type: 'queue' as const, side: side as 0 | 1, unitId: 'levy' })));
  step(s, c, cmds);
  for (let i = 1; i < 300; i++) step(s, c, []);
  expect(s.units).toHaveLength(100);
  expect(Math.min(...s.units.map((u) => u.x))).toBeGreaterThanOrEqual(0);
  expect(Math.max(...s.units.map((u) => u.x))).toBeLessThanOrEqual(c.rules.laneLength);
});

test('a 150-levy shipped wave spawns inside the field: base front to 2 spacings forward, z clamped, no shared spot', () => {
  const k = loadContent();
  const s = createBattle(k, 1); s.players[0].gold = s.players[1].gold = 1e6;
  step(s, k, [0, 1].flatMap((side) => Array.from({ length: 150 }, () => ({ type: 'queue' as const, side: side as 0 | 1, unitId: 'levy' }))));
  const events = [];
  for (let i = 1; i < k.rules.firstWaveTicks; i++) events.push(...step(s, k, []));
  expect(s.units).toHaveLength(300);
  const sp = k.rules.formationSpacing, zLim = k.rules.laneWidth / 2 - k.units.levy!.radius;
  // spawn positions, before any separation: read them back from a fresh formation
  for (const side of [0, 1] as const) {
    const spots = formation(k, side, 150, 0, k.units.levy!.radius);
    const front = side === 0 ? k.rules.baseFrontOffset : k.rules.laneLength - k.rules.baseFrontOffset;
    for (const [x, z] of spots) {
      expect(Math.abs(x - front)).toBeLessThanOrEqual(2 * sp + 1e-9);
      expect(side === 0 ? x >= front : x <= front).toBe(true);
      expect(Math.abs(z)).toBeLessThanOrEqual(zLim + 1e-9);
    }
    expect(new Set(spots.map(([x, z]) => `${x},${z}`)).size).toBe(150);
  }
});

test('income boosts are paid when the unit spawns, not when it is queued', () => {
  const s = createBattle(c, 1); s.players[0].gold = 9999;
  step(s, c, [{ type: 'queue', side: 0, unitId: 'knight' }, { type: 'queue', side: 0, unitId: 'bowman' }]);
  expect(s.players[0].incomeTenths).toBe(100);
  for (let i = 1; i < 300; i++) step(s, c, []);
  expect(s.players[0].incomeTenths).toBe(100 + c.units.knight!.incomeBoostTenths + c.units.bowman!.incomeBoostTenths);
});

test('auto-recruit: at the horn the lock spends the affordable gold, respects supply, and stops when cleared', () => {
  const s = createBattle(c, 1);
  step(s, c, [{ type: 'autoRecruit', side: 0, unitId: 'bowman' }, { type: 'queue', side: 0, unitId: 'levy' }]);
  for (let i = 1; i < 299; i++) step(s, c, []);
  const gold = s.players[0].gold;
  const ev = step(s, c, []);
  const cost = c.units.bowman!.cost;
  const n = s.units.filter((u) => u.defId === 'bowman').length; // the horn tick's income lands first, then the lock buys
  expect(n).toBeGreaterThanOrEqual(Math.floor(gold / cost));
  expect(ev).toContainEqual({ type: 'wave', side: 0, count: 1 + n });
  expect(s.players[0].gold).toBeLessThan(cost);
  expect(s.players[0].gold + n * cost).toBeGreaterThanOrEqual(gold);
  expect(s.players[0].supplyUsed).toBe(1 + n);

  // supply: 9999 gold but only 3 supply free
  const t = createBattle(c, 1); t.players[0].gold = 9999; t.players[0].supplyUsed = c.rules.supplyCap - 3;
  step(t, c, [{ type: 'autoRecruit', side: 0, unitId: 'levy' }]);
  for (let i = 1; i < 300; i++) step(t, c, []);
  expect(t.units).toHaveLength(3);
  expect(t.players[0].supplyUsed).toBe(c.rules.supplyCap);

  // cleared: nothing is bought at the next horn
  const u = createBattle(c, 1);
  step(u, c, [{ type: 'autoRecruit', side: 0, unitId: 'levy' }, { type: 'autoRecruit', side: 0, unitId: null }]);
  for (let i = 1; i < 300; i++) step(u, c, []);
  expect(u.units).toHaveLength(0);
});

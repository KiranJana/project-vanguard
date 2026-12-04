import { expect, test } from 'vitest';
import { planContent } from './fixture';
import { createBattle, step } from '../src/index';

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
test('wave emits spawn and wave events, melee ranks before ranged, ranks centred and stacked back', () => {
  const s = createBattle(c, 1); s.players[0].gold = 9999;
  const order = ['bowman', 'levy', 'bowman', 'levy', 'levy', 'levy', 'levy', 'levy'];
  step(s, c, order.map((unitId) => ({ type: 'queue' as const, side: 0 as const, unitId })));
  let ev: ReturnType<typeof step> = [];
  for (let i = 1; i < 300; i++) ev = step(s, c, []);
  expect(ev).toContainEqual({ type: 'wave', side: 0, count: 8 });
  expect(ev.filter((e) => e.type === 'spawn')).toHaveLength(8);
  // 6 levies (melee) first, then 2 bowmen
  expect(s.units.map((u) => u.defId)).toEqual(['levy', 'levy', 'levy', 'levy', 'levy', 'levy', 'bowman', 'bowman']);
  // a full melee rank of 5, a lone levy centred behind it, then the bowmen centred on a fresh rank
  expect(s.units.map((u) => u.z)).toEqual([-24, -12, 0, 12, 24, 0, -6, 6]);
  expect(s.units.map((u) => u.x)).toEqual([40, 40, 40, 40, 40, 28, 16, 16]);
  expect(new Set(s.units.map((u) => u.id)).size).toBe(8);
});
test('side 1 is pushed back toward its own base', () => {
  const s = createBattle(c, 1); s.players[1].gold = 9999;
  step(s, c, Array.from({ length: 6 }, () => ({ type: 'queue' as const, side: 1 as const, unitId: 'levy' })));
  for (let i = 1; i < 300; i++) step(s, c, []);
  expect(s.units.map((u) => u.x)).toEqual([960, 960, 960, 960, 960, 972]);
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

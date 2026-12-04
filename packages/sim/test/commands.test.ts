import { expect, test } from 'vitest';
import { planContent } from './fixture';
import { createBattle, step } from '../src/index';

const c = planContent;

test('queue deducts gold, adds supply and income', () => {
  const s = createBattle(c, 1);
  expect(step(s, c, [{ type: 'queue', side: 0, unitId: 'levy' }])).toEqual([]);
  expect(s.players[0]).toMatchObject({ gold: 120, supplyUsed: 1, incomeTenths: 103, queue: ['levy'] });
});
test('queue rejects when gold is short; gold never goes negative', () => {
  const s = createBattle(c, 1);
  const ev = step(s, c, [{ type: 'queue', side: 0, unitId: 'juggernaut' }]);
  expect(ev).toContainEqual({ type: 'rejected', side: 0, reason: 'gold' });
  expect(s.players[0].gold).toBe(150);
});
test('queue rejects past the supply cap of 50', () => {
  const s = createBattle(c, 1); s.players[0].gold = 99999;
  const cmds = Array.from({ length: 51 }, () => ({ type: 'queue' as const, side: 0 as const, unitId: 'levy' }));
  const ev = step(s, c, cmds);
  expect(ev).toEqual([{ type: 'rejected', side: 0, reason: 'supply' }]);
  expect(s.players[0].supplyUsed).toBe(50);
  expect(s.players[0].queue).toHaveLength(50);
});
test('unknown unit is rejected', () => {
  const s = createBattle(c, 1);
  expect(step(s, c, [{ type: 'queue', side: 1, unitId: 'dragon' }])).toEqual([{ type: 'rejected', side: 1, reason: 'unknown-unit' }]);
});
test('dequeue is a full undo: gold, supply and the income boost', () => {
  const s = createBattle(c, 1);
  step(s, c, [{ type: 'queue', side: 0, unitId: 'levy' }, { type: 'dequeue', side: 0, unitId: 'levy' }]);
  expect(s.players[0]).toMatchObject({ gold: 150, supplyUsed: 0, incomeTenths: 100, queue: [] });
});
test('mashing queue+refund does not grow income', () => {
  const s = createBattle(c, 1);
  for (let i = 0; i < 50; i++) step(s, c, [{ type: 'queue', side: 0, unitId: 'levy' }, { type: 'dequeue', side: 0, unitId: 'levy' }]);
  expect(s.players[0].incomeTenths).toBe(100);
});
test('dequeue of a unit not in the queue is rejected', () => {
  const s = createBattle(c, 1);
  expect(step(s, c, [{ type: 'dequeue', side: 0, unitId: 'levy' }])).toEqual([{ type: 'rejected', side: 0, reason: 'not-queued' }]);
});
test('dequeue removes the most recently queued copy', () => {
  const s = createBattle(c, 1);
  step(s, c, [{ type: 'queue', side: 0, unitId: 'levy' }, { type: 'queue', side: 0, unitId: 'bowman' }, { type: 'queue', side: 0, unitId: 'levy' }, { type: 'dequeue', side: 0, unitId: 'levy' }]);
  expect(s.players[0].queue).toEqual(['levy', 'bowman']);
});

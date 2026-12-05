import { expect, test } from 'vitest';
import { planContent } from './fixture';
import { createBattle, step } from '../src/index';

const c = planContent;

test('queue deducts gold and adds supply; income waits for the spawn', () => {
  const s = createBattle(c, 1);
  expect(step(s, c, [{ type: 'queue', side: 0, unitId: 'levy' }])).toEqual([]);
  expect(s.players[0]).toMatchObject({ gold: 120, supplyUsed: 1, incomeTenths: 100, queue: ['levy'] });
});
test('queue rejects when gold is short; gold never goes negative', () => {
  const s = createBattle(c, 1);
  const ev = step(s, c, [{ type: 'queue', side: 0, unitId: 'juggernaut' }]);
  expect(ev).toContainEqual({ type: 'rejected', side: 0, reason: 'gold', unitId: 'juggernaut' });
  expect(s.players[0].gold).toBe(150);
});
test('queue rejects past the supply cap of 50', () => {
  const s = createBattle(c, 1); s.players[0].gold = 99999;
  const cmds = Array.from({ length: 51 }, () => ({ type: 'queue' as const, side: 0 as const, unitId: 'levy' }));
  const ev = step(s, c, cmds);
  expect(ev).toEqual([{ type: 'rejected', side: 0, reason: 'supply', unitId: 'levy' }]);
  expect(s.players[0].supplyUsed).toBe(50);
  expect(s.players[0].queue).toHaveLength(50);
});
test('unknown unit is rejected', () => {
  const s = createBattle(c, 1);
  expect(step(s, c, [{ type: 'queue', side: 1, unitId: 'dragon' }])).toEqual([{ type: 'rejected', side: 1, reason: 'unknown-unit', unitId: 'dragon' }]);
});
test('dequeue is a full undo: gold and supply (income never moved)', () => {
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
  expect(step(s, c, [{ type: 'dequeue', side: 0, unitId: 'levy' }])).toEqual([{ type: 'rejected', side: 0, reason: 'not-queued', unitId: 'levy' }]);
});
test('dequeue removes the most recently queued copy', () => {
  const s = createBattle(c, 1);
  step(s, c, [{ type: 'queue', side: 0, unitId: 'levy' }, { type: 'queue', side: 0, unitId: 'bowman' }, { type: 'queue', side: 0, unitId: 'levy' }, { type: 'dequeue', side: 0, unitId: 'levy' }]);
  expect(s.players[0].queue).toEqual(['levy', 'bowman']);
});
test('queue, an income tick, then refund leaves gold and income exactly as if nothing happened', () => {
  const s = createBattle(c, 1), ref = createBattle(c, 1);
  step(s, c, [{ type: 'queue', side: 0, unitId: 'knight' }]); step(ref, c, []);
  for (let i = 1; i < 45; i++) { step(s, c, []); step(ref, c, []); } // crosses the income tick at 30
  step(s, c, [{ type: 'dequeue', side: 0, unitId: 'knight' }]); step(ref, c, []);
  expect(s.players[0]).toMatchObject({ gold: ref.players[0].gold, incomeTenths: ref.players[0].incomeTenths, incomeAcc: ref.players[0].incomeAcc, supplyUsed: 0 });
});
test('autoRecruit sets and clears the lock; an unknown unit is rejected', () => {
  const s = createBattle(c, 1);
  expect(step(s, c, [{ type: 'autoRecruit', side: 0, unitId: 'knight' }])).toEqual([]);
  expect(s.players[0].autoRecruit).toBe('knight');
  expect(step(s, c, [{ type: 'autoRecruit', side: 0, unitId: 'dragon' }])).toEqual([{ type: 'rejected', side: 0, reason: 'unknown-unit', unitId: 'dragon' }]);
  expect(s.players[0].autoRecruit).toBe('knight');
  step(s, c, [{ type: 'autoRecruit', side: 0, unitId: null }]);
  expect(s.players[0].autoRecruit).toBeNull();
});
test('a stance order emits a stance event; accepted commands are reported', () => {
  const s = createBattle(c, 1);
  const accepted: Parameters<typeof step>[3] = [];
  const ev = step(s, c, [{ type: 'stance', side: 1, stance: 'fallback' }, { type: 'queue', side: 0, unitId: 'juggernaut' }], accepted);
  expect(ev).toContainEqual({ type: 'stance', side: 1, stance: 'fallback', lineX: s.players[1].lineX });
  expect(accepted).toEqual([{ type: 'stance', side: 1, stance: 'fallback' }]);
});

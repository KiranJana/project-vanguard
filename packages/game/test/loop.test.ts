import { expect, test } from 'vitest';
import { loadContent } from '@vanguard/content';
import { EASY } from '@vanguard/sim';
import { advanceClock, Battle, MAX_CATCHUP_TICKS, TICK_MS } from '../src/loop';

test('constants', () => {
  expect(TICK_MS).toBeCloseTo(1000 / 30, 10);
  expect(MAX_CATCHUP_TICKS).toBe(5);
});
test('1 s at 1x over 60 frames → 30 ticks', () => {
  let acc = 0, ticks = 0;
  for (let f = 0; f < 60; f++) { const r = advanceClock(acc, 1000 / 60, 1, false); acc = r.accMs; ticks += r.ticks; }
  expect(ticks).toBe(30);
});
test('a 10 s stall is clamped to 5 ticks and the excess is dropped', () => { // Review Focus #1
  const r = advanceClock(0, 10_000, 1, false);
  expect(r.ticks).toBe(5);
  expect(r.accMs).toBeLessThan(TICK_MS);
});
test('paused → 0 ticks', () => expect(advanceClock(0, 1000, 3, true).ticks).toBe(0));
test('3x speed triples ticks (within catch-up cap)', () => expect(advanceClock(0, 50, 3, false).ticks).toBe(4));
test('alpha is the fraction of the next tick', () => {
  const r = advanceClock(0, TICK_MS * 1.5, 1, false);
  expect(r.ticks).toBe(1);
  expect(r.alpha).toBeCloseTo(0.5, 5);
});

test('Battle steps the sim from wall time, applies player commands, and lets the AI play side 1', () => {
  const b = new Battle(loadContent(), 1, EASY);
  b.dispatch({ type: 'queue', side: 0, unitId: 'levy' });
  b.update(TICK_MS + 0.01);
  expect(b.state.tick).toBe(1);
  expect(b.state.players[0].queue).toEqual(['levy']);
  expect(b.state.players[1].queue.length).toBeGreaterThan(0); // EASY spends its 150 starting gold at tick 0
});
test('Battle paused does not advance; speed multiplies', () => {
  const b = new Battle(loadContent(), 1, EASY);
  b.paused = true; b.update(1000); expect(b.state.tick).toBe(0);
  b.paused = false; b.speed = 2; b.update(TICK_MS * 2 + 0.01); expect(b.state.tick).toBe(4);
});
test('dispatch applies immediately and returns the rejection', () => {
  const b = new Battle(loadContent(), 1, EASY);
  expect(b.dispatch({ type: 'queue', side: 0, unitId: 'juggernaut' })).toEqual({ type: 'rejected', side: 0, reason: 'gold' });
  b.paused = true;
  expect(b.dispatch({ type: 'queue', side: 0, unitId: 'levy' })).toBeNull();
  expect(b.state.players[0].queue).toEqual(['levy']);
  expect(b.state.tick).toBe(0);
});
test('Battle returns the events of every tick it ran', () => {
  const b = new Battle(loadContent(), 1, EASY);
  const events = b.update(TICK_MS * 3 + 0.01);
  expect(b.state.tick).toBe(3);
  expect(Array.isArray(events)).toBe(true);
});

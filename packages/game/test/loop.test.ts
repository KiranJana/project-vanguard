import { expect, test } from 'vitest';
import { loadContent } from '@vanguard/content';
import { EASY, hashState, HARD, NORMAL, runMatch } from '@vanguard/sim';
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
  expect(b.state.players[0].queue).toEqual([]); // running: it applies at the start of the next tick
  b.update(TICK_MS + 0.01);
  expect(b.state.tick).toBe(1);
  expect(b.state.players[0].queue).toEqual(['levy']);
  expect(b.state.players[1].queue.length).toBeGreaterThan(0); // EASY spends its starting gold at tick 0
});
test('Battle paused does not advance; speed multiplies', () => {
  const b = new Battle(loadContent(), 1, EASY);
  b.paused = true; b.update(1000); expect(b.state.tick).toBe(0);
  b.paused = false; b.speed = 2; b.update(TICK_MS * 2 + 0.01); expect(b.state.tick).toBe(4);
});
test('rejections come back as events; while paused a command applies at once and its events come out of the next update', () => {
  const b = new Battle(loadContent(), 1, EASY);
  b.dispatch({ type: 'queue', side: 0, unitId: 'juggernaut' });
  expect(b.update(TICK_MS + 0.01)).toContainEqual({ type: 'rejected', side: 0, reason: 'gold', unitId: 'juggernaut' });
  b.paused = true;
  b.dispatch({ type: 'queue', side: 0, unitId: 'levy' });
  expect(b.state.players[0].queue).toEqual(['levy']);
  b.dispatch({ type: 'stance', side: 0, stance: 'hold' });
  expect(b.update(16)).toContainEqual(expect.objectContaining({ type: 'stance', side: 0, stance: 'hold' }));
  expect(b.state.tick).toBe(1);
});
test('Battle returns the events of every tick it ran', () => {
  const b = new Battle(loadContent(), 1, EASY);
  const events = b.update(TICK_MS * 3 + 0.01);
  expect(b.state.tick).toBe(3);
  expect(Array.isArray(events)).toBe(true);
});
test('one command path: an AI-vs-AI Battle ends in exactly the state runMatch reaches', () => {
  const c = loadContent();
  for (const seed of [2, 5]) {
    const b = new Battle(c, seed, NORMAL, HARD); // HARD plays side 0, NORMAL side 1
    b.speed = 3;
    while (b.state.winner === null) b.update(TICK_MS * 1.5);
    expect(hashState(b.state)).toBe(runMatch(c, seed, [HARD, NORMAL]).finalHash);
  }
});

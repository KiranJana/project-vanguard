import { expect, test } from 'vitest';
import { loadContent } from '@vanguard/content';
import { createBattle, makeRng, nextRandom } from '../src/index';

const c = loadContent();

test('rng is deterministic per seed', () => {
  const a = createBattle(c, 42), b = createBattle(c, 42);
  expect([nextRandom(a), nextRandom(a)]).toEqual([nextRandom(b), nextRandom(b)]);
});
test('different seeds diverge', () => {
  expect(nextRandom(createBattle(c, 1))).not.toBe(nextRandom(createBattle(c, 2)));
});
test('values stay in [0,1) and makeRng matches the state-held generator', () => {
  const s = createBattle(c, 7); const r = makeRng(7);
  for (let i = 0; i < 1000; i++) {
    const v = nextRandom(s);
    expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1);
    expect(r()).toBe(v);
  }
});

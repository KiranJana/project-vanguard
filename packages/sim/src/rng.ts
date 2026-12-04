import type { BattleState } from './types';

/** One mulberry32 step: returns [nextState, value in [0,1)]. Integer-only, identical on every platform. */
function mulberry32(a: number): [number, number] {
  const s = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [s, ((t ^ (t >>> 14)) >>> 0) / 4294967296];
}

/** Draws from the battle's own seeded generator (the only randomness the sim may use). */
export function nextRandom(state: BattleState): number {
  const [s, v] = mulberry32(state.rng);
  state.rng = s;
  return v;
}

/** A standalone generator with the same sequence as a battle created with `seed` (used by AI controllers). */
export function makeRng(seed: number): () => number {
  let a = seed | 0;
  return () => {
    const [s, v] = mulberry32(a);
    a = s;
    return v;
  };
}

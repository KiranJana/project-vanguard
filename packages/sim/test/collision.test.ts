import { expect, test } from 'vitest';
import { loadContent } from '@vanguard/content';
import { planContent } from './fixture';
import { createBattle, formation, hashState, separate, spawnUnit, step, type BattleState, type Content } from '../src/index';

const c = planContent;
const radius = (k: Content, id: string) => k.units[id]!.radius;

function worstOverlap(s: BattleState, k: Content): number {
  let worst = 0;
  for (let i = 0; i < s.units.length; i++) for (let j = i + 1; j < s.units.length; j++) {
    const a = s.units[i]!, b = s.units[j]!;
    const d = Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
    worst = Math.max(worst, radius(k, a.defId) + radius(k, b.defId) - d);
  }
  return worst;
}

test('separate pushes an overlapping pair apart to touching, the bigger unit moving less', () => {
  const s = createBattle(c, 1);
  const lv = spawnUnit(s, c, 0, 'levy', 500, 0);        // r 6
  const jg = spawnUnit(s, c, 1, 'juggernaut', 506, 0);  // r 12, overlap 12
  separate(s.units, { ...c, rules: { ...c.rules, separationIterations: 1 } });
  expect(jg.x - lv.x).toBeCloseTo(18, 6);
  expect(500 - lv.x).toBeGreaterThan(jg.x - 506);
});

test('exact overlaps split on z deterministically', () => {
  const s = createBattle(c, 1);
  const a = spawnUnit(s, c, 0, 'levy', 500, 0), b = spawnUnit(s, c, 0, 'levy', 500, 0);
  separate(s.units, c);
  expect(a.z).toBeLessThan(0); expect(b.z).toBeGreaterThan(0);
});

test('a big clash on the shipped field settles with no meaningful overlap and stays in the lane', () => {
  const k = loadContent();
  const s = createBattle(k, 3); s.waveCountdown = 1e9;
  const ids = k.faction.roster;
  for (let i = 0; i < 60; i++) {
    spawnUnit(s, k, 0, ids[i % ids.length]!, 440 + (i % 6) * 4, (i % 10) * 6 - 30);
    spawnUnit(s, k, 1, ids[(i + 3) % ids.length]!, 560 - (i % 6) * 4, (i % 10) * 6 - 30);
  }
  for (let t = 0; t < 300; t++) step(s, k, []);
  expect(worstOverlap(s, k)).toBeLessThan(3);
  const half = k.rules.laneWidth / 2;
  expect(s.units.every((u) => Math.abs(u.z) <= half && u.x >= 0 && u.x <= k.rules.laneLength)).toBe(true);
});

test('a wave of 20 spreads across at least 70% of the shipped lane width', () => {
  const k = loadContent();
  const zs = formation(k, 0, 20, 0).map(([, z]) => z);
  expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThanOrEqual(0.7 * k.rules.laneWidth);
});

test('2D clash is deterministic: same seed and inputs, same hash', () => {
  const k = loadContent();
  const play = () => {
    const s = createBattle(k, 9); s.players[0].gold = s.players[1].gold = 5000;
    const q = (side: 0 | 1, unitId: string) => ({ type: 'queue' as const, side, unitId });
    step(s, k, [...Array.from({ length: 12 }, () => q(0, 'levy')), q(0, 'knight'), q(1, 'juggernaut'), ...Array.from({ length: 8 }, () => q(1, 'bowman'))]);
    for (let t = 0; t < 1500 && s.winner === null; t++) step(s, k, []);
    return hashState(s);
  };
  expect(play()).toBe(play());
});

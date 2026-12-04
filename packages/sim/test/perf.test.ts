import { expect, test } from 'vitest';
import { loadContent } from '@vanguard/content';
import { createBattle, spawnUnit, step } from '../src/index';

const c = loadContent();

test('perf: 1000 units, average step < 2 ms', () => {
  const s = createBattle(c, 1); s.waveCountdown = 1e9;
  const roster = c.faction.roster;
  for (let i = 0; i < 500; i++) {
    const def = roster[i % roster.length]!; const z = c.rules.laneSlots[i % 5]!;
    spawnUnit(s, c, 0, def, 300 + (i % 100) * 2, z);
    spawnUnit(s, c, 1, def, 700 - (i % 100) * 2, z);
  }
  for (let i = 0; i < 30; i++) step(s, c, []); // warm-up (JIT)
  const t0 = performance.now();
  for (let i = 0; i < 300; i++) step(s, c, []);
  const avg = (performance.now() - t0) / 300;
  console.log(`avg step ${avg.toFixed(3)} ms, ${s.units.length} units left`);
  expect(avg).toBeLessThan(2);
});

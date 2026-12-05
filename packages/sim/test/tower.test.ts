import { expect, test } from 'vitest';
import { createBattle, spawnUnit, step, type Content, type SimEvent } from '../src/index';
import { planContent } from './fixture';

const withTower: Content = { ...planContent, rules: { ...planContent.rules, towerDamage: 20, towerCooldownTicks: 30, towerRange: 150 } };
const fresh = (c: Content) => { const s = createBattle(c, 1); s.waveCountdown = 1e9; return s; };
const shots = (ev: SimEvent[]) => ev.filter((e) => e.type === 'towerShot');

test('base tower shoots the nearest enemy in range for flat damage', () => {
  const c = withTower; const s = fresh(c);
  const near = spawnUnit(s, c, 1, 'knight', 100, 0); near.cooldown = 999;   // 60 from side 0's base front (40)
  const far = spawnUnit(s, c, 1, 'levy', 150, 0); far.cooldown = 999;
  const ev = step(s, c, []);
  expect(shots(ev)).toEqual([{ type: 'towerShot', side: 0, targetId: near.id, defId: 'knight', x: 100, z: 0 }]);
  expect(ev).toContainEqual({ type: 'hit', targetId: near.id, amount: 20, defId: 'knight', x: 100, z: 0 });
});
test('tower fires once per cooldown and ignores enemies out of range', () => {
  const c = withTower; const s = fresh(c);
  const u = spawnUnit(s, c, 1, 'juggernaut', 150, 0); u.cooldown = 999;
  const out = spawnUnit(s, c, 0, 'levy', 700, 0); out.cooldown = 999;       // 260 from side 1's base front: out of range
  let n = 0;
  for (let i = 0; i < 60; i++) { u.cooldown = 999; out.cooldown = 999; u.x = 150; out.x = 700; n += shots(step(s, c, [])).length; }
  expect(n).toBe(2); // ticks 0 and 30, side 0 only
});
test('towerDamage 0 disables towers', () => {
  const s = fresh(planContent);
  spawnUnit(s, planContent, 1, 'levy', 60, 0).cooldown = 999;
  expect(shots(step(s, planContent, []))).toEqual([]);
});

test('tower damage fades linearly to 0 between towerFalloffStartTicks and towerFalloffEndTicks', () => {
  const c: Content = { ...withTower, rules: { ...withTower.rules, towerFalloffStartTicks: 1000, towerFalloffEndTicks: 2000 } };
  const hitAt = (tick: number) => {
    const s = fresh(c); s.tick = tick;
    const u = spawnUnit(s, c, 1, 'juggernaut', 100, 0); u.cooldown = 999;
    return step(s, c, []).find((e) => e.type === 'hit' && e.targetId === u.id);
  };
  expect(hitAt(999)).toEqual(expect.objectContaining({ amount: 20 }));
  expect(hitAt(1500)).toEqual(expect.objectContaining({ amount: 10 }));
  expect(hitAt(2000)).toBeUndefined();
});

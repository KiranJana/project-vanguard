import { expect, test } from 'vitest';
import { planContent } from './fixture';
import { createBattle, step } from '../src/index';

const c = planContent;

test('createBattle starts from the rules', () => {
  const s = createBattle(c, 1);
  expect(s.players[0]).toMatchObject({ gold: 150, incomeTenths: 100, incomeAcc: 0, supplyUsed: 0, baseHp: 3000, queue: [] });
  expect(s.waveCountdown).toBe(300);
  expect(s.tick).toBe(0);
  expect(s.winner).toBeNull();
});
test('income: 10 g/s base → +10 gold after 30 ticks', () => {
  const s = createBattle(c, 1); for (let i = 0; i < 30; i++) step(s, c, []);
  expect(s.players[0].gold).toBe(160);
  expect(s.players[1].gold).toBe(160);
});
test('no income before the interval completes', () => {
  const s = createBattle(c, 1); for (let i = 0; i < 29; i++) step(s, c, []);
  expect(s.players[0].gold).toBe(150);
});
test('fractional income accumulates: one spawned levy (+0.3 g/s) → +103 gold over the next 10 s', () => {
  const s = createBattle(c, 1); step(s, c, [{ type: 'queue', side: 0, unitId: 'levy' }]);
  for (let i = 1; i < c.rules.firstWaveTicks; i++) step(s, c, []);
  expect(s.units).toHaveLength(1);
  expect(s.players[0].incomeTenths).toBe(103); // the boost starts when the unit spawns
  const g0 = s.players[0].gold; for (let i = 0; i < 300; i++) step(s, c, []);
  expect(s.players[0].gold - g0).toBe(103);
});
test('maxIncomeTenths caps spawn boosts; 0 leaves income uncapped', () => {
  const run = (maxIncomeTenths: number): number => {
    const k = { ...c, rules: { ...c.rules, maxIncomeTenths } };
    const s = createBattle(k, 1); s.players[0].gold = 1000;
    step(s, k, Array.from({ length: 5 }, () => ({ type: 'queue' as const, side: 0 as const, unitId: 'levy' })));
    for (let i = 1; i < k.rules.firstWaveTicks; i++) step(s, k, []);
    expect(s.units.filter((u) => u.side === 0)).toHaveLength(5);
    return s.players[0].incomeTenths;
  };
  expect(run(0)).toBe(115);   // 100 base + 5 levies × 3
  expect(run(106)).toBe(106); // clamped at the cap
  expect(run(200)).toBe(115); // a cap above the total changes nothing
});

import fc from 'fast-check';
import { expect, test } from 'vitest';
import { loadContent } from '@vanguard/content';
import { createBattle, step, type Command } from '../src/index';

const c = loadContent();

test('invariants hold for random command streams', () => {
  let steps = 0;
  fc.assert(fc.property(
    fc.integer(),
    fc.array(fc.record({ tick: fc.nat(3000), side: fc.constantFrom(0 as const, 1 as const), unit: fc.constantFrom(...c.faction.roster), dq: fc.boolean() }), { maxLength: 60 }),
    (seed, cmds) => {
      const s = createBattle(c, seed);
      s.players[0].gold = s.players[1].gold = 2000; // enough to field real armies
      const byTick = new Map<number, Command[]>();
      for (const k of cmds) {
        const list = byTick.get(k.tick) ?? [];
        list.push({ type: k.dq ? 'dequeue' : 'queue', side: k.side, unitId: k.unit });
        byTick.set(k.tick, list);
      }
      for (let t = 0; t < 3000 && s.winner === null; t++) {
        step(s, c, byTick.get(t) ?? []); steps++;
        for (const p of s.players) {
          if (p.gold < 0 || !Number.isInteger(p.gold)) return false;
          if (p.supplyUsed < 0 || p.supplyUsed > c.rules.supplyCap) return false;
          if (!Number.isInteger(p.baseHp) || p.baseHp < 0) return false;
        }
        for (const u of s.units) {
          if (!Number.isInteger(u.hp) || u.hp > u.maxHp || u.hp <= 0) return false;
          if (Number.isNaN(u.x) || u.x < 0 || u.x > c.rules.laneLength) return false;
        }
      }
      return true;
    },
  ), { numRuns: 200 });
  expect(steps).toBeGreaterThan(200 * 1000); // the property really stepped the sim
});

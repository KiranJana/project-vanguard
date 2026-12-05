import fc from 'fast-check';
import { expect, test } from 'vitest';
import { loadContent } from '@vanguard/content';
import { planContent } from './fixture';
import { baseFront, createBattle, step, type BattleState, type Command, type Content, type Stance } from '../src/index';

/** One way the state can be wrong, or null. Checked after every tick. */
function violation(s: BattleState, c: Content): string | null {
  const halfW = c.rules.laneWidth / 2, xMin = baseFront(c, 0), xMax = baseFront(c, 1);
  for (const side of [0, 1] as const) {
    const p = s.players[side];
    if (p.gold < 0 || !Number.isInteger(p.gold)) return `gold ${p.gold}`;
    if (p.supplyUsed < 0 || p.supplyUsed > c.rules.supplyCap) return `supplyUsed ${p.supplyUsed}`;
    if (!Number.isInteger(p.baseHp) || p.baseHp < 0) return `baseHp ${p.baseHp}`;
    // Supply is held by every live unit and every queued one, nothing else.
    const held = s.units.filter((u) => u.side === side).reduce((n, u) => n + c.units[u.defId]!.supply, 0)
      + p.queue.reduce((n, id) => n + c.units[id]!.supply, 0);
    if (held !== p.supplyUsed) return `side ${side} supplyUsed ${p.supplyUsed} ≠ field + queue ${held}`;
  }
  for (const u of s.units) {
    if (!Number.isInteger(u.hp) || u.hp > u.maxHp || u.hp <= 0) return `unit ${u.id} hp ${u.hp}`;
    if (Number.isNaN(u.x) || u.x < xMin || u.x > xMax) return `unit ${u.id} x ${u.x} outside [${xMin}, ${xMax}]`;
    if (Number.isNaN(u.z) || Math.abs(u.z) > halfW) return `unit ${u.id} z ${u.z} outside ±${halfW}`;
  }
  return null;
}

const STANCES: Stance[] = ['advance', 'hold', 'fallback'];

function property(c: Content, gold: number, ticks: number, numRuns: number) {
  let steps = 0;
  const cmd = fc.record({
    tick: fc.nat(ticks), side: fc.constantFrom(0 as const, 1 as const), unit: fc.constantFrom(...c.faction.roster),
    kind: fc.constantFrom('queue', 'queue', 'queue', 'dequeue', 'stance', 'auto', 'unauto'), stance: fc.constantFrom(...STANCES),
  });
  fc.assert(fc.property(fc.integer(), fc.array(cmd, { maxLength: 60 }), (seed, cmds) => {
    const s = createBattle(c, seed);
    s.players[0].gold = s.players[1].gold = gold; // enough to field real armies
    const byTick = new Map<number, Command[]>();
    for (const k of cmds) {
      const list = byTick.get(k.tick) ?? [];
      const side = k.side;
      list.push(
        k.kind === 'stance' ? { type: 'stance', side, stance: k.stance }
          : k.kind === 'auto' ? { type: 'autoRecruit', side, unitId: k.unit }
            : k.kind === 'unauto' ? { type: 'autoRecruit', side, unitId: null }
              : { type: k.kind, side, unitId: k.unit },
      );
      byTick.set(k.tick, list);
    }
    for (let t = 0; t < ticks && s.winner === null; t++) {
      step(s, c, byTick.get(t) ?? []); steps++;
      const bad = violation(s, c);
      if (bad) throw new Error(`tick ${s.tick}: ${bad}`);
    }
    return true;
  }), { numRuns });
  return steps;
}

test('invariants hold for random command streams (fixture)', () => {
  expect(property(planContent, 2000, 3000, 150)).toBeGreaterThan(150 * 1000); // the property really stepped the sim
});

test('invariants hold for random command streams (shipped content: towers, variance, siege rules on)', () => {
  expect(property(loadContent(), 3000, 2400, 60)).toBeGreaterThan(60 * 1000);
}, 60_000);

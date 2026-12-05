import { expect, test } from 'vitest';
import { loadContent } from '@vanguard/content';
import {
  counterBot, createBattle, EASY, ecoOpener, favorBot, HARD, makeRng, makeView, NORMAL, randomBot, runMatch, spamBot, step,
  type Command, type Controller, type PlayerView,
} from '../src/index';

const c = loadContent();
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

function viewWith(over: Partial<PlayerView>): PlayerView {
  return { ...makeView(createBattle(c, 1), c, 0), tick: 900, gold: 300, ...over };
}
/** Only the recruit orders (decide may also return a stance order). */
const queues = (cmds: Command[]) => cmds.flatMap((cmd) => (cmd.type === 'queue' ? [cmd] : []));
const firstQueued = (ctl: Controller, v: PlayerView) => queues(ctl.decide(v, c, makeRng(5)))[0];

test('counter AI beats random ≥ 80% over 50 seeds', () => {
  const wins = range(50).filter((s) => runMatch(c, s, [HARD, randomBot()]).winner === 0).length;
  expect(wins).toBeGreaterThanOrEqual(40);
});
// incomeTenths 0: no time to save up for a juggernaut, so the bot must pick from what 300 gold buys.
test('facing an all-armored army, counter picks halberdier or crossbowman', () => {
  const v = viewWith({ incomeTenths: 0, enemyArmor: { light: 0, armored: 12 }, enemy: { knight: 12 } });
  expect(['halberdier', 'crossbowman']).toContain(firstQueued(HARD, v)?.unitId);
});
test('facing an all-light army, counter picks duelist or battlemage', () => {
  const v = viewWith({ incomeTenths: 0, enemyArmor: { light: 12, armored: 0 }, enemy: { levy: 12 } });
  expect(['duelist', 'battlemage']).toContain(firstQueued(HARD, v)?.unitId);
});
test('with no enemies before the second wave, counter invests in income: an affordable fighter, never a healer', () => {
  const v = viewWith({ tick: 0, enemyArmor: { light: 0, armored: 0 }, enemy: {} });
  const id = firstQueued(HARD, v)?.unitId;
  expect(id).toBeDefined();
  expect(c.units[id!]!.heal).toBe(0);
  expect(c.units[id!]!.incomeBoostTenths).toBeGreaterThan(0);
  expect(ecoOpener(v, c)!.id).toBe(id);
  expect(ecoOpener({ ...v, gold: 10 }, c)).toBeNull(); // nothing affordable → no opener
});
test('with time to save, counter holds gold for its top pick instead of settling', () => {
  const v = viewWith({ gold: 300, incomeTenths: 100, enemyArmor: { light: 0, armored: 12 }, enemy: { knight: 12 } });
  expect(queues(HARD.decide(v, c, makeRng(5)))).toEqual([]);
});
test('counter keeps its reserve and only shops on scan ticks', () => {
  const v = viewWith({ gold: 1000, enemyArmor: { light: 5, armored: 5 }, enemy: { levy: 5, knight: 5 } });
  const spent = queues(HARD.decide(v, c, makeRng(1))).reduce((g, cmd) => g + c.units[cmd.unitId]!.cost, 0);
  expect(spent).toBeLessThanOrEqual(1000 - 100);
  expect(spent).toBeGreaterThan(0);
  expect(queues(NORMAL.decide({ ...v, tick: 915 }, c, makeRng(1)))).toEqual([]);
});
test('AI never issues a rejected command', () => {
  for (const seed of range(10)) {
    const s = createBattle(c, seed);
    const ais: [Controller, Controller] = [HARD, NORMAL];
    const rngs = [makeRng(seed * 2 + 1), makeRng(seed * 2 + 2)];
    let rejected = 0;
    while (s.winner === null) {
      const cmds = s.tick % 15 === 0 ? [0, 1].flatMap((side) => ais[side]!.decide(makeView(s, c, side as 0 | 1), c, rngs[side]!)) : [];
      rejected += step(s, c, cmds).filter((e) => e.type === 'rejected').length;
    }
    expect(rejected).toBe(0);
  }
});
test('random and spam bots respect gold and supply', () => {
  const v = viewWith({ gold: 10_000, supplyUsed: c.rules.supplyCap - 5 });
  const r = randomBot().decide(v, c, makeRng(3));
  expect(queues(r).reduce((n, cmd) => n + c.units[cmd.unitId]!.supply, 0)).toBeLessThanOrEqual(5);
  expect(spamBot('knight').decide(v, c, makeRng(3))).toHaveLength(1);
  expect(EASY.decide(viewWith({ gold: 29 }), c, makeRng(3))).toEqual([]);
});
test('favorBot steers about half of its army value into the favoured unit', () => {
  const r = runMatch(c, 4, [favorBot('bowman', NORMAL), NORMAL]);
  const spent = r.spent[0];
  const value = (id: string) => (spent[id] ?? 0) * c.units[id]!.cost;
  const total = Object.keys(spent).reduce((g, id) => g + value(id), 0);
  expect(value('bowman') / total).toBeGreaterThan(0.35);
  expect(value('bowman') / total).toBeLessThan(0.65);
});
test('counterBot profile is honoured', () => {
  const lazy = counterBot({ reserveFraction: 0.9, randomness: 0, scanEveryTicks: 300, fallbackBelow: 0, advanceAbove: 1 });
  const v = viewWith({ gold: 1000, enemyArmor: { light: 1, armored: 1 }, enemy: { levy: 1, knight: 1 } });
  const spent = queues(lazy.decide(v, c, makeRng(1))).reduce((g, cmd) => g + c.units[cmd.unitId]!.cost, 0);
  expect(spent).toBeLessThanOrEqual(100);
});

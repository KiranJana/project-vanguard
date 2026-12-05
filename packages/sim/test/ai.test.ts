import { expect, test } from 'vitest';
import { loadContent } from '@vanguard/content';
import { planContent } from './fixture';
import {
  counterBot, counterScore, createBattle, EASY, ecoOpener, favorBot, HARD, makeRng, makeView, NORMAL, randomBot, runMatch,
  spamBot, step, type Command, type Content, type Controller, type PlayerView,
} from '../src/index';

// Pick tests and the strength test use the shipped content (they are about this game's balance). Mechanics of the bot
// (opener, saving, reserve, scan ticks) use the frozen fixture so retuning the JSON never changes what they mean.
const c = loadContent();
const p = planContent;
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

function viewWith(over: Partial<PlayerView>, content: Content = c): PlayerView {
  return { ...makeView(createBattle(content, 1), content, 0), tick: 900, gold: 300, ...over };
}
/** Only the recruit orders (decide may also return a stance order). */
const queues = (cmds: Command[]) => cmds.flatMap((cmd) => (cmd.type === 'queue' ? [cmd] : []));
const firstQueued = (ctl: Controller, v: PlayerView, content: Content = c) => queues(ctl.decide(v, content, makeRng(5)))[0];

for (const [name, ai] of [['HARD', HARD], ['NORMAL', NORMAL]] as const) {
  test(`${name} counter AI beats random ≥ 80% over 50 seeds, playing both sides`, () => {
    const wins = range(50).filter((s) => {
      const side = (s % 2) as 0 | 1;
      const ctl: [Controller, Controller] = side === 0 ? [ai, randomBot()] : [randomBot(), ai];
      return runMatch(c, s, ctl).winner === side;
    }).length;
    expect(wins).toBeGreaterThanOrEqual(40);
  });
}
// incomeTenths 0: no time to save up for a juggernaut, so the bot must pick from what 300 gold buys.
test('facing an all-armored army, counter picks halberdier or crossbowman', () => {
  const v = viewWith({ incomeTenths: 0, enemyArmor: { light: 0, armored: 12 }, enemy: { knight: 12 } });
  expect(['halberdier', 'crossbowman']).toContain(firstQueued(HARD, v)?.unitId);
});
test('facing an all-light army, counter picks duelist or battlemage', () => {
  const v = viewWith({ incomeTenths: 0, enemyArmor: { light: 12, armored: 0 }, enemy: { levy: 12 } });
  expect(['duelist', 'battlemage']).toContain(firstQueued(HARD, v)?.unitId);
});
test('the light/armored mix is weighted by HP: two juggernauts outweigh ten levies', () => {
  const v = viewWith({ enemyArmor: { light: 10, armored: 2 }, enemy: { levy: 10, juggernaut: 2 } }, p);
  // 800 light HP vs 2800 armored HP: the anti-armor halberdier must outscore the anti-light duelist.
  expect(counterScore(p.units.halberdier!, v, p)).toBeGreaterThan(counterScore(p.units.duelist!, v, p));
});
test('with no enemies before the second wave, counter opens on the best income per gold (levy on the fixture)', () => {
  const v = viewWith({ tick: 0, enemyArmor: { light: 0, armored: 0 }, enemy: {} }, p);
  expect(firstQueued(HARD, v, p)?.unitId).toBe('levy');
  expect(ecoOpener(v, p)!.id).toBe('levy');
  expect(ecoOpener({ ...v, gold: 10 }, p)).toBeNull(); // nothing affordable → no opener
});
test('the shipped opener is an affordable fighter with an income boost, never a healer', () => {
  const v = viewWith({ tick: 0, enemyArmor: { light: 0, armored: 0 }, enemy: {} });
  const id = firstQueued(HARD, v)?.unitId;
  expect(c.units[id!]!.heal).toBe(0);
  expect(c.units[id!]!.incomeBoostTenths).toBeGreaterThan(0);
  expect(ecoOpener(v, c)!.id).toBe(id);
});
// Fixture, 12 knights: juggernaut (400 g) is the top pick. 300 gold + 10 s × 10 g/s reaches it.
const vsKnights = { gold: 300, incomeTenths: 100, enemyArmor: { light: 0, armored: 12 }, enemy: { knight: 12 } };
test('with time to save and not outnumbered, counter holds gold for its top pick, even across the wave horn', () => {
  const v = viewWith({ ...vsKnights, own: { knight: 12 }, waveCountdown: 30 }, p);
  expect(queues(HARD.decide(v, p, makeRng(5)))).toEqual([]);
});
test('outnumbered, counter only saves for what it can field at the next wave', () => {
  const v = viewWith({ ...vsKnights, own: { levy: 2 }, waveCountdown: 30 }, p);
  expect(queues(HARD.decide(v, p, makeRng(5))).length).toBeGreaterThan(0); // juggernaut out of reach by the horn: settle
  const early = viewWith({ ...vsKnights, own: { levy: 2 }, waveCountdown: 300 }, p);
  expect(queues(HARD.decide(early, p, makeRng(5)))).toEqual([]); // the horn is 10 s away: still worth saving
});
test('counter keeps its reserve and only shops on scan ticks', () => {
  const v = viewWith({ gold: 1000, enemyArmor: { light: 5, armored: 5 }, enemy: { levy: 5, knight: 5 } }, p);
  const spent = queues(HARD.decide(v, p, makeRng(1))).reduce((g, cmd) => g + p.units[cmd.unitId]!.cost, 0);
  expect(spent).toBeLessThanOrEqual(1000 - 100);
  expect(spent).toBeGreaterThan(0);
  expect(queues(NORMAL.decide({ ...v, tick: 915 }, p, makeRng(1)))).toEqual([]);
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
test('favorBot clearly over-buys the favoured unit compared with an unfavoured army (6-seed mean)', () => {
  // favorBot tops the unit up to half of the *live* army; cheap light units die fast, so their share of total spend
  // lands well under half (a known bias, logged in the handoff). The test pins "clearly favoured", not "exactly half".
  const share = (r: ReturnType<typeof runMatch>, id: string): number => {
    const spent = r.spent[0];
    const value = (k: string) => (spent[k] ?? 0) * c.units[k]!.cost;
    return value(id) / Object.keys(spent).reduce((g, k) => g + value(k), 0);
  };
  const seeds = [1, 2, 3, 4, 5, 6];
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const favoured = mean(seeds.map((seed) => share(runMatch(c, seed, [favorBot('bowman', NORMAL), NORMAL]), 'bowman')));
  const baseline = mean(seeds.map((seed) => share(runMatch(c, seed, [NORMAL, NORMAL]), 'bowman')));
  expect(favoured).toBeGreaterThan(Math.max(0.2, 2 * baseline));
  expect(favoured).toBeLessThan(0.65);
});
test('counterBot profile is honoured', () => {
  const lazy = counterBot({ reserveFraction: 0.9, randomness: 0, scanEveryTicks: 300, fallbackBelow: 0, advanceAbove: 1 });
  const v = viewWith({ gold: 1000, enemyArmor: { light: 1, armored: 1 }, enemy: { levy: 1, knight: 1 } });
  const spent = queues(lazy.decide(v, c, makeRng(1))).reduce((g, cmd) => g + c.units[cmd.unitId]!.cost, 0);
  expect(spent).toBeLessThanOrEqual(100);
});

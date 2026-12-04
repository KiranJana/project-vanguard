import { expect, test } from 'vitest';
import { loadContent } from '@vanguard/content';
import { createBattle, hashState, makeView, runMatch, spawnUnit } from '../src/index';
import { bot } from './helpers';

const c = loadContent();

test('same seed + controllers → identical final hash', () => {
  expect(runMatch(c, 7, [bot('levy'), bot('bowman')]).finalHash).toBe(runMatch(c, 7, [bot('levy'), bot('bowman')]).finalHash);
});
test('a match always ends with a winner and reports spending', () => {
  const r = runMatch(c, 3, [bot('knight'), bot('levy')]);
  expect([0, 1, 'draw']).toContain(r.winner);
  expect(r.ticks).toBeGreaterThan(300);
  expect(r.ticks).toBeLessThanOrEqual(c.rules.timeLimitTicks);
  expect(r.spent[0].knight).toBeGreaterThan(0);
  expect(r.spent[1].levy).toBeGreaterThan(0);
});
test('controllers are consulted every 15 ticks with their own side', () => {
  const calls: [number, number][] = [];
  const spy = (side: 0 | 1) => ({ name: 'spy', decide: (v: ReturnType<typeof makeView>) => { calls.push([v.tick, v.side]); expect(v.side).toBe(side); return []; } });
  runMatch(c, 1, [spy(0), spy(1)], { maxTicks: 61 });
  expect(calls.map(([t]) => t)).toEqual([0, 0, 15, 15, 30, 30, 45, 45, 60, 60]);
});
test('makeView counts own and enemy units and enemy armor', () => {
  const s = createBattle(c, 1);
  spawnUnit(s, c, 0, 'levy', 100, 0); spawnUnit(s, c, 1, 'knight', 900, 0); spawnUnit(s, c, 1, 'bowman', 900, 0); spawnUnit(s, c, 1, 'bowman', 900, 0);
  const v = makeView(s, c, 0);
  expect(v).toMatchObject({ side: 0, gold: 150, supplyCap: 50, baseHp: [3000, 3000], own: { levy: 1 }, enemy: { knight: 1, bowman: 2 }, enemyArmor: { light: 2, armored: 1 } });
});
test('hashState changes when state changes', () => {
  const s = createBattle(c, 1); const h = hashState(s); s.players[0].gold++;
  expect(hashState(s)).not.toBe(h);
});

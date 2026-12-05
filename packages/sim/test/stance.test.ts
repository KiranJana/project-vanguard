import { expect, test } from 'vitest';
import { loadContent } from '@vanguard/content';
import { planContent } from './fixture';
import { createBattle, fwd, makeView, NORMAL, rallyX, spawnUnit, stanceCommand, step, type BattleState } from '../src/index';

const c = planContent;
const fresh = (): BattleState => { const s = createBattle(c, 1); s.waveCountdown = 1e9; return s; };
const run = (s: BattleState, n: number) => { for (let i = 0; i < n; i++) step(s, c, []); };

test('advance is the default stance', () => {
  expect(createBattle(c, 1).players.map((p) => p.stance)).toEqual(['advance', 'advance']);
});

test('hold freezes the line at the frontmost unit: nobody walks past line + holdAggro, units behind form up', () => {
  const s = fresh();
  const front = spawnUnit(s, c, 0, 'levy', 300, 0);
  const back = spawnUnit(s, c, 0, 'knight', 150, 12);
  step(s, c, [{ type: 'stance', side: 0, stance: 'hold' }]);
  expect(s.players[0].lineX).toBeCloseTo(front.prevX + 0, 0);
  run(s, 600);
  const limit = s.players[0].lineX + c.rules.holdAggro;
  expect(front.x).toBeLessThanOrEqual(limit);
  expect(back.x).toBeGreaterThan(280); // walked up to the line
  expect(back.x).toBeLessThanOrEqual(limit);
});

test('holding units still fight enemies that come into their zone', () => {
  const s = fresh();
  spawnUnit(s, c, 0, 'duelist', 300, 0);
  step(s, c, [{ type: 'stance', side: 0, stance: 'hold' }]);
  const l = spawnUnit(s, c, 1, 'levy', 340, 0); // inside line + 60
  const hits = []; for (let i = 0; i < 90; i++) hits.push(...step(s, c, []).filter((e) => e.type === 'hit' && e.targetId === l.id));
  expect(hits.length).toBeGreaterThan(0);
});

test('fall back: units retreat to the rally line without fighting, then hold there', () => {
  const s = fresh();
  const u = spawnUnit(s, c, 0, 'levy', 600, 0);
  spawnUnit(s, c, 1, 'levy', 620, 0).cooldown = 1e6;
  step(s, c, [{ type: 'stance', side: 0, stance: 'fallback' }]);
  expect(s.players[0].lineX).toBe(rallyX(c, 0));
  run(s, 30 * 20);
  expect(Math.abs(u.x - rallyX(c, 0))).toBeLessThan(c.rules.holdAggro + 1);
});

test('new wave units obey the current stance', () => {
  const s = createBattle(c, 1);
  step(s, c, [{ type: 'stance', side: 1, stance: 'fallback' }, { type: 'queue', side: 1, unitId: 'levy' }]);
  for (let i = 0; i < c.rules.firstWaveTicks + 600; i++) step(s, c, []);
  const u = s.units.find((x) => x.side === 1)!;
  expect(fwd(c, 1, u.x)).toBeLessThanOrEqual(fwd(c, 1, rallyX(c, 1)) + c.rules.holdAggro);
});

test('stance after game over is rejected', () => {
  const s = createBattle(c, 1); s.winner = 0;
  expect(step(s, c, [{ type: 'stance', side: 0, stance: 'hold' }])).toEqual([{ type: 'rejected', side: 0, reason: 'game-over' }]);
});

test('counter AI falls back when clearly behind and advances when level', () => {
  const k = loadContent();
  const v = makeView(createBattle(k, 1), k, 0);
  const behind = { ...v, own: { levy: 2 }, enemy: { knight: 4 } };
  const ahead = { ...v, stance: 'fallback' as const, own: { knight: 4 }, enemy: { levy: 2 } };
  const profile = { reserveFraction: 0.2, randomness: 0, scanEveryTicks: 300, fallbackBelow: 0.5, advanceAbove: 0.9 };
  expect(stanceCommand(profile, behind, k)).toEqual({ type: 'stance', side: 0, stance: 'fallback' });
  expect(stanceCommand(profile, ahead, k)).toEqual({ type: 'stance', side: 0, stance: 'advance' });
  expect(stanceCommand(profile, { ...v, own: {}, enemy: { knight: 4 } }, k)).toBeNull();
  expect(NORMAL.name).toContain('counter');
});

test('a retreating unit with an enemy in reach strikes back on a ready tick, and does not step that tick', () => {
  const s = fresh();
  const u = spawnUnit(s, c, 0, 'duelist', 600, 0);
  const foe = spawnUnit(s, c, 1, 'levy', 612, 0); foe.cooldown = 1e6;
  step(s, c, [{ type: 'stance', side: 0, stance: 'fallback' }]); // order applied, unit already acts this tick
  expect(foe.hp).toBeLessThan(foe.maxHp);
  expect(u.x).toBe(600); // fired instead of stepping
  const x1 = u.x; step(s, c, []);
  expect(u.x).toBeLessThan(x1); // on cooldown: retreats
});

test('a retreating cleric heals the most wounded ally in reach', () => {
  const s = fresh();
  spawnUnit(s, c, 0, 'cleric', 600, 0);
  const hurt = spawnUnit(s, c, 0, 'levy', 610, 0); hurt.hp = 10;
  const ev = step(s, c, [{ type: 'stance', side: 0, stance: 'fallback' }]);
  expect(ev).toContainEqual({ type: 'heal', targetId: hurt.id, amount: c.units.cleric!.heal });
});

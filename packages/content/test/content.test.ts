import { expect, test } from 'vitest';
import { loadContent, parseContent } from '../src/index';
import rules from '../data/rules.json' with { type: 'json' };
import units from '../data/units/iron-empire.json' with { type: 'json' };
import faction from '../data/factions/iron-empire.json' with { type: 'json' };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rawFixture = (): any => structuredClone({ rules, units, faction });

test('loads Iron Empire with 10 units, roster order = hotkeys 1..0', () => {
  const c = loadContent();
  expect(c.faction.roster).toHaveLength(10);
  expect(c.faction.roster.map((id) => c.units[id]!.hotkey).join('')).toBe('1234567890');
});
test('starting values match the plan', () => {
  const c = loadContent();
  expect(c.rules).toMatchObject({ tickHz: 30, startGold: 150, baseIncomeTenths: 100, supplyCap: 50, laneLength: 1000, baseHp: 3000 });
  expect(c.units.juggernaut).toMatchObject({ cost: 400, supply: 8, hp: 1400, armor: 'armored', aoeRadius: 30 });
  expect(c.units.cleric!.heal).toBe(18);
});
test('rejects a negative cost with a path', () => {
  const raw = rawFixture(); raw.units[0].cost = -1;
  expect(() => parseContent(raw)).toThrow(/units\.0\.cost/);
});
test('rejects a fractional hp', () => {
  const raw = rawFixture(); raw.units[0].hp = 10.5;
  expect(() => parseContent(raw)).toThrow(/units\.0\.hp/);
});
test('rejects a bad colour', () => {
  const raw = rawFixture(); raw.units[0].color = 'red';
  expect(() => parseContent(raw)).toThrow(/units\.0\.color/);
});
test('rejects a roster id that has no unit', () => {
  const raw = rawFixture(); raw.faction.roster.push('ghost');
  expect(() => parseContent(raw)).toThrow(/ghost/);
});
test('rejects duplicate hotkeys', () => {
  const raw = rawFixture(); raw.units[1].hotkey = raw.units[0].hotkey;
  expect(() => parseContent(raw)).toThrow(/hotkey/);
});
test('content hash is stable and changes when a stat changes', () => {
  const a = loadContent().hash, b = loadContent().hash;
  expect(a).toBe(b);
  const raw = rawFixture(); raw.units[0].hp += 1;
  expect(parseContent(raw).hash).not.toBe(a);
});

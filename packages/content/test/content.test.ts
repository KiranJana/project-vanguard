import { expect, test } from 'vitest';
import { loadContent, parseContent, semanticErrors } from '../src/index';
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
test('shipped content keeps its shape (values are tuned by the balance CLI)', () => {
  const c = loadContent();
  expect(c.rules.tickHz).toBe(30);
  const byCost = [...c.faction.roster].sort((a, b) => c.units[b]!.cost - c.units[a]!.cost);
  expect(byCost[0]).toBe('juggernaut');
  expect(c.units.cleric!.heal).toBeGreaterThan(0);
  expect(c.units.battlemage!.aoeRadius).toBeGreaterThan(0);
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

test('shipped rules pass the semantic checks; each check fires on a broken rule', () => {
  const c = loadContent();
  expect(semanticErrors(c)).toEqual([]);
  const broken = (over: Partial<typeof c.rules>) => semanticErrors({ ...c, rules: { ...c.rules, ...over } }).join('\n');
  expect(broken({ towerRange: 170 })).toMatch(/towerRange 170 must outrange every unit \(crossbowman/);
  expect(broken({ towerFalloffStartTicks: 20000 })).toMatch(/towerFalloffStartTicks/);
  expect(broken({ baseFrontOffset: 650 })).toMatch(/baseFrontOffset/);
  expect(broken({ baseHalfWidth: 231 })).toMatch(/baseHalfWidth/);
  expect(broken({ maxIncomeTenths: 100 })).toMatch(/maxIncomeTenths 100 is below baseIncomeTenths/);
  expect(broken({ maxIncomeTenths: 0 })).toBe(''); // 0 = uncapped
});

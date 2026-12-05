import { expect, test } from 'vitest';
import { loadContent } from '@vanguard/content';
import { createBattle, step } from '@vanguard/sim';
import { projectedAuto } from '../src/ui/projection';

test('the projected auto-recruit count matches what the horn actually buys', () => {
  const c = loadContent();
  for (const unitId of ['levy', 'knight', 'juggernaut']) {
    const s = createBattle(c, 1);
    step(s, c, [{ type: 'autoRecruit', side: 0, unitId }, { type: 'queue', side: 0, unitId: 'bowman' }]);
    for (let i = 0; i < 37; i++) step(s, c, []);
    const projected = projectedAuto(s, c);
    while (s.units.length === 0) step(s, c, []);
    expect(s.units.filter((u) => u.side === 0 && u.defId === unitId)).toHaveLength(projected);
  }
});
test('no lock → 0', () => {
  const c = loadContent();
  expect(projectedAuto(createBattle(c, 1), c)).toBe(0);
});

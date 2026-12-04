import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { expect, test } from 'vitest';
import { loadContent, parseContent } from '@vanguard/content';
import { replayMatch, runMatch, type Replay } from '../src/index';
import { bot } from './helpers';
import rules from '../../content/data/rules.json' with { type: 'json' };
import units from '../../content/data/units/iron-empire.json' with { type: 'json' };
import faction from '../../content/data/factions/iron-empire.json' with { type: 'json' };

const c = loadContent();
const goldenDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'golden');

test('replay reproduces the match bit-exactly', () => {
  const r = runMatch(c, 9, [bot('duelist'), bot('halberdier')], { record: true });
  expect(r.replay!.commands.length).toBeGreaterThan(0);
  expect(replayMatch(c, r.replay!).finalHash).toBe(r.finalHash);
});
test('replay with changed content is refused', () => {
  const r = runMatch(c, 9, [bot('duelist'), bot('halberdier')], { record: true });
  const raw = structuredClone({ rules, units, faction }); raw.units[0]!.hp += 1;
  expect(() => replayMatch(parseContent(raw), r.replay!)).toThrow(/content hash/);
});
test('golden replays still match', () => {
  const files = readdirSync(goldenDir).filter((f) => f.endsWith('.json'));
  expect(files.length).toBeGreaterThanOrEqual(3);
  for (const f of files) {
    const g = JSON.parse(readFileSync(path.join(goldenDir, f), 'utf8')) as { replay: Replay; expectedHash: string };
    expect(replayMatch(c, g.replay).finalHash, f).toBe(g.expectedHash);
  }
});

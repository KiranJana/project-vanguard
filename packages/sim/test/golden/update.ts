// Regenerates the golden replays. Run ONLY when a rules/balance change is intended: npm run golden:update -w @vanguard/sim
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadContent } from '@vanguard/content';
import { runMatch } from '../../src/index';
import { bot } from '../helpers';

const c = loadContent();
const dir = path.dirname(fileURLToPath(import.meta.url));
const cases: [string, number, string, string][] = [
  ['levy-vs-bowman', 11, 'levy', 'bowman'],
  ['knight-vs-halberdier', 22, 'knight', 'halberdier'],
  ['battlemage-vs-duelist', 33, 'battlemage', 'duelist'],
];
for (const [name, seed, a, b] of cases) {
  const r = runMatch(c, seed, [bot(a), bot(b)], { record: true });
  writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ replay: r.replay, expectedHash: r.finalHash, winner: r.winner, ticks: r.ticks }) + '\n');
  console.log(`${name}: winner ${r.winner} in ${r.ticks} ticks, hash ${r.finalHash}`);
}

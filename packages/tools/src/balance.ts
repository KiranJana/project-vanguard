import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadContent } from '@vanguard/content';
import { renderReport, runTournament } from './tournament';

const args = process.argv.slice(2);
const flag = (name: string, dflt: number): number => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : dflt;
};
const runs = flag('runs', 200);
const workers = flag('workers', Math.max(1, os.cpus().length - 1));
const assert = !args.includes('--no-assert');

const content = loadContent();
const t0 = Date.now();
const r = await runTournament(content, { runs, workers });
const date = new Date().toISOString().slice(0, 10);
const md = renderReport(r, { runs, contentHash: content.hash, date });
mkdirSync('reports', { recursive: true });
const file = path.join('reports', `balance-${date}.md`);
if (assert) writeFileSync(file, md);
console.log(md);
const verdict = `criteria ${r.pass ? 'PASS' : 'FAIL'}`;
console.log(assert ? `${verdict} in ${((Date.now() - t0) / 1000).toFixed(1)} s → ${file}` : `balance smoke ran OK (${verdict}, not asserted)`);
if (assert && !r.pass) process.exit(1);

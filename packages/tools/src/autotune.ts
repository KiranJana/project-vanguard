// Iterative balance helper: nudges unit COSTS toward favor 0.5 (and base hp toward a 10-minute median),
// keeps the best round seen and writes it back (also on Ctrl-C). Usage: tsx packages/tools/src/autotune.ts --rounds 12 --runs 20
import { readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { parseContent } from '@vanguard/content';
import { nextCost } from './pricing';
import { runTournament, type BalanceResult } from './tournament';

const args = process.argv.slice(2);
const flag = (n: string, d: number) => { const i = args.indexOf(`--${n}`); return i >= 0 ? Number(args[i + 1]) : d; };
const rounds = flag('rounds', 12), runs = flag('runs', 20), step = flag('step', 0.3), workers = Math.max(1, os.cpus().length - 1);
const data = (rel: string) => fileURLToPath(new URL(`../../content/data/${rel}`, import.meta.url));
const P = { rules: data('rules.json'), units: data('units/iron-empire.json'), faction: data('factions/iron-empire.json') };
const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const write = (p: string, v: unknown) => writeFileSync(p, JSON.stringify(v, null, 2) + '\n');

/** Lower is better: how far outside each band the result sits. */
function badness(r: BalanceResult): number {
  let b = 0;
  for (const f of Object.values(r.favor)) b += Math.max(0, 0.4 - f, f - 0.6);
  b += Math.max(0, 0.8 - r.counterVsRandom) * 3;
  b += Math.max(0, 8 - r.medianMinutes, r.medianMinutes - 12) * 1;
  b += r.failures.filter((f) => f.startsWith('(c)')).length * 1;
  return b;
}

let best = { score: Infinity, units: read(P.units), rules: read(P.rules) };
const writeBest = () => { write(P.units, best.units); write(P.rules, best.rules); };
process.once('SIGINT', () => {
  if (best.score < Infinity) { writeBest(); console.log(`\ninterrupted: best badness ${best.score.toFixed(2)} written back`); }
  process.exit(130);
});
for (let round = 1; round <= rounds; round++) {
  const raw = { rules: read(P.rules), units: read(P.units), faction: read(P.faction) };
  const r = await runTournament(parseContent(raw), { runs, workers });
  const score = badness(r);
  const favor = Object.entries(r.favor).map(([k, v]) => `${k}:${v.toFixed(2)}`).join(' ');
  console.log(`round ${round}: ${r.pass ? 'PASS' : 'FAIL'} badness ${score.toFixed(2)} cvr ${r.counterVsRandom.toFixed(2)} median ${r.medianMinutes.toFixed(1)}m baseHp ${raw.rules.baseHp}\n  favor ${favor}\n  costs ${raw.units.map((u: { id: string; cost: number }) => `${u.id}:${u.cost}`).join(' ')}\n  ${r.failures.filter((f) => !f.startsWith('(b)')).join(' | ')}`);
  if (score < best.score) best = { score, units: structuredClone(raw.units), rules: structuredClone(raw.rules) };
  if (r.pass) break;
  const units = raw.units as { id: string; cost: number }[];
  const totalBefore = units.reduce((g, u) => g + u.cost, 0);
  const next = units.map((u) => {
    const f = r.favor[u.id]!;
    if (f >= 0.4 && f <= 0.6) return u.cost;
    return u.cost * (1 + Math.max(-0.1, Math.min(0.1, (f - 0.5) * step)));
  });
  // Keep the average price level constant: only RELATIVE prices move, so the economy and match length stay put.
  const scale = totalBefore / next.reduce((a, b) => a + b, 0);
  units.forEach((u, i) => { u.cost = nextCost(u.cost, next[i]! * scale, r.favor[u.id]!); });
  if (r.medianMinutes < 8 || r.medianMinutes > 12) {
    const k = Math.max(0.92, Math.min(1.08, 10 / Math.max(r.medianMinutes, 1)));
    raw.rules.baseHp = Math.round((raw.rules.baseHp * k) / 100) * 100;
  }
  write(P.units, raw.units); write(P.rules, raw.rules);
}
writeBest();
console.log(`best badness ${best.score.toFixed(2)} written back`);

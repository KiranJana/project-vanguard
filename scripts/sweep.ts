// Dev tool: sweeps rules (tower/base/cap) and prints NORMAL-mirror match length + NORMAL-vs-random. Usage: npx tsx scripts/sweep.ts "[[25,160,4000,4.5,9.5,100]]"
import { loadContent } from '@vanguard/content';
import { NORMAL, randomBot, runMatch, type Content } from '@vanguard/sim';
const base = loadContent();
const N = 24;
const grid: number[][] = JSON.parse(process.argv[2]!); // [towerDamage, towerRange, baseHp, falloffStartMin, falloffEndMin]
for (const [td, tr, hp, fa, fb, cap] of grid as [number, number, number, number, number, number][]) {
  const c: Content = { ...base, rules: { ...base.rules, towerDamage: td, towerRange: tr, baseHp: hp, towerFalloffStartTicks: fa * 1800, towerFalloffEndTicks: fb * 1800, supplyCap: cap ?? base.rules.supplyCap } };
  const mins: number[] = []; let draws = 0, cvr = 0;
  for (let s = 1; s <= N; s++) {
    const r = runMatch(c, s, [NORMAL, NORMAL]); mins.push(r.ticks / 1800); if (r.winner === 'draw') draws++;
    const q = s % 2 ? runMatch(c, s, [NORMAL, randomBot()]) : runMatch(c, s, [randomBot(), NORMAL]);
    cvr += q.winner === (s % 2 ? 0 : 1) ? 1 : 0;
  }
  mins.sort((a, b) => a - b);
  const q = (p: number) => mins[Math.floor(p * (N - 1))]!.toFixed(1);
  console.log(`cap ${cap} tower ${td}/${tr} fade ${fa}-${fb}m baseHp ${hp}: median ${q(0.5)} [p25 ${q(0.25)} p75 ${q(0.75)}] draws ${draws}/${N} cvr ${(cvr / N).toFixed(2)}`);
}

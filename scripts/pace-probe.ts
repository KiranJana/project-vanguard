// Dev probe: field sizes, match length and stance use for AI-vs-AI. Usage: npx tsx scripts/pace-probe.ts [noStance]
import { loadContent } from '@vanguard/content';
import { aiSeed, counterBot, createBattle, makeRng, makeView, step, type Controller } from '@vanguard/sim';
const c = loadContent();
const noStance = process.argv.includes('noStance');
const mk = (r: number, n: number, scan: number, fb: number, adv: number): Controller =>
  counterBot({ reserveFraction: r, randomness: n, scanEveryTicks: scan, fallbackBelow: noStance ? 0 : fb, advanceAbove: adv });
const ais = [mk(0.2, 0.25, 300, 0.5, 0.9), mk(0.1, 0.05, 150, 0.6, 0.95)];
const marks = [2, 4, 6, 8, 10]; const field: number[][] = marks.map(() => []); const len: number[] = []; let fallbackTicks = 0, ticks = 0;
const wins = [0, 0, 0];
for (let seed = 1; seed <= 16; seed++) {
  const s = createBattle(c, seed); const rngs = [makeRng(aiSeed(seed, 0)), makeRng(aiSeed(seed, 1))];
  while (s.winner === null) {
    const cmds = s.tick % 15 === 0 ? [0, 1].flatMap((side) => ais[side]!.decide(makeView(s, c, side as 0 | 1), c, rngs[side]!)) : [];
    step(s, c, cmds);
    ticks += 2; fallbackTicks += s.players.filter((p) => p.stance !== 'advance').length;
    const m = marks.indexOf(s.tick / 1800); if (m >= 0) field[m]!.push(s.units.length);
  }
  len.push(s.tick / 1800); wins[s.winner === 'draw' ? 2 : s.winner]!++;
}
const avg = (a: number[]) => (a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)).toFixed(0);
console.log('units on field', marks.map((m, i) => `${m}m:${avg(field[i]!)}(n${field[i]!.length})`).join(' '));
len.sort((a, b) => a - b); console.log('minutes median', len[8]!.toFixed(1), 'min', len[0]!.toFixed(1), 'max', len[15]!.toFixed(1), 'wins N/H/draw', wins.join('/'), 'non-advance share', (fallbackTicks / ticks).toFixed(2));

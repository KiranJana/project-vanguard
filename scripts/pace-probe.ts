// Dev probe: field sizes, match length and stance use for NORMAL (side 0) vs HARD (side 1). Usage: npx tsx scripts/pace-probe.ts [noStance]
import { loadContent } from '@vanguard/content';
import { AI_PRESETS, counterBot, runMatch, type Controller } from '@vanguard/sim';
const c = loadContent();
const noStance = process.argv.includes('noStance');
// noStance: the same presets with stance orders switched off.
const ais: [Controller, Controller] = noStance
  ? [counterBot({ reserveFraction: 0.2, randomness: 0.25, scanEveryTicks: 300, fallbackBelow: 0, advanceAbove: 0.9 }), counterBot({ reserveFraction: 0.1, randomness: 0.05, scanEveryTicks: 150, fallbackBelow: 0, advanceAbove: 0.95 })]
  : [AI_PRESETS.normal, AI_PRESETS.hard];
const marks = [2, 4, 6, 8, 10]; const field: number[][] = marks.map(() => []); const len: number[] = []; let fallbackTicks = 0, ticks = 0;
const wins = [0, 0, 0];
const N = 16;
for (let seed = 1; seed <= N; seed++) {
  const r = runMatch(c, seed, ais, {
    onTick(s) {
      ticks += 2; fallbackTicks += s.players.filter((p) => p.stance !== 'advance').length;
      const m = marks.indexOf(s.tick / 1800); if (m >= 0) field[m]!.push(s.units.length);
    },
  });
  len.push(r.ticks / 1800); wins[r.winner === 'draw' ? 2 : r.winner]!++;
}
const avg = (a: number[]) => (a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)).toFixed(0);
console.log('units on field', marks.map((m, i) => `${m}m:${avg(field[i]!)}(n${field[i]!.length})`).join(' '));
len.sort((a, b) => a - b); console.log('minutes median', len[N >> 1]!.toFixed(1), 'min', len[0]!.toFixed(1), 'max', len[N - 1]!.toFixed(1), 'wins N/H/draw', wins.join('/'), 'non-advance share', (fallbackTicks / ticks).toFixed(2));

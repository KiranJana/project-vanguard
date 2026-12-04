// Dev probe: how units spread across the field depth (z) mid-match. Usage: npx tsx scripts/z-probe.ts
import { loadContent } from '@vanguard/content';
import { aiSeed, counterBot, createBattle, makeRng, makeView, step } from '@vanguard/sim';
const base = loadContent();
for (const [pct, w] of [[100, 1], [35, 1], [35, 3], [35, 5]] as const) {
  const c = { ...base, rules: { ...base.rules, lateralSteerPct: pct, targetDepthWeight: w } };
  const ais = [counterBot({ reserveFraction: 0.2, randomness: 0.25, scanEveryTicks: 300, fallbackBelow: 0.5, advanceAbove: 0.9 }), counterBot({ reserveFraction: 0.1, randomness: 0.05, scanEveryTicks: 150, fallbackBelow: 0.6, advanceAbove: 0.95 })];
  const s = createBattle(c, 11); const rngs = [makeRng(aiSeed(11, 0)), makeRng(aiSeed(11, 1))];
  for (const atSec of [120, 200, 300]) {
    while (s.tick < atSec * 30 && s.winner === null) {
      const cmds = s.tick % 15 === 0 ? [0, 1].flatMap((side) => ais[side]!.decide(makeView(s, c, side as 0 | 1), c, rngs[side]!)) : [];
      step(s, c, cmds);
    }
    const W = c.rules.laneWidth; const bins = new Array(10).fill(0);
    for (const u of s.units) bins[Math.min(9, Math.floor(((u.z + W / 2) / W) * 10))]++;
    const xs = s.units.map((u) => u.x); 
    console.log(`pct ${pct} w${w} t${atSec}s n${s.units.length} z-bins ${bins.join(' ')} x-span ${Math.round(Math.min(...xs))}-${Math.round(Math.max(...xs))}`);
  }
}

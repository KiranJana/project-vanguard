// Dev probe: how units spread across the field depth (z) mid-match, NORMAL vs HARD. Usage: npx tsx scripts/z-probe.ts
import { loadContent } from '@vanguard/content';
import { AI_PRESETS, runMatch } from '@vanguard/sim';
const base = loadContent();
const r0 = base.rules;
for (const [pct, w] of [[r0.lateralSteerPct, r0.targetDepthWeight], [100, 1], [35, 3]] as const) {
  const c = { ...base, rules: { ...base.rules, lateralSteerPct: pct, targetDepthWeight: w } };
  const marks = [120, 200, 300];
  runMatch(c, 11, [AI_PRESETS.normal, AI_PRESETS.hard], {
    maxTicks: 300 * 30 + 1,
    onTick(s) {
      if (!marks.includes(s.tick / 30)) return;
      const W = c.rules.laneWidth; const bins = new Array(10).fill(0);
      for (const u of s.units) bins[Math.min(9, Math.max(0, Math.floor(((u.z + W / 2) / W) * 10)))]++;
      const xs = s.units.map((u) => u.x);
      const span = xs.length ? `${Math.round(Math.min(...xs))}-${Math.round(Math.max(...xs))}` : '-';
      console.log(`pct ${pct} w${w} t${s.tick / 30}s n${s.units.length} z-bins ${bins.join(' ')} x-span ${span}`);
    },
  });
}

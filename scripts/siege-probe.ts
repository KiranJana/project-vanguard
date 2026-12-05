// Dev probe: NORMAL (side 0) vs HARD (side 1) with rule/unit overrides. `mirror` plays NORMAL vs NORMAL; `from` is the first seed.
// Usage: npx tsx scripts/siege-probe.ts '{"siegeBlockRange":40}' '{"incomeBoostScale":0,"hpScale":1,"n":12,"mirror":false,"from":1}'
import { loadContent } from '@vanguard/content';
import { AI_PRESETS, runMatch, type Content } from '@vanguard/sim';
const base = loadContent();
const ro = JSON.parse(process.argv[2] ?? '{}'); const uo = JSON.parse(process.argv[3] ?? '{}');
const units = Object.fromEntries(Object.entries(base.units).map(([k, u]) => [k, {
  ...u, incomeBoostTenths: Math.round(u.incomeBoostTenths * (uo.incomeBoostScale ?? 1)), hp: Math.round(u.hp * (uo.hpScale ?? 1)),
}]));
const c = { ...base, rules: { ...base.rules, ...ro }, units } as Content;
const len: number[] = []; const res = [0, 0, 0]; const gold8: number[] = []; const firstHit: number[] = [];
const inc: Record<number, number[]> = { 3: [], 8: [], 15: [] };
const from = Number(uo.from ?? 1), opp = uo.mirror ? AI_PRESETS.normal : AI_PRESETS.hard;
let timeouts = 0;
for (let seed = from; seed < from + Number(uo.n ?? 12); seed++) {
  let hit = -1;
  const r = runMatch(c, seed, [AI_PRESETS.normal, opp], {
    onTick(s) {
      if (hit < 0 && (s.players[0].baseHp < c.rules.baseHp || s.players[1].baseHp < c.rules.baseHp)) hit = s.tick / 1800;
      if (s.tick === 8 * 1800) gold8.push((s.players[0].gold + s.players[1].gold) / 2);
      for (const m of [3, 8, 15]) if (s.tick === m * 1800) inc[m]!.push((s.players[0].incomeTenths + s.players[1].incomeTenths) / 20);
    },
  });
  if (r.ticks >= c.rules.timeLimitTicks) timeouts++;
  len.push(r.ticks / 1800); res[r.winner === 'draw' ? 2 : r.winner]!++; firstHit.push(hit);
}
len.sort((a, b) => a - b); const med = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;
console.log(`median ${med(len).toFixed(1)}m [${len[0]!.toFixed(1)}..${len.at(-1)!.toFixed(1)}] N/H/draw ${res.join('/')} timeLimit ${timeouts}/${len.length} gold@8m ${gold8.length ? med(gold8).toFixed(0) : '-'} firstWallHit ${med(firstHit).toFixed(1)}m income g/s @3/8/15m ${[3, 8, 15].map((m) => (inc[m]!.length ? med(inc[m]!).toFixed(1) : '-')).join('/')}`);

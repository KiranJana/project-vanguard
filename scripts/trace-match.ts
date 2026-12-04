// Dev tool: prints a NORMAL/EASY/HARD match timeline. Usage: npx tsx scripts/trace-match.ts normal hard 3
import { loadContent } from '@vanguard/content';
import { aiSeed, AI_PRESETS, createBattle, makeRng, makeView, step, type Controller, type Difficulty } from '@vanguard/sim';
const c = loadContent();
const ais: Controller[] = [AI_PRESETS[(process.argv[2] ?? 'normal') as Difficulty], AI_PRESETS[(process.argv[3] ?? 'normal') as Difficulty]];
const seed = Number(process.argv[4] ?? 3);
const s = createBattle(c, seed); const rngs = [makeRng(aiSeed(seed, 0)), makeRng(aiSeed(seed, 1))];
const bought: Record<string, number>[] = [{}, {}];
const stances: string[][] = [[], []];
while (s.winner === null) {
  const cmds = s.tick % 15 === 0 ? [0, 1].flatMap((side) => ais[side]!.decide(makeView(s, c, side as 0 | 1), c, rngs[side]!)) : [];
  for (const k of cmds) if (k.type === 'stance') stances[k.side]!.push(`${(s.tick / 1800).toFixed(1)}m:${k.stance}`); else bought[k.side]![k.unitId] = (bought[k.side]![k.unitId] ?? 0) + 1;
  step(s, c, cmds);
  if (s.tick % 900 === 0 || s.winner !== null) {
    const f = (side: number) => { const us = s.units.filter((u) => u.side === side); const xs = us.map((u) => u.x); return `${String(us.length).padStart(2)}u x[${xs.length ? Math.min(...xs).toFixed(0) : '-'}..${xs.length ? Math.max(...xs).toFixed(0) : '-'}] g${s.players[side]!.gold} inc${s.players[side]!.incomeTenths / 10} sup${s.players[side]!.supplyUsed} base${s.players[side]!.baseHp} ${s.players[side]!.stance[0]}`; };
    console.log(`${(s.tick / 1800).toFixed(1)}m | A ${f(0)} | B ${f(1)}`);
  }
}
console.log('winner', s.winner, JSON.stringify(bought));
console.log('stances', JSON.stringify(stances));

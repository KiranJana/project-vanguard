// Dev tool: prints a NORMAL/EASY/HARD match timeline. Usage: npx tsx scripts/trace-match.ts normal hard 3
import { loadContent } from '@vanguard/content';
import { AI_PRESETS, runMatch, type Controller, type Difficulty } from '@vanguard/sim';
const c = loadContent();
const ais: [Controller, Controller] = [AI_PRESETS[(process.argv[2] ?? 'normal') as Difficulty], AI_PRESETS[(process.argv[3] ?? 'normal') as Difficulty]];
const seed = Number(process.argv[4] ?? 3);
const stances: string[][] = [[], []];
const r = runMatch(c, seed, ais, {
  onTick(s, events) {
    for (const e of events) if (e.type === 'stance') stances[e.side]!.push(`${(s.tick / 1800).toFixed(1)}m:${e.stance}`);
    if (s.tick % 900 === 0 || s.winner !== null) {
      const f = (side: 0 | 1) => {
        const us = s.units.filter((u) => u.side === side); const xs = us.map((u) => u.x); const p = s.players[side];
        return `${String(us.length).padStart(2)}u x[${xs.length ? Math.min(...xs).toFixed(0) : '-'}..${xs.length ? Math.max(...xs).toFixed(0) : '-'}] g${p.gold} inc${p.incomeTenths / 10} sup${p.supplyUsed} base${p.baseHp} ${p.stance[0]}`;
      };
      console.log(`${(s.tick / 1800).toFixed(1)}m | A ${f(0)} | B ${f(1)}`);
    }
  },
});
console.log('winner', r.winner, JSON.stringify(r.spent));
console.log('stances', JSON.stringify(stances));

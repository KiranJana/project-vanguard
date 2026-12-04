import { loadContent } from '@vanguard/content';
import { aiSeed, createBattle, makeRng, makeView, spamBot, step, type Controller } from '@vanguard/sim';
const c = loadContent();
const ais: Controller[] = [spamBot(process.argv[2]!), spamBot(process.argv[3]!)]; const seed = 2;
const s = createBattle(c, seed); const rngs = [makeRng(aiSeed(seed, 0)), makeRng(aiSeed(seed, 1))];
const deaths = [0, 0]; const baseHits = [0, 0];
while (s.winner === null) {
  const cmds = s.tick % 15 === 0 ? [0, 1].flatMap((side) => ais[side]!.decide(makeView(s, c, side as 0 | 1), c, rngs[side]!)) : [];
  for (const e of step(s, c, cmds)) { if (e.type === 'death') deaths[e.side]!++; if (e.type === 'baseHit') baseHits[e.side]!++; }
  if (s.tick % 1500 === 0 || s.winner !== null) {
    const f = (side: number) => { const us = s.units.filter((u) => u.side === side); const xs = us.map((u) => u.x); return `${us.length}u x[${xs.length ? Math.min(...xs).toFixed(0) : '-'}..${xs.length ? Math.max(...xs).toFixed(0) : '-'}] gold ${s.players[side]!.gold} sup ${s.players[side]!.supplyUsed} base ${s.players[side]!.baseHp} dead ${deaths[side]}`; };
    console.log(`t${s.tick} | A: ${f(0)} | B: ${f(1)}`);
  }
}
console.log('winner', s.winner);

import { loadContent } from '@vanguard/content';
import { runMatch, spamBot } from '@vanguard/sim';
const c = loadContent();
const ids = process.argv.slice(2);
for (const a of ids) for (const b of ids) {
  if (a >= b) continue;
  let wa = 0, n = 0, mins = 0;
  for (let s = 0; s < 6; s++) {
    const r = s % 2 === 0 ? runMatch(c, s, [spamBot(a), spamBot(b)]) : runMatch(c, s, [spamBot(b), spamBot(a)]);
    const aSide = s % 2 === 0 ? 0 : 1;
    wa += r.winner === aSide ? 1 : r.winner === 'draw' ? 0.5 : 0; n++; mins += r.ticks / 1800;
  }
  console.log(`${a} vs ${b}: ${(wa / n).toFixed(2)} (${(mins / n).toFixed(1)} min)`);
}

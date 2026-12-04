import { loadContent } from '@vanguard/content';
import { HARD, NORMAL, randomBot, runMatch, spamBot } from '@vanguard/sim';
const c = loadContent();
for (const [name, a, b] of [['HARD v random', HARD, randomBot()], ['random v HARD', randomBot(), HARD], ['NORMAL v NORMAL', NORMAL, NORMAL], ['levy v levy', spamBot('levy'), spamBot('levy')]] as const) {
  for (const seed of [1, 2]) {
    const r = runMatch(c, seed, [a, b]);
    console.log(name, seed, 'winner', r.winner, 'min', (r.ticks / 1800).toFixed(1), JSON.stringify(r.spent));
  }
}

import { favorBot, NORMAL, randomBot, runMatch, spamBot, type Content, type Controller } from '@vanguard/sim';

/** One headless match. `a` is the unit/bot under test; sides alternate by seed to cancel side bias. */
export interface Job { kind: 'mono' | 'favor' | 'cvr' | 'nn'; a: string; b: string; seed: number }
/** score: 1 = A won, 0.5 = draw, 0 = A lost. */
export interface JobResult { score: number; minutes: number }

function controllers(job: Job): [Controller, Controller] {
  switch (job.kind) {
    case 'mono': return [spamBot(job.a), spamBot(job.b)];
    case 'favor': return [favorBot(job.a, NORMAL), NORMAL];
    case 'cvr': return [NORMAL, randomBot()];
    case 'nn': return [NORMAL, NORMAL];
  }
}

export function runJob(content: Content, job: Job): JobResult {
  const [ca, cb] = controllers(job);
  const aSide = job.seed % 2 === 0 ? 0 : 1;
  const r = runMatch(content, job.seed, aSide === 0 ? [ca, cb] : [cb, ca]);
  const score = r.winner === 'draw' ? 0.5 : r.winner === aSide ? 1 : 0;
  return { score, minutes: r.ticks / (content.rules.tickHz * 60) };
}

export const runJobs = (content: Content, jobs: Job[]): JobResult[] => jobs.map((j) => runJob(content, j));

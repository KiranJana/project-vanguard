import { Worker } from 'node:worker_threads';
import type { Content } from '@vanguard/sim';
import { runJobs, type Job, type JobResult } from './jobs';

export { renderReport } from './report';

export interface BalanceResult {
  mono: Record<string, Record<string, number>>;
  favor: Record<string, number>;
  counterVsRandom: number;
  medianMinutes: number;
  pass: boolean;
  failures: string[];
}

async function runPool(content: Content, jobs: Job[], workers: number): Promise<JobResult[]> {
  if (workers <= 1) return runJobs(content, jobs);
  const chunks: { idx: number[]; jobs: Job[] }[] = Array.from({ length: workers }, () => ({ idx: [], jobs: [] }));
  jobs.forEach((j, i) => { const ch = chunks[i % workers]!; ch.idx.push(i); ch.jobs.push(j); });
  const out: JobResult[] = new Array(jobs.length);
  await Promise.all(chunks.filter((c) => c.jobs.length).map((ch) => new Promise<void>((resolve, reject) => {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { workerData: { content, jobs: ch.jobs }, execArgv: ['--import', 'tsx'] });
    let done = false;
    w.once('message', (res: JobResult[]) => { done = true; res.forEach((r, k) => { out[ch.idx[k]!] = r; }); void w.terminate(); resolve(); });
    w.once('error', (e) => { done = true; reject(e); });
    // A worker that dies without reporting (OOM, process.exit in a job) would otherwise hang the whole tournament.
    w.once('exit', (code) => { if (!done) reject(new Error(`balance worker exited with code ${code} before reporting`)); });
  })));
  return out;
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** Applies the spec's pass criteria. */
export function evaluate(
  ids: string[], mono: BalanceResult['mono'], favor: BalanceResult['favor'], counterVsRandom: number, medianMinutes: number,
): { pass: boolean; failures: string[] } {
  const failures: string[] = [];
  if (counterVsRandom < 0.8) failures.push(`(a) counterVsRandom ${counterVsRandom.toFixed(2)} < 0.80`);
  for (const id of ids) {
    const f = favor[id]!;
    if (f < 0.4 || f > 0.6) failures.push(`(b) favor[${id}] ${f.toFixed(2)} outside 0.40–0.60`);
  }
  for (const u of ids) {
    const others = ids.filter((o) => o !== u);
    if (others.every((o) => mono[u]![o]! >= 0.5)) failures.push(`(c) ${u} beats every other unit`);
    if (!others.some((o) => mono[o]![u]! >= 0.65)) failures.push(`(c) ${u} has no counter (nothing beats it ≥ 0.65)`);
  }
  if (medianMinutes < 8 || medianMinutes > 12) failures.push(`(d) median match ${medianMinutes.toFixed(1)} min outside 8–12`);
  return { pass: failures.length === 0, failures };
}

/** Headless AI-vs-AI matches: mono matrix, favor bots, counter vs random, and NORMAL mirror match length. */
export async function runTournament(content: Content, opts: { runs: number; workers: number }): Promise<BalanceResult> {
  const ids = content.faction.roster;
  const jobs: Job[] = [];
  const seeds = Array.from({ length: opts.runs }, (_, i) => i + 1);
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    for (const seed of seeds) jobs.push({ kind: 'mono', a: ids[i]!, b: ids[j]!, seed });
  }
  for (const id of ids) for (const seed of seeds) jobs.push({ kind: 'favor', a: id, b: '', seed });
  for (const seed of seeds) jobs.push({ kind: 'cvr', a: '', b: '', seed });
  for (const seed of seeds) jobs.push({ kind: 'nn', a: '', b: '', seed });

  const results = await runPool(content, jobs, opts.workers);

  const mono: BalanceResult['mono'] = Object.fromEntries(ids.map((id) => [id, {} as Record<string, number>]));
  const favorAcc: Record<string, number> = {};
  let cvr = 0;
  const nnMinutes: number[] = [];
  jobs.forEach((job, k) => {
    const r = results[k]!;
    if (job.kind === 'mono') mono[job.a]![job.b] = (mono[job.a]![job.b] ?? 0) + r.score / opts.runs;
    else if (job.kind === 'favor') favorAcc[job.a] = (favorAcc[job.a] ?? 0) + r.score / opts.runs;
    else if (job.kind === 'cvr') cvr += r.score / opts.runs;
    else nnMinutes.push(r.minutes);
  });
  for (const a of ids) for (const b of ids) {
    if (a === b || mono[a]![b] === undefined) continue;
    mono[a]![b] = Math.round(mono[a]![b]! * 1e6) / 1e6;
    mono[b]![a] = Math.round((1 - mono[a]![b]!) * 1e6) / 1e6;
  }

  const counterVsRandom = cvr;
  const medianMinutes = median(nnMinutes);
  return { mono, favor: favorAcc, counterVsRandom, medianMinutes, ...evaluate(ids, mono, favorAcc, counterVsRandom, medianMinutes) };
}

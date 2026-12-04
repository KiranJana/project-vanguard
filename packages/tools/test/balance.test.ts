import { expect, test } from 'vitest';
import { loadContent } from '@vanguard/content';
import { evaluate, renderReport, runTournament } from '../src/tournament';

test('tournament produces a full report', async () => {
  const r = await runTournament(loadContent(), { runs: 2, workers: 1 });
  expect(Object.keys(r.mono)).toHaveLength(10);
  expect(Object.keys(r.favor)).toHaveLength(10);
  expect(renderReport(r)).toMatch(/\| levy \|/);
  expect(typeof r.pass).toBe('boolean');
}, 120_000);

test('criteria: dominant unit, missing counter, favor band, counter-vs-random and match length are each flagged', () => {
  const ids = ['a', 'b', 'c'];
  const mono = { a: { b: 0.9, c: 0.9 }, b: { a: 0.1, c: 0.5 }, c: { a: 0.1, b: 0.5 } };
  const r = evaluate(ids, mono, { a: 0.7, b: 0.5, c: 0.5 }, 0.5, 20);
  expect(r.pass).toBe(false);
  expect(r.failures.join('\n')).toMatch(/a beats every other unit/);
  expect(r.failures.join('\n')).toMatch(/a has no counter/);
  expect(r.failures.join('\n')).toMatch(/favor\[a\] 0\.70/);
  expect(r.failures.join('\n')).toMatch(/counterVsRandom 0\.50/);
  expect(r.failures.join('\n')).toMatch(/median match 20\.0 min/);
  // rock-paper-scissors: every unit has a counter, none dominates
  const rps = { a: { b: 0.7, c: 0.3 }, b: { a: 0.3, c: 0.7 }, c: { a: 0.7, b: 0.3 } };
  const ok = evaluate(ids, rps, { a: 0.5, b: 0.45, c: 0.55 }, 0.9, 10);
  expect(ok).toEqual({ pass: true, failures: [] });
});

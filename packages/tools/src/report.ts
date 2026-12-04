import type { BalanceResult } from './tournament';

const pct = (x: number): string => x.toFixed(2);

/** Markdown: criteria with pass/fail, favor table, and the mono win-rate matrix (row beats column). */
export function renderReport(r: BalanceResult, meta: { runs?: number; contentHash?: string; date?: string } = {}): string {
  const ids = Object.keys(r.mono);
  const lines: string[] = [];
  lines.push(`# Balance report${meta.date ? ` — ${meta.date}` : ''}`, '');
  lines.push(`Content \`${meta.contentHash ?? '?'}\`, ${meta.runs ?? '?'} matches per cell. **${r.pass ? 'PASS' : 'FAIL'}**`, '');
  lines.push('## Criteria', '');
  lines.push(`| Criterion | Value | Target | |`, `|---|---|---|---|`);
  lines.push(`| (a) NORMAL counter AI vs random | ${pct(r.counterVsRandom)} | ≥ 0.80 | ${r.counterVsRandom >= 0.8 ? '✅' : '❌'} |`);
  const favVals = Object.values(r.favor);
  const favOk = favVals.every((v) => v >= 0.4 && v <= 0.6);
  lines.push(`| (b) favor[U] range | ${pct(Math.min(...favVals))}–${pct(Math.max(...favVals))} | 0.40–0.60 | ${favOk ? '✅' : '❌'} |`);
  const monoFails = r.failures.filter((f) => /beats every other|has no counter/.test(f));
  lines.push(`| (c) mono matrix: no dominant unit, every unit countered ≥ 0.65 | ${monoFails.length} issue(s) | 0 | ${monoFails.length === 0 ? '✅' : '❌'} |`);
  const lenOk = r.medianMinutes >= 8 && r.medianMinutes <= 12;
  lines.push(`| (d) median NORMAL vs NORMAL match | ${r.medianMinutes.toFixed(1)} min | 8–12 min | ${lenOk ? '✅' : '❌'} |`, '');
  if (r.failures.length) lines.push('### Failures', '', ...r.failures.map((f) => `- ${f}`), '');
  lines.push('## favorBot(U, NORMAL) vs NORMAL', '', '| unit | win rate |', '|---|---|');
  for (const id of ids) lines.push(`| ${id} | ${pct(r.favor[id]!)} |`);
  lines.push('', '## Mono matrix (row spam vs column spam, row win rate)', '');
  lines.push(`| | ${ids.join(' | ')} |`, `|---|${ids.map(() => '---').join('|')}|`);
  for (const a of ids) lines.push(`| ${a} | ${ids.map((b) => (a === b ? '—' : pct(r.mono[a]![b]!))).join(' | ')} |`);
  return lines.join('\n') + '\n';
}

import type { BattleState, Content } from '@vanguard/sim';

/**
 * How many units the auto-recruit lock will buy at the next horn: the gold it will have by then (income still to come
 * included, so the number doesn't jump at the horn), capped by free supply. 0 when no lock is set.
 */
export function projectedAuto(state: BattleState, content: Content): number {
  const p = state.players[0];
  const def = p.autoRecruit ? content.units[p.autoRecruit] : undefined;
  if (!def) return 0;
  const r = content.rules;
  // Income pays on the steps where (tick + 1) % interval === 0; the horn step pays before the lock buys.
  const I = r.incomeIntervalTicks, t = state.tick;
  const payouts = Math.floor((t + state.waveCountdown) / I) - Math.floor(t / I);
  const income = Math.floor((p.incomeAcc + payouts * p.incomeTenths) / 10);
  const byGold = Math.floor((p.gold + income) / def.cost);
  const bySupply = Math.floor(Math.max(0, r.supplyCap - p.supplyUsed) / def.supply);
  return Math.max(0, Math.min(byGold, bySupply));
}

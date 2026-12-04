import type { BattleState, Content } from './types';

/** Pays income on the last tick of each interval, carrying fractional tenths. */
export function runEconomy(state: BattleState, content: Content): void {
  if ((state.tick + 1) % content.rules.incomeIntervalTicks !== 0) return;
  for (const p of state.players) {
    p.incomeAcc += p.incomeTenths;
    p.gold += Math.floor(p.incomeAcc / 10);
    p.incomeAcc %= 10;
  }
}

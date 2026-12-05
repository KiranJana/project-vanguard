import type { BattleState, Content, Side, Stance } from './types';

/** What one player (human or AI) may see: their own economy and the armies on the field. Not the enemy's queue or gold. */
export interface PlayerView {
  side: Side; tick: number; gold: number; incomeTenths: number;
  supplyUsed: number; supplyCap: number; queue: string[]; waveCountdown: number;
  baseHp: [number, number];
  own: Record<string, number>; enemy: Record<string, number>;
  enemyArmor: { light: number; armored: number };
  stance: Stance;
  /** Auto-recruit lock (null = off). */
  autoRecruit: string | null;
}

export function makeView(state: BattleState, content: Content, side: Side): PlayerView {
  const p = state.players[side];
  const own: Record<string, number> = {}, enemy: Record<string, number> = {};
  const enemyArmor = { light: 0, armored: 0 };
  for (const u of state.units) {
    if (u.side === side) own[u.defId] = (own[u.defId] ?? 0) + 1;
    else {
      enemy[u.defId] = (enemy[u.defId] ?? 0) + 1;
      enemyArmor[content.units[u.defId]!.armor]++;
    }
  }
  return {
    side, tick: state.tick, gold: p.gold, incomeTenths: p.incomeTenths,
    supplyUsed: p.supplyUsed, supplyCap: content.rules.supplyCap, queue: [...p.queue],
    waveCountdown: state.waveCountdown,
    baseHp: [state.players[0].baseHp, state.players[1].baseHp],
    own, enemy, enemyArmor, stance: p.stance, autoRecruit: p.autoRecruit,
  };
}

import type { BattleState, Content, PlayerState, Side, Unit } from './types';

function newPlayer(content: Content, side: Side): PlayerState {
  const r = content.rules;
  return { gold: r.startGold, incomeTenths: r.baseIncomeTenths, incomeAcc: 0, queue: [], supplyUsed: 0, baseHp: r.baseHp, towerCooldown: 0, stance: 'advance', lineX: baseFront(content, side), autoRecruit: null };
}

export function createBattle(content: Content, seed: number): BattleState {
  return {
    tick: 0,
    rng: seed | 0,
    nextId: 1,
    waveCountdown: content.rules.firstWaveTicks,
    players: [newPlayer(content, 0), newPlayer(content, 1)],
    units: [],
    projectiles: [],
    winner: null,
  };
}

/** Adds a unit to the field. Supply is NOT charged here (it was charged when the unit was queued). */
export function spawnUnit(state: BattleState, content: Content, side: Side, defId: string, x: number, z: number): Unit {
  const def = content.units[defId];
  if (!def) throw new Error(`spawnUnit: unknown unit "${defId}"`);
  const unit: Unit = {
    id: state.nextId++, defId, side, hp: def.hp, maxHp: def.hp,
    x, z, prevX: x, prevZ: z, cooldown: 0, targetId: -1, kills: 0,
  };
  state.units.push(unit);
  return unit;
}

/** Lane x of a side's base front (where its waves spawn and where enemies attack it). */
export const baseFront = (content: Content, side: Side): number =>
  side === 0 ? content.rules.baseFrontOffset : content.rules.laneLength - content.rules.baseFrontOffset;

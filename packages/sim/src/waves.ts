import { baseFront, spawnUnit } from './state';
import type { BattleState, Content, SimEvent, Side } from './types';

const MELEE_MAX_RANGE = 30;

/**
 * Lays a wave out as ranks across the lane: as many columns as fit in laneWidth at formationSpacing, each rank
 * centred on the lane. Ranks stack FORWARD from the side's base front (melee ranks in front, ranged ranks on fresh
 * rows behind them, the last rank on the base front), so a wave never spawns behind its own wall. The stack is at
 * most 2·spacing deep: a wave of more than 3 ranks compresses the rank pitch to fit and brick-staggers alternate
 * ranks by half a spacing in z, so no two units start on the same spot. Returns [x, z] per unit in `order`.
 */
export function formation(content: Content, side: Side, melee: number, ranged: number, radius = 0): [number, number][] {
  const { laneWidth, formationSpacing: sp, laneLength } = content.rules;
  const cols = Math.max(1, Math.floor(laneWidth / sp));
  const front = baseFront(content, side);
  const dir = side === 0 ? 1 : -1;
  const rows = Math.ceil(melee / cols) + Math.ceil(ranged / cols);
  const pitch = rows > 1 ? Math.min(sp, (2 * sp) / (rows - 1)) : 0;
  const stagger = rows > 3;
  const zLim = Math.max(0, laneWidth / 2 - radius);
  const out: [number, number][] = [];
  let row = 0;
  for (const count of [melee, ranged]) {
    for (let k = 0; k < count; k += cols) {
      const inRow = Math.min(cols, count - k);
      const x = Math.min(laneLength, Math.max(0, front + dir * pitch * (rows - 1 - row)));
      const shift = stagger && row % 2 === 1 ? sp / 2 : 0;
      for (let c = 0; c < inRow; c++) {
        const z = (c - (inRow - 1) / 2) * sp + shift;
        out.push([x, Math.min(zLim, Math.max(-zLim, z))]);
      }
      row++;
    }
  }
  return out;
}

/**
 * Counts the wave timer down; on zero, each side's auto-recruit lock first buys its unit for as long as gold and
 * supply allow, then every queued unit of both sides spawns at its base front and starts paying its income boost (up to
 * rules.maxIncomeTenths, when that is set).
 */
export function runWaves(state: BattleState, content: Content, events: SimEvent[]): void {
  state.waveCountdown--;
  if (state.waveCountdown > 0) return;
  const cap = content.rules.maxIncomeTenths;
  for (const side of [0, 1] as const satisfies readonly Side[]) {
    const p = state.players[side];
    const lock = p.autoRecruit === null ? undefined : content.units[p.autoRecruit];
    if (lock) {
      while (p.gold >= lock.cost && p.supplyUsed + lock.supply <= content.rules.supplyCap) {
        p.gold -= lock.cost; p.supplyUsed += lock.supply; p.queue.push(lock.id);
      }
    }
    const melee = p.queue.filter((id) => content.units[id]!.range <= MELEE_MAX_RANGE);
    const ranged = p.queue.filter((id) => content.units[id]!.range > MELEE_MAX_RANGE);
    const order = [...melee, ...ranged];
    let maxR = 0;
    for (const id of order) maxR = Math.max(maxR, content.units[id]!.radius);
    const spots = formation(content, side, melee.length, ranged.length, maxR);
    order.forEach((defId, k) => {
      const [x, z] = spots[k]!;
      events.push({ type: 'spawn', unitId: spawnUnit(state, content, side, defId, x, z).id });
      p.incomeTenths += content.units[defId]!.incomeBoostTenths;
      if (cap > 0) p.incomeTenths = Math.min(p.incomeTenths, cap);
    });
    p.queue = [];
    events.push({ type: 'wave', side, count: order.length });
  }
  state.waveCountdown = content.rules.waveIntervalTicks;
}

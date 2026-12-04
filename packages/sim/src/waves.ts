import { baseFront, spawnUnit } from './state';
import type { BattleState, Content, SimEvent, Side } from './types';

const MELEE_MAX_RANGE = 30;

/**
 * Lays a wave out as ranks across the lane: as many columns as fit in laneWidth at formationSpacing,
 * each rank centred on the lane, ranks stacking back toward the side's own base. Melee ranks first,
 * ranged ranks start on a fresh row behind them. Returns [x, z] per unit in `order`.
 */
export function formation(content: Content, side: Side, melee: number, ranged: number): [number, number][] {
  const { laneWidth, formationSpacing: sp, laneLength } = content.rules;
  const cols = Math.max(1, Math.floor(laneWidth / sp));
  const front = baseFront(content, side);
  const back = side === 0 ? -1 : 1;
  const out: [number, number][] = [];
  let row = 0;
  for (const count of [melee, ranged]) {
    for (let k = 0; k < count; k += cols) {
      const inRow = Math.min(cols, count - k);
      for (let c = 0; c < inRow; c++) {
        const raw = front + back * sp * row;
        const x = Math.min(laneLength, Math.max(0, raw)); // big waves pile up at the lane edge; separation spreads them
        out.push([x, (c - (inRow - 1) / 2) * sp]);
      }
      row++;
    }
  }
  return out;
}

/** Counts the wave timer down; on zero, every queued unit of both sides spawns at its base front. */
export function runWaves(state: BattleState, content: Content, events: SimEvent[]): void {
  state.waveCountdown--;
  if (state.waveCountdown > 0) return;
  for (const side of [0, 1] as const satisfies readonly Side[]) {
    const p = state.players[side];
    const melee = p.queue.filter((id) => content.units[id]!.range <= MELEE_MAX_RANGE);
    const ranged = p.queue.filter((id) => content.units[id]!.range > MELEE_MAX_RANGE);
    const order = [...melee, ...ranged];
    const spots = formation(content, side, melee.length, ranged.length);
    order.forEach((defId, k) => {
      const [x, z] = spots[k]!;
      events.push({ type: 'spawn', unitId: spawnUnit(state, content, side, defId, x, z).id });
    });
    p.queue = [];
    events.push({ type: 'wave', side, count: order.length });
  }
  state.waveCountdown = content.rules.waveIntervalTicks;
}

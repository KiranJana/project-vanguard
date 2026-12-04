import { baseFront, spawnUnit } from './state';
import type { BattleState, Content, SimEvent, Side } from './types';

const MELEE_MAX_RANGE = 30;
const ROW_SPACING = 6;

/** Counts the wave timer down; on zero, every queued unit of both sides spawns at its base front. */
export function runWaves(state: BattleState, content: Content, events: SimEvent[]): void {
  state.waveCountdown--;
  if (state.waveCountdown > 0) return;
  const { laneSlots } = content.rules;
  for (const side of [0, 1] as const satisfies readonly Side[]) {
    const p = state.players[side];
    const melee = p.queue.filter((id) => content.units[id]!.range <= MELEE_MAX_RANGE);
    const ranged = p.queue.filter((id) => content.units[id]!.range > MELEE_MAX_RANGE);
    const order = [...melee, ...ranged];
    const front = baseFront(content, side);
    const back = side === 0 ? -1 : 1; // rows stack toward the side's own base
    order.forEach((defId, k) => {
      const z = laneSlots[k % laneSlots.length]!;
      const raw = front + back * ROW_SPACING * Math.floor(k / laneSlots.length);
      const x = Math.min(content.rules.laneLength, Math.max(0, raw)); // big waves pile up at the lane edge
      events.push({ type: 'spawn', unitId: spawnUnit(state, content, side, defId, x, z).id });
    });
    p.queue = [];
    events.push({ type: 'wave', side, count: order.length });
  }
  state.waveCountdown = content.rules.waveIntervalTicks;
}

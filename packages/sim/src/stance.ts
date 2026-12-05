import { baseFront } from './state';
import type { BattleState, Content, SimEvent, Side, Stance } from './types';

/** Distance travelled toward the enemy base (side 0 marches +x, side 1 marches -x). */
export const fwd = (content: Content, side: Side, x: number): number => (side === 0 ? x : content.rules.laneLength - x);

/** Lane x of a side's fall-back rally line, in front of its own base. */
export const rallyX = (content: Content, side: Side): number =>
  baseFront(content, side) + (side === 0 ? 1 : -1) * content.rules.rallyOffset;

/**
 * Sets a side's stance. Hold freezes the line at the side's frontmost unit (or the rally line if it has none);
 * fall back uses the rally line. Advance has no line. Emits a 'stance' event when `events` is given.
 */
export function setStance(state: BattleState, content: Content, side: Side, stance: Stance, events?: SimEvent[]): void {
  const p = state.players[side];
  p.stance = stance;
  if (stance === 'fallback') p.lineX = rallyX(content, side);
  else if (stance === 'hold') {
    let best = rallyX(content, side);
    for (const u of state.units) if (u.side === side && fwd(content, side, u.x) > fwd(content, side, best)) best = u.x;
    p.lineX = best;
  }
  events?.push({ type: 'stance', side, stance, lineX: p.lineX });
}

/** How far forward (fwd units) a side's units may go under its stance; Infinity when advancing. */
export function stanceLimit(state: BattleState, content: Content, side: Side): number {
  const p = state.players[side];
  return p.stance === 'advance' ? Infinity : fwd(content, side, p.lineX) + content.rules.holdAggro;
}

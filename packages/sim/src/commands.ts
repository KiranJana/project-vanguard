import { setStance } from './stance';
import type { BattleState, Command, Content, SimEvent } from './types';

/**
 * Applies one player command (queue, dequeue, stance or autoRecruit). Pushes a 'rejected' event (or, for a stance
 * order, the 'stance' event) onto `events`; returns true when the command was accepted.
 * Income boosts are paid when a unit spawns, so queue and refund never touch income.
 */
export function applyCommand(state: BattleState, content: Content, cmd: Command, events: SimEvent[]): boolean {
  const reject = (reason: Extract<SimEvent, { type: 'rejected' }>['reason']): false => {
    events.push({ type: 'rejected', side: cmd.side, reason, ...(cmd.type === 'stance' || cmd.unitId === null ? {} : { unitId: cmd.unitId }) });
    return false;
  };
  if (state.winner !== null) return reject('game-over');
  if (cmd.type === 'stance') { setStance(state, content, cmd.side, cmd.stance, events); return true; }
  const p = state.players[cmd.side];
  if (cmd.type === 'autoRecruit') {
    if (cmd.unitId !== null && !content.units[cmd.unitId]) return reject('unknown-unit');
    p.autoRecruit = cmd.unitId;
    return true;
  }
  const def = content.units[cmd.unitId];
  if (!def) return reject('unknown-unit');

  if (cmd.type === 'queue') {
    if (p.gold < def.cost) return reject('gold');
    if (p.supplyUsed + def.supply > content.rules.supplyCap) return reject('supply');
    p.gold -= def.cost;
    p.supplyUsed += def.supply;
    p.queue.push(def.id);
    return true;
  }

  const idx = p.queue.lastIndexOf(def.id);
  if (idx < 0) return reject('not-queued');
  p.queue.splice(idx, 1);
  p.gold += def.cost;
  p.supplyUsed -= def.supply;
  return true;
}

/** Applies commands in order; accepted ones are appended to `accepted` when given. */
export function applyCommands(state: BattleState, content: Content, cmds: readonly Command[], events: SimEvent[], accepted?: Command[]): void {
  for (const cmd of cmds) if (applyCommand(state, content, cmd, events)) accepted?.push(cmd);
}

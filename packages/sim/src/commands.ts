import type { BattleState, Command, Content, SimEvent } from './types';

/** Applies one player command. Returns a 'rejected' event on failure, otherwise null. */
export function applyCommand(state: BattleState, content: Content, cmd: Command): SimEvent | null {
  const reject = (reason: Extract<SimEvent, { type: 'rejected' }>['reason']): SimEvent => ({ type: 'rejected', side: cmd.side, reason });
  if (state.winner !== null) return reject('game-over');
  const def = content.units[cmd.unitId];
  if (!def) return reject('unknown-unit');
  const p = state.players[cmd.side];

  if (cmd.type === 'queue') {
    if (p.gold < def.cost) return reject('gold');
    if (p.supplyUsed + def.supply > content.rules.supplyCap) return reject('supply');
    p.gold -= def.cost;
    p.supplyUsed += def.supply;
    p.incomeTenths += def.incomeBoostTenths;
    p.queue.push(def.id);
    return null;
  }

  const idx = p.queue.lastIndexOf(def.id);
  if (idx < 0) return reject('not-queued');
  p.queue.splice(idx, 1);
  p.gold += def.cost;
  p.supplyUsed -= def.supply;
  p.incomeTenths -= def.incomeBoostTenths; // a refund is a full undo, otherwise queue+refund is free income
  return null;
}

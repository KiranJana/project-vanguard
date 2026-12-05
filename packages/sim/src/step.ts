import { applyCommands } from './commands';
import { runEconomy } from './economy';
import { runWaves } from './waves';
import { runCombat } from './combat';
import { checkVictory, checkTimeLimit } from './victory';
import type { BattleState, Command, Content, SimEvent } from './types';

/**
 * Advances the battle by one 30 Hz tick. Mutates `state`; returns what happened this tick.
 * Commands apply first, in order; the accepted ones are appended to `accepted` when given (replays record those).
 */
export function step(state: BattleState, content: Content, commands: readonly Command[], accepted?: Command[]): SimEvent[] {
  const events: SimEvent[] = [];
  applyCommands(state, content, commands, events, accepted);
  if (state.winner !== null) return events;
  runEconomy(state, content);
  // Combat runs before waves so units spawned this tick first act next tick (they appear exactly at the base front).
  runCombat(state, content, events);
  runWaves(state, content, events);
  checkVictory(state, events);
  state.tick++;
  checkTimeLimit(state, content, events);
  return events;
}

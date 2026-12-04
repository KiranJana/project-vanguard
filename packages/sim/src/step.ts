import { applyCommand } from './commands';
import { runEconomy } from './economy';
import { runWaves } from './waves';
import type { BattleState, Command, Content, SimEvent } from './types';

/** Advances the battle by one 30 Hz tick. Mutates `state`; returns what happened this tick. */
export function step(state: BattleState, content: Content, commands: Command[]): SimEvent[] {
  const events: SimEvent[] = [];
  for (const cmd of commands) {
    const ev = applyCommand(state, content, cmd);
    if (ev) events.push(ev);
  }
  if (state.winner !== null) return events;
  runEconomy(state, content);
  runWaves(state, content, events);
  state.tick++;
  return events;
}

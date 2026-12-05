import { aiSeed, DECIDE_EVERY_TICKS, type Controller } from './ai/controller';
import { canonicalStringify, fnv1a } from './hash';
import type { Replay } from './replay';
import { makeRng } from './rng';
import { createBattle } from './state';
import { step } from './step';
import type { BattleState, Command, Content, Side, SimEvent } from './types';
import { makeView } from './view';

export interface MatchResult {
  winner: Side | 'draw';
  ticks: number;
  finalHash: string;
  replay?: Replay;
  spent: [Record<string, number>, Record<string, number>];
}

export const hashState = (state: BattleState): string => fnv1a(canonicalStringify(state));

function tally(spent: MatchResult['spent'], cmd: Command): void {
  if (cmd.type === 'stance' || cmd.type === 'autoRecruit') return;
  const rec = spent[cmd.side];
  rec[cmd.unitId] = (rec[cmd.unitId] ?? 0) + (cmd.type === 'queue' ? 1 : -1);
}

function finish(state: BattleState, spent: MatchResult['spent'], replay?: Replay): MatchResult {
  return { winner: state.winner ?? 'draw', ticks: state.tick, finalHash: hashState(state), spent, ...(replay ? { replay } : {}) };
}

/** The commands both controllers want this tick: side 0's, then side 1's, each only for its own side. Both see the same state. */
export function decideTick(state: BattleState, content: Content, controllers: readonly [Controller, Controller], rngs: readonly [() => number, () => number]): Command[] {
  const cmds: Command[] = [];
  if (state.tick % DECIDE_EVERY_TICKS !== 0) return cmds;
  for (const side of [0, 1] as const) {
    for (const cmd of controllers[side].decide(makeView(state, content, side), content, rngs[side])) if (cmd.side === side) cmds.push(cmd);
  }
  return cmds;
}

/**
 * Plays a full headless match. Terminates: the time limit always sets a winner.
 * Commands go through `step` exactly as in the game (one command path); `onTick` sees the state after every tick.
 */
export function runMatch(
  content: Content, seed: number, controllers: [Controller, Controller],
  opts: { record?: boolean; maxTicks?: number; onTick?: (state: BattleState, events: SimEvent[]) => void } = {},
): MatchResult {
  const state = createBattle(content, seed);
  const rngs = [makeRng(aiSeed(seed, 0)), makeRng(aiSeed(seed, 1))] as const;
  const spent: MatchResult['spent'] = [{}, {}];
  const replay: Replay | undefined = opts.record ? { seed, contentHash: content.hash, commands: [] } : undefined;
  const maxTicks = opts.maxTicks ?? Infinity;

  while (state.winner === null && state.tick < maxTicks) {
    const tick = state.tick, accepted: Command[] = [];
    const events = step(state, content, decideTick(state, content, controllers, rngs), accepted);
    for (const cmd of accepted) { tally(spent, cmd); replay?.commands.push({ tick, cmd }); }
    opts.onTick?.(state, events);
  }
  return finish(state, spent, replay);
}

/** Re-applies a recorded match. Throws if the content differs from what was recorded. */
export function replayMatch(content: Content, replay: Replay): MatchResult {
  if (replay.contentHash !== content.hash) {
    throw new Error(`replay content hash ${replay.contentHash} does not match current content ${content.hash}`);
  }
  const state = createBattle(content, replay.seed);
  const spent: MatchResult['spent'] = [{}, {}];
  let i = 0;
  while (state.winner === null) {
    const cmds: Command[] = [], accepted: Command[] = [];
    while (i < replay.commands.length && replay.commands[i]!.tick === state.tick) cmds.push(replay.commands[i++]!.cmd);
    step(state, content, cmds, accepted);
    for (const cmd of accepted) tally(spent, cmd);
  }
  return finish(state, spent);
}

import { aiSeed, DECIDE_EVERY_TICKS, type Controller } from './ai/controller';
import { applyCommand } from './commands';
import { canonicalStringify, fnv1a } from './hash';
import type { Replay } from './replay';
import { makeRng } from './rng';
import { createBattle } from './state';
import { step } from './step';
import type { BattleState, Command, Content, Side } from './types';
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
  if (cmd.type === 'stance') return;
  const rec = spent[cmd.side];
  rec[cmd.unitId] = (rec[cmd.unitId] ?? 0) + (cmd.type === 'queue' ? 1 : -1);
}

function finish(state: BattleState, spent: MatchResult['spent'], replay?: Replay): MatchResult {
  return { winner: state.winner ?? 'draw', ticks: state.tick, finalHash: hashState(state), spent, ...(replay ? { replay } : {}) };
}

/** Plays a full headless match. Terminates: the time limit always sets a winner. */
export function runMatch(
  content: Content, seed: number, controllers: [Controller, Controller],
  opts: { record?: boolean; maxTicks?: number } = {},
): MatchResult {
  const state = createBattle(content, seed);
  const rngs = [makeRng(aiSeed(seed, 0)), makeRng(aiSeed(seed, 1))] as const;
  const spent: MatchResult['spent'] = [{}, {}];
  const replay: Replay | undefined = opts.record ? { seed, contentHash: content.hash, commands: [] } : undefined;
  const maxTicks = opts.maxTicks ?? Infinity;

  while (state.winner === null && state.tick < maxTicks) {
    if (state.tick % DECIDE_EVERY_TICKS === 0) {
      for (const side of [0, 1] as const) {
        for (const cmd of controllers[side].decide(makeView(state, content, side), content, rngs[side])) {
          if (cmd.side !== side) continue; // a controller may only command its own side
          if (applyCommand(state, content, cmd)) continue; // rejected
          tally(spent, cmd);
          replay?.commands.push({ tick: state.tick, cmd });
        }
      }
    }
    step(state, content, []);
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
    const cmds: Command[] = [];
    while (i < replay.commands.length && replay.commands[i]!.tick === state.tick) cmds.push(replay.commands[i++]!.cmd);
    for (const cmd of cmds) if (!applyCommand(state, content, cmd)) tally(spent, cmd);
    step(state, content, []);
  }
  return finish(state, spent);
}

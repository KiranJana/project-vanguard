import {
  aiSeed, applyCommands, createBattle, decideTick, makeRng, step,
  type BattleState, type Command, type Content, type Controller, type SimEvent,
} from '@vanguard/sim';

export const TICK_MS = 1000 / 30;
/** After a stall (hidden tab, breakpoint, slow frame) we never run more than this many ticks in one frame. */
export const MAX_CATCHUP_TICKS = 5;
const EPS = 1e-6;

export type Speed = 1 | 2 | 3;

/** Fixed-step accumulator: turns wall-clock frame time into whole sim ticks plus an interpolation alpha. */
export function advanceClock(accMs: number, dtMs: number, speed: Speed, paused: boolean): { ticks: number; accMs: number; alpha: number } {
  if (paused) return { ticks: 0, accMs, alpha: accMs / TICK_MS };
  let acc = accMs + dtMs * speed;
  let ticks = Math.floor((acc + EPS) / TICK_MS);
  if (ticks > MAX_CATCHUP_TICKS) {
    ticks = MAX_CATCHUP_TICKS;
    acc = 0; // drop the excess instead of fast-forwarding through it
  } else {
    acc = Math.max(0, acc - ticks * TICK_MS);
  }
  return { ticks, accMs: acc, alpha: Math.min(1, acc / TICK_MS) };
}

/** A controller that never acts: side 0 when the human plays it. */
const HUMAN: Controller = { name: 'human', decide: () => [] };

/**
 * One skirmish: the player is side 0, `ai` plays side 1. Owns the sim state only (no GPU resources).
 * One command path, the same as `runMatch`: each tick, side 0's AI commands, then side 1's, then the player's
 * pending commands all go through `step`.
 */
export class Battle {
  readonly state: BattleState;
  speed: Speed = 1;
  paused = false;
  alpha = 0;
  private acc = 0;
  private readonly controllers: [Controller, Controller];
  private readonly rngs: [() => number, () => number];
  private pending: Command[] = [];
  /** Events from commands applied while paused; handed out by the next update(). */
  private early: SimEvent[] = [];

  /** `playerAi` (optional) plays side 0 too: used by the menu's attract-mode battle. */
  constructor(readonly content: Content, readonly seed: number, ai: Controller, playerAi?: Controller) {
    this.state = createBattle(content, seed);
    this.controllers = [playerAi ?? HUMAN, ai];
    this.rngs = [makeRng(aiSeed(seed, 0)), makeRng(aiSeed(seed, 1))];
  }

  /**
   * Sends a player command. Running: it applies at the start of the next tick (after the AIs'), like any command.
   * Paused: it applies right away so the player can still plan; its events come out of the next update().
   * Rejections arrive as 'rejected' events, never as a return value.
   */
  dispatch(cmd: Command): void {
    if (this.paused) applyCommands(this.state, this.content, [cmd], this.early);
    else this.pending.push(cmd);
  }

  /** Advances by wall-clock time; returns every event produced (including those of commands applied while paused). */
  update(dtMs: number): SimEvent[] {
    const clock = advanceClock(this.acc, dtMs, this.speed, this.paused);
    this.acc = clock.accMs;
    this.alpha = clock.alpha;
    const events = this.early;
    this.early = [];
    for (let i = 0; i < clock.ticks && this.state.winner === null; i++) {
      const cmds = decideTick(this.state, this.content, this.controllers, this.rngs);
      if (this.pending.length) { cmds.push(...this.pending); this.pending = []; }
      events.push(...step(this.state, this.content, cmds));
    }
    return events;
  }

  /** Debug/test only (the `forceBaseHp` hook): the one place outside the sim that writes BattleState. */
  debugSetBaseHp(side: 0 | 1, hp: number): void {
    this.state.players[side].baseHp = Math.max(0, Math.round(hp));
  }

  /** Sim-only: nothing to free. GPU resources live in BattleView. */
  dispose(): void {}
}

import {
  aiSeed, applyCommand, createBattle, DECIDE_EVERY_TICKS, makeRng, makeView, step,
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

/** One skirmish: the player is side 0, `ai` plays side 1. Owns the sim state only (no GPU resources). */
export class Battle {
  readonly state: BattleState;
  speed: Speed = 1;
  paused = false;
  alpha = 0;
  private acc = 0;
  private readonly aiRng: () => number;
  private readonly playerRng: () => number;

  /** `playerAi` (optional) plays side 0 too: used by the menu's attract-mode battle. */
  constructor(readonly content: Content, readonly seed: number, private readonly ai: Controller, private readonly playerAi?: Controller) {
    this.state = createBattle(content, seed);
    this.aiRng = makeRng(aiSeed(seed, 1));
    this.playerRng = makeRng(aiSeed(seed, 0));
  }

  /**
   * Applies a command right away, even while paused, so gold and the queue update instantly.
   * Same sim function `runMatch` uses between ticks; returns the 'rejected' event, or null when accepted.
   */
  dispatch(cmd: Command): SimEvent | null {
    return applyCommand(this.state, this.content, cmd);
  }

  /** Advances by wall-clock time; returns every event produced. */
  update(dtMs: number): SimEvent[] {
    const clock = advanceClock(this.acc, dtMs, this.speed, this.paused);
    this.acc = clock.accMs;
    this.alpha = clock.alpha;
    const events: SimEvent[] = [];
    for (let i = 0; i < clock.ticks && this.state.winner === null; i++) {
      const cmds: Command[] = [];
      if (this.state.tick % DECIDE_EVERY_TICKS === 0) {
        for (const c of this.ai.decide(makeView(this.state, this.content, 1), this.content, this.aiRng)) if (c.side === 1) cmds.push(c);
        if (this.playerAi) for (const c of this.playerAi.decide(makeView(this.state, this.content, 0), this.content, this.playerRng)) if (c.side === 0) cmds.push(c);
      }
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

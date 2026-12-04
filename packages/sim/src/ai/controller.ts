import type { Command, Content } from '../types';
import type { PlayerView } from '../view';

/** A player brain. Consulted every DECIDE_EVERY_TICKS with a read-only view; returns commands for its own side. */
export interface Controller {
  readonly name: string;
  decide(view: PlayerView, content: Content, rng: () => number): Command[];
}

export const DECIDE_EVERY_TICKS = 15;

/** Each side's AI gets its own stream, independent of the battle rng. */
export const aiSeed = (seed: number, side: 0 | 1): number => seed * 2 + side + 1;

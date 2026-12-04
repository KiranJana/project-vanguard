import type { Command } from './types';

/** An event log: seed + content identity + every accepted command with the tick it was applied on. */
export interface Replay {
  seed: number;
  contentHash: string;
  commands: { tick: number; cmd: Command }[];
}

import { LANE_WORLD_LENGTH } from './scene';

/** Sim lane x (0..laneLength) → world X centred on 0. */
export const worldX = (x: number, laneLength: number): number => (x - laneLength / 2) * (LANE_WORLD_LENGTH / laneLength);
/** Sim z → world Z (same scale as a 1000-long lane). */
export const worldZ = (z: number): number => z * (LANE_WORLD_LENGTH / 1000) * Z_SPREAD;
/** The lane is drawn wider than the sim lane so ranks read apart (purely visual). */
export const Z_SPREAD = 2;
/** Units are drawn a bit larger than their collision radius so they read at war-table distance. */
export const VISUAL_SCALE = 2;

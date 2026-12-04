/** One sim unit in world units: the 1000-long lane is 100 world units, the 200-deep field is 20. */
export const SIM_TO_WORLD = 0.1;

/** Sim lane x (0..laneLength) → world X centred on 0 (side 0 on the left). */
export const worldX = (x: number, laneLength: number): number => (x - laneLength / 2) * SIM_TO_WORLD;
/** Sim z (across the lane) → world Z; +z is toward the camera. */
export const worldZ = (z: number): number => z * SIM_TO_WORLD;
/** World X → sim lane x. */
export const simX = (wx: number, laneLength: number): number => wx / SIM_TO_WORLD + laneLength / 2;

/** KayKit characters are ~2 world units tall at scale 1; drawn a bit wider than their collision circle so crowds read as a mass. */
export const MODEL_SCALE = 1.25;

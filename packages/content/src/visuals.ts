import { z } from 'zod';
import visualsJson from '../data/visuals/iron-empire.json' with { type: 'json' };
import { ContentError } from './load';

/**
 * How each unit is drawn: which KayKit model, which of its meshes (body + gear), which meshes take the team colour,
 * scale, and animation clip per state. Presentation only: NOT part of the sim content hash, so replays never depend on it.
 */
const clipsSchema = z.object({
  idle: z.string().min(1), move: z.string().min(1), attack: z.string().min(1), hit: z.string().min(1), death: z.string().min(1),
}).strict();

export const unitVisualSchema = z.object({
  model: z.string().regex(/\.glb$/),
  parts: z.array(z.string().min(1)).min(1),
  team: z.array(z.string().min(1)),
  scale: z.number().positive(),
  clips: clipsSchema,
  /** What its shots look like in flight (ranged units). */
  projectile: z.enum(['arrow', 'bolt', 'orb']).optional(),
  /** Colour of its splash ring (AoE units). */
  aoeColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  /** Camera shake added each time it lands a splash (heavy hitters). */
  hitShake: z.number().min(0).max(1).optional(),
}).strict();

export const visualsSchema = z.object({
  assetRoot: z.string(),
  units: z.record(z.string(), unitVisualSchema),
}).strict();

export type UnitVisual = z.infer<typeof unitVisualSchema>;
export type Visuals = z.infer<typeof visualsSchema>;
export type AnimState = keyof UnitVisual['clips'];

/** Validates visuals against a roster: every unit must have a recipe. */
export function parseVisuals(raw: unknown, roster: readonly string[]): Visuals {
  const r = visualsSchema.safeParse(raw);
  if (!r.success) {
    const issue = r.error.issues[0]!;
    throw new ContentError(`visuals.${issue.path.map(String).join('.')}: ${issue.message}`);
  }
  for (const id of roster) if (!r.data.units[id]) throw new ContentError(`visuals.units: missing recipe for "${id}"`);
  return r.data;
}

let cached: Visuals | undefined;
export function loadVisuals(roster: readonly string[]): Visuals {
  cached ??= parseVisuals(visualsJson, roster);
  return cached;
}

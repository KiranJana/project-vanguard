import { z } from 'zod';
import { canonicalStringify, fnv1a, type Content, type UnitDef } from '@vanguard/sim';
import { factionSchema, rulesSchema, unitsSchema } from './schema';
import rulesJson from '../data/rules.json' with { type: 'json' };
import unitsJson from '../data/units/iron-empire.json' with { type: 'json' };
import factionJson from '../data/factions/iron-empire.json' with { type: 'json' };

export class ContentError extends Error {
  override name = 'ContentError';
}

function parsePart<T>(schema: z.ZodType<T>, value: unknown, root: string): T {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  const issue = r.error.issues[0]!;
  const path = [root, ...issue.path.map(String)].join('.');
  throw new ContentError(`${path}: ${issue.message}`);
}

/** Validates raw JSON into Content. Throws ContentError naming the offending path. */
export function parseContent(raw: { rules: unknown; units: unknown; faction: unknown }): Content {
  const rules = parsePart(rulesSchema, raw.rules, 'rules');
  const unitList = parsePart(unitsSchema, raw.units, 'units');
  const faction = parsePart(factionSchema, raw.faction, 'faction');

  const units: Record<string, UnitDef> = {};
  const hotkeys = new Set<string>();
  unitList.forEach((u, i) => {
    if (units[u.id]) throw new ContentError(`units.${i}.id: duplicate unit id "${u.id}"`);
    if (hotkeys.has(u.hotkey)) throw new ContentError(`units.${i}.hotkey: duplicate hotkey "${u.hotkey}"`);
    hotkeys.add(u.hotkey);
    units[u.id] = u;
  });
  faction.roster.forEach((id, i) => {
    if (!units[id]) throw new ContentError(`faction.roster.${i}: unknown unit "${id}"`);
  });

  const hash = fnv1a(canonicalStringify({ rules, units, faction }));
  return { rules, units, faction, hash };
}

let cached: Content | undefined;

/** The shipped content (bundled JSON), validated once. */
export function loadContent(): Content {
  cached ??= parseContent({ rules: rulesJson, units: unitsJson, faction: factionJson });
  return cached;
}

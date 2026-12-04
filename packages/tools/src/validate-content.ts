import { readFileSync } from 'node:fs';
import { loadContent, loadVisuals } from '@vanguard/content';

/** Mesh-node and animation names inside a .glb (reads only its JSON chunk). */
function glbNames(path: string): { nodes: Set<string>; clips: Set<string> } {
  const b = readFileSync(path);
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')) as {
    nodes: { name?: string }[]; animations?: { name?: string }[];
  };
  return { nodes: new Set(json.nodes.map((n) => n.name ?? '')), clips: new Set((json.animations ?? []).map((a) => a.name ?? '')) };
}

try {
  const c = loadContent();
  const v = loadVisuals(c.faction.roster);
  const errors: string[] = [];
  for (const [id, r] of Object.entries(v.units)) {
    const { nodes, clips } = glbNames(`packages/game/public/${v.assetRoot}${r.model}`);
    for (const p of [...r.parts, ...r.team]) if (!nodes.has(p)) errors.push(`visuals.units.${id}: mesh "${p}" not in ${r.model}`);
    for (const [state, clip] of Object.entries(r.clips)) if (!clips.has(clip)) errors.push(`visuals.units.${id}.clips.${state}: "${clip}" not in ${r.model}`);
  }
  if (errors.length) throw new Error(errors.join('\n'));
  console.log(`content ok ${c.hash} · visuals ok (${Object.keys(v.units).length} recipes)`);
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}

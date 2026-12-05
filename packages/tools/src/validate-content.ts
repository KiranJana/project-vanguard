import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadContent, loadVisuals, semanticErrors } from '@vanguard/content';

/** glTF binary magic "glTF" as a little-endian uint32. */
const GLB_MAGIC = 0x46546c67;
/** The game's public folder, resolved from this file so it works from any cwd (dist:* runs inside packages/game). */
const PUBLIC = fileURLToPath(new URL('../../game/public/', import.meta.url));

/** Mesh-node and animation names inside a .glb (reads only its JSON chunk). */
function glbNames(path: string): { nodes: Set<string>; clips: Set<string> } {
  const b = readFileSync(path);
  if (b.length < 20 || b.readUInt32LE(0) !== GLB_MAGIC) {
    const lfs = b.subarray(0, 64).toString('utf8').startsWith('version https://git-lfs');
    throw new Error(lfs ? `${path} is a Git LFS pointer, run \`git lfs pull\`` : `${path} is not a binary glTF (.glb)`);
  }
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')) as {
    nodes: { name?: string }[]; animations?: { name?: string }[];
  };
  return { nodes: new Set(json.nodes.map((n) => n.name ?? '')), clips: new Set((json.animations ?? []).map((a) => a.name ?? '')) };
}

try {
  const c = loadContent();
  const v = loadVisuals(c.faction.roster);
  const errors: string[] = semanticErrors(c);
  for (const [id, r] of Object.entries(v.units)) {
    const { nodes, clips } = glbNames(`${PUBLIC}${v.assetRoot}${r.model}`);
    for (const p of [...r.parts, ...r.team]) if (!nodes.has(p)) errors.push(`visuals.units.${id}: mesh "${p}" not in ${r.model}`);
    for (const [state, clip] of Object.entries(r.clips)) if (!clips.has(clip)) errors.push(`visuals.units.${id}.clips.${state}: "${clip}" not in ${r.model}`);
  }
  if (errors.length) throw new Error(errors.join('\n'));
  console.log(`content ok ${c.hash} · rules ok · visuals ok (${Object.keys(v.units).length} recipes)`);
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}

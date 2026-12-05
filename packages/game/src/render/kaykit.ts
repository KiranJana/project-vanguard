import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AnimState, UnitVisual, Visuals } from '@vanguard/content';

export const ANIM_STATES: readonly AnimState[] = ['idle', 'move', 'attack', 'hit', 'death'];

/** One shared posing rig per .glb: its scene graph, skeleton and mixer. Several unit types can share one. */
interface Rig {
  root: THREE.Object3D;
  skeleton: THREE.Skeleton;
  mixer: THREE.AnimationMixer;
  clips: THREE.AnimationClip[];
  actions: Map<string, THREE.AnimationAction>;
  active: THREE.AnimationAction | null;
}

/** Everything needed to draw one unit type: a single skinned geometry (body + gear), materials, and a pose sampler. */
export interface UnitModel {
  defId: string;
  geometry: THREE.BufferGeometry;
  /** Patched: masked vertices take the instance colour (team), instance alpha drives the hit flash. */
  material: THREE.MeshStandardMaterial;
  skeleton: THREE.Skeleton;
  scale: number;
  durations: Record<AnimState, number>;
  /** Writes bone matrices (bones × 16 floats) for `state` at `time` seconds into `out`. */
  samplePose(state: AnimState, time: number, out: Float32Array): void;
  boneCount: number;
  /** Plain (unpatched) material + rig, for rendering card portraits. */
  portrait: { material: THREE.Material; root: THREE.Object3D };
}

export interface UnitAssets {
  models: Record<string, UnitModel>;
  dispose(): void;
}

const KEEP = ['position', 'normal', 'uv', 'skinIndex', 'skinWeight'];

/** Patches a standard material so a `teamMask` vertex attribute paints those vertices with the per-instance colour. */
export function teamPatch(mat: THREE.MeshStandardMaterial): void {
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = 'attribute float teamMask;\nvarying float vTeam;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vTeam = teamMask;');
    shader.fragmentShader = 'varying float vTeam;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #if defined( USE_COLOR_ALPHA )
        float flash = clamp((1.0 - vColor.a) * 2.0, 0.0, 1.0);
        float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb = mix(diffuseColor.rgb, vColor.rgb * (0.35 + 1.3 * lum), max(vTeam, 0.14)); // capes/shields full, a faint wash elsewhere
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.95, 0.85), flash * 0.75);
      #endif`);
  };
  mat.customProgramCacheKey = () => 'vanguard-team';
}

function boneIndexOf(obj: THREE.Object3D, skeleton: THREE.Skeleton): number {
  for (let o: THREE.Object3D | null = obj; o; o = o.parent) {
    const i = skeleton.bones.indexOf(o as THREE.Bone);
    if (i >= 0) return i;
  }
  return 0;
}

/** Merges a recipe's meshes into one skinned geometry. Rigid gear (weapons, hats, capes) is baked onto its parent bone. */
function buildGeometry(rig: Rig, recipe: UnitVisual): THREE.BufferGeometry {
  const team = new Set(recipe.team);
  const names = [...new Set([...recipe.parts, ...recipe.team])];
  const first = names.map((n) => rig.root.getObjectByName(n)).find((o) => (o as THREE.SkinnedMesh)?.isSkinnedMesh) as THREE.SkinnedMesh | undefined;
  if (!first) throw new Error(`${recipe.model}: recipe has no skinned body mesh`);
  const toBind = first.matrixWorld.clone().invert();
  const parts = names.map((name) => {
    const obj = rig.root.getObjectByName(name) as THREE.Mesh | undefined;
    if (!obj?.isMesh) throw new Error(`${recipe.model}: no mesh "${name}"`);
    let g = obj.geometry.clone();
    for (const a of Object.keys(g.attributes)) if (!KEEP.includes(a)) g.deleteAttribute(a);
    if (g.index) g = g.toNonIndexed();
    const n = g.getAttribute('position').count;
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const si = g.getAttribute('skinIndex');
      const idx = new Uint16Array(n * 4);
      for (let i = 0; i < n * 4; i++) idx[i] = si.array[i]!;
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
    } else {
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toBind, obj.matrixWorld));
      const b = boneIndexOf(obj, rig.skeleton);
      const idx = new Uint16Array(n * 4), w = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { idx[i * 4] = b; w[i * 4] = 1; }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(idx, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4));
    }
    if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('teamMask', new THREE.Float32BufferAttribute(new Float32Array(n).fill(team.has(name) ? 1 : 0), 1));
    return g;
  });
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  if (!merged) throw new Error(`${recipe.model}: could not merge meshes`);
  merged.computeBoundingSphere();
  return merged;
}

function makeRig(gltf: GLTF): Rig {
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  let skeleton: THREE.Skeleton | undefined;
  root.traverse((o) => { if (!skeleton && (o as THREE.SkinnedMesh).isSkinnedMesh) skeleton = (o as THREE.SkinnedMesh).skeleton; });
  if (!skeleton) throw new Error('model has no skeleton');
  return { root, skeleton, mixer: new THREE.AnimationMixer(root), clips: gltf.animations, actions: new Map(), active: null };
}

function action(rig: Rig, name: string): THREE.AnimationAction {
  let a = rig.actions.get(name);
  if (!a) {
    const clip = THREE.AnimationClip.findByName(rig.clips, name);
    if (!clip) throw new Error(`missing animation "${name}"`);
    a = rig.mixer.clipAction(clip);
    a.play();
    a.enabled = false;
    rig.actions.set(name, a);
  }
  return a;
}

const tmp = new THREE.Matrix4();

/** Loads every model the recipes use (once each) and builds a UnitModel per unit type. */
export async function loadUnitAssets(visuals: Visuals, baseUrl: string): Promise<UnitAssets> {
  const loader = new GLTFLoader();
  const files = [...new Set(Object.values(visuals.units).map((r) => r.model))];
  const rigs = new Map<string, Rig>();
  await Promise.all(files.map(async (f) => rigs.set(f, makeRig(await loader.loadAsync(`${baseUrl}${visuals.assetRoot}${f}`)))));
  const owned: { dispose(): void }[] = [];
  const models: Record<string, UnitModel> = {};
  for (const [defId, recipe] of Object.entries(visuals.units)) {
    const rig = rigs.get(recipe.model)!;
    const geometry = buildGeometry(rig, recipe);
    let source: THREE.MeshStandardMaterial | undefined;
    rig.root.traverse((o) => { if (!source && (o as THREE.SkinnedMesh).isSkinnedMesh) source = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; });
    const material = source!.clone();
    teamPatch(material);
    owned.push(geometry, material);
    const durations = Object.fromEntries(ANIM_STATES.map((s) => [s, action(rig, recipe.clips[s]).getClip().duration])) as Record<AnimState, number>;
    const bones = rig.skeleton.bones;
    models[defId] = {
      defId, geometry, material, skeleton: rig.skeleton, scale: recipe.scale, durations, boneCount: bones.length,
      portrait: { material: source!, root: rig.root },
      samplePose(state, time, out) {
        const a = action(rig, recipe.clips[state]);
        if (rig.active !== a) {
          if (rig.active) { rig.active.enabled = false; rig.active.weight = 0; }
          a.enabled = true; a.weight = 1; rig.active = a;
        }
        a.time = time;
        rig.mixer.update(0);
        rig.root.updateMatrixWorld(true);
        for (let b = 0; b < bones.length; b++) {
          tmp.multiplyMatrices(bones[b]!.matrixWorld, rig.skeleton.boneInverses[b]!);
          out.set(tmp.elements, b * 16);
        }
      },
    };
  }
  return {
    models,
    dispose() {
      for (const o of owned) o.dispose();
      // Material.dispose leaves its textures on the GPU: free every texture the loaded materials reference too.
      const textures = new Set<THREE.Texture>();
      for (const r of rigs.values()) r.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
          for (const v of Object.values(mat)) if ((v as THREE.Texture | null)?.isTexture) textures.add(v as THREE.Texture);
          mat.dispose();
        }
      });
      for (const t of textures) t.dispose();
    },
  };
}

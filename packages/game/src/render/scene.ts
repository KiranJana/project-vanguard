import * as THREE from 'three';
import type { Rules } from '@vanguard/sim';
import { SIM_TO_WORLD, worldX } from './coords';
import { buildCastle, type Castle } from './world/castle';
import { buildTerrain } from './world/terrain';

/** World x of a side's gate face: its sim base front. Everything about the field comes from the rules. */
export const gateX = (rules: Rules, side: 0 | 1): number =>
  worldX(side === 0 ? rules.baseFrontOffset : rules.laneLength - rules.baseFrontOffset, rules.laneLength);

export interface SceneHandle {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  castles: [Castle, Castle];
  /** Shared shader clock (banners). */
  time: { value: number };
  dispose(): void;
}

/** Renderer, lights, terrain and both castles. The lane runs along world X, centred on 0; +z faces the camera. */
export function createScene(canvas: HTMLCanvasElement, rules: Rules): SceneHandle {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, (canvas.clientWidth || 16) / (canvas.clientHeight || 9), 0.5, 600);

  scene.add(new THREE.HemisphereLight('#cfe0ff', '#5a4a33', 1.25));
  const sun = new THREE.DirectionalLight('#ffe6c4', 2.6);
  sun.position.set(-35, 55, 45);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  // Shadow frustum hugs the field (plus the castles behind each gate), so shadow texels aren't wasted on hills.
  const halfL = (rules.laneLength * SIM_TO_WORLD) / 2 + 15, halfD = (rules.laneWidth * SIM_TO_WORLD) / 2 + 20;
  Object.assign(sun.shadow.camera, { left: -halfL, right: halfL, top: halfD, bottom: -halfD, near: 1, far: 260 });
  sun.shadow.mapSize.set(4096, 2048);
  scene.add(sun);

  const owned: { dispose(): void }[] = [];
  buildTerrain(scene, owned, rules);
  const time = { value: 0 };
  const halfWidth = Math.min(rules.baseHalfWidth, rules.laneWidth / 2) * SIM_TO_WORLD;
  const castles = [buildCastle(0, gateX(rules, 0), halfWidth, owned, time), buildCastle(1, gateX(rules, 1), halfWidth, owned, time)] as [Castle, Castle];
  for (const c of castles) scene.add(c.group);

  return {
    renderer, scene, camera, castles, time,
    dispose() {
      for (const o of owned) o.dispose();
      renderer.dispose();
    },
  };
}

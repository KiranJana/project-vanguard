import * as THREE from 'three';
import { buildCastle, type Castle } from './world/castle';
import { buildTerrain } from './world/terrain';

/** World x of each castle's gate face (sim base front at 40 / 960 → ±46; the wall sits just behind it). */
export const GATE_X = 47.5;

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
export function createScene(canvas: HTMLCanvasElement): SceneHandle {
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
  Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 40, bottom: -40, near: 1, far: 200 });
  scene.add(sun);

  const owned: { dispose(): void }[] = [];
  buildTerrain(scene, owned);
  const time = { value: 0 };
  const castles = [buildCastle(0, -GATE_X, owned, time), buildCastle(1, GATE_X, owned, time)] as [Castle, Castle];
  for (const c of castles) scene.add(c.group);

  return {
    renderer, scene, camera, castles, time,
    dispose() {
      for (const o of owned) o.dispose();
      renderer.dispose();
    },
  };
}

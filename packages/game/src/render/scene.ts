import * as THREE from 'three';

/** One sim lane unit in world units: the 1000-unit lane becomes 50 world units. */
export const SIM_TO_WORLD = 0.05;
export const LANE_WORLD_LENGTH = 50;

export interface SceneHandle {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  dispose(): void;
}

/** Ground strip plus a base box at each end; the lane runs along world X, centred on 0. */
export function createScene(canvas: HTMLCanvasElement): SceneHandle {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.setClearColor('#1b1d23');

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#1b1d23', 45, 95);

  const camera = new THREE.PerspectiveCamera(45, (canvas.clientWidth || 16) / (canvas.clientHeight || 9), 0.1, 200);
  camera.position.set(0, 22, 30);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.HemisphereLight('#dfe8ff', '#3a3326', 1.1));
  const sun = new THREE.DirectionalLight('#fff1d6', 2.2);
  sun.position.set(-12, 24, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 10, bottom: -10 });
  scene.add(sun);

  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T): T => (owned.push(x), x);

  const ground = new THREE.Mesh(
    own(new THREE.BoxGeometry(LANE_WORLD_LENGTH + 6, 0.4, 6)),
    own(new THREE.MeshStandardMaterial({ color: '#5b7a3a', roughness: 0.95 })),
  );
  ground.position.y = -0.2;
  ground.receiveShadow = true;
  ground.name = 'ground';
  scene.add(ground);

  const field = new THREE.Mesh(
    own(new THREE.PlaneGeometry(220, 120)),
    own(new THREE.MeshStandardMaterial({ color: '#2f4424', roughness: 1 })),
  );
  field.rotation.x = -Math.PI / 2;
  field.position.y = -0.41;
  field.receiveShadow = true;
  scene.add(field);

  const baseGeo = own(new THREE.BoxGeometry(2, 2.4, 3));
  const baseColors = ['#3d6fd6', '#c8423b'];
  for (const side of [0, 1] as const) {
    const base = new THREE.Mesh(baseGeo, own(new THREE.MeshStandardMaterial({ color: baseColors[side], roughness: 0.6 })));
    base.position.set((side === 0 ? -1 : 1) * (LANE_WORLD_LENGTH / 2 - 1), 1.2, 0);
    base.castShadow = true;
    base.name = `base-${side}`;
    scene.add(base);
  }

  return {
    renderer, scene, camera,
    dispose() {
      for (const o of owned) o.dispose();
      renderer.dispose();
    },
  };
}

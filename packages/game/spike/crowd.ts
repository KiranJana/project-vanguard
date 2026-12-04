// Crowd-rendering spike: N skinned KayKit knights via InstancedMesh2 (one draw call), half walking, half attacking.
// Pose strategy: PHASES pose buckets per clip are evaluated once per frame and memcpy'd into each instance's
// bone-texture slot, so CPU cost is O(buckets × bones + N × copy) instead of O(N × mixer).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { InstancedMesh2 } from '@three.ez/instanced-mesh';
import { rendererName } from '../src/debug';

const params = new URLSearchParams(location.search);
const N = Number(params.get('n') ?? 500);
const PHASES = Number(params.get('phases') ?? 12);
const WARMUP = 120, MEASURE = 600;
const BODY = new Set(['Knight_Helmet', 'Knight_Cape', 'Knight_ArmLeft', 'Knight_ArmRight', 'Knight_Body', 'Knight_Head', 'Knight_LegLeft', 'Knight_LegRight']);

interface Result { avgFps: number; p95FrameMs: number; renderer: string; instances: number; phases: number; cpuMsPerFrame: number }
declare global { interface Window { __spike: { ready: boolean; result?: Result } } }
window.__spike = { ready: false };

const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.setClearColor('#1b1d23');
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 200);
const el = Math.atan2(22, 30);
camera.position.set(0, Math.sin(el) * 36, Math.cos(el) * 36);
camera.lookAt(0, 0, 0);
scene.add(new THREE.HemisphereLight('#dfe8ff', '#3a3326', 1.1));
const sun = new THREE.DirectionalLight('#fff1d6', 2.2);
sun.position.set(-12, 24, 10);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 10, bottom: -10 });
scene.add(sun);
const ground = new THREE.Mesh(new THREE.BoxGeometry(56, 0.4, 8), new THREE.MeshStandardMaterial({ color: '#5b7a3a' }));
ground.position.y = -0.2;
ground.receiveShadow = true;
scene.add(ground);

const gltf = await new GLTFLoader().loadAsync('/assets/kaykit/adventurers/Knight.glb');
const root = gltf.scene;
root.updateMatrixWorld(true);
const parts: THREE.SkinnedMesh[] = [];
root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh && BODY.has(o.name)) parts.push(o as THREE.SkinnedMesh); });
const skeleton = parts[0]!.skeleton;
const material = parts[0]!.material as THREE.MeshStandardMaterial;
const geometry = mergeGeometries(parts.map((p) => {
  const g = p.geometry.clone();
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].includes(name)) g.deleteAttribute(name);
  return g;
}))!;

const mesh = new InstancedMesh2(geometry, material, { capacity: N });
mesh.initSkeleton(skeleton, false);
mesh.castShadow = true;
scene.add(mesh);

const mixer = new THREE.AnimationMixer(root);
const clip = (name: string) => THREE.AnimationClip.findByName(gltf.animations, name)!;
const clips = [clip('Walking_A'), clip('1H_Melee_Attack_Chop')];
const actions = clips.map((c) => { const a = mixer.clipAction(c); a.play(); a.enabled = false; return a; });
const bones = skeleton.bones;
const stride = bones.length * 16;
const pose = new Float32Array(stride);
const tmp = new THREE.Matrix4();

// Instances: random lane position, facing either way, clip by index parity, random phase bucket.
const bucketOf = new Int32Array(N);
const rand = mulberry(42);
mesh.addInstances(N, (obj, i) => {
  obj.position.set((rand() - 0.5) * 50, 0, (rand() - 0.5) * 6);
  obj.rotateY(rand() < 0.5 ? Math.PI / 2 : -Math.PI / 2);
  obj.scale.setScalar(0.55);
  bucketOf[i] = (i % 2) * PHASES + Math.floor(rand() * PHASES);
});
const members: number[][] = Array.from({ length: clips.length * PHASES }, () => []);
for (let i = 0; i < N; i++) members[bucketOf[i]!]!.push(i);

function updatePoses(t: number): void {
  const data = mesh.boneTexture!.image.data as Float32Array;
  for (let c = 0; c < clips.length; c++) {
    const dur = clips[c]!.duration;
    actions.forEach((a, k) => { a.enabled = k === c; a.weight = k === c ? 1 : 0; });
    for (let p = 0; p < PHASES; p++) {
      const ids = members[c * PHASES + p]!;
      if (ids.length === 0) continue;
      actions[c]!.time = (t + (p / PHASES) * dur) % dur;
      mixer.update(0);
      root.updateMatrixWorld(true);
      for (let b = 0; b < bones.length; b++) {
        tmp.multiplyMatrices(bones[b]!.matrixWorld, skeleton.boneInverses[b]!);
        pose.set(tmp.elements, b * 16);
      }
      for (const id of ids) data.set(pose, id * stride);
    }
  }
  mesh.boneTexture!.needsUpdate = true;
}

const hud = document.getElementById('hud')!;
const frames: number[] = [];
let cpu = 0, last = 0, count = 0;
window.__spike.ready = true;
function frame(now: number): void {
  const t0 = performance.now();
  updatePoses(now / 1000);
  renderer.render(scene, camera);
  cpu += performance.now() - t0;
  if (last) {
    count++;
    if (count > WARMUP) frames.push(now - last);
    if (count === WARMUP) cpu = 0;
  }
  last = now;
  if (frames.length >= MEASURE) {
    const sorted = [...frames].sort((a, b) => a - b);
    const avg = frames.reduce((a, b) => a + b, 0) / frames.length;
    window.__spike.result = {
      avgFps: Math.round((1000 / avg) * 10) / 10, p95FrameMs: Math.round(sorted[Math.floor(sorted.length * 0.95)]! * 100) / 100,
      renderer: rendererName(renderer), instances: N, phases: PHASES, cpuMsPerFrame: Math.round((cpu / MEASURE) * 100) / 100,
    };
    hud.textContent = JSON.stringify(window.__spike.result);
    return;
  }
  hud.textContent = `${N} knights · frame ${count}`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Rules } from '@vanguard/sim';
import { SIM_TO_WORLD } from '../coords';
import { mulberry, noise2 } from './rand';

export const HORIZON = new THREE.Color('#c9b48f');
const SKY_TOP = '#3f6d9e';
const SKY_MID = '#8fb3cf';

type Owned = { dispose(): void };

/** Height of the ground outside the band (half-depth `band`): flat battlefield, gentle rise to hills behind, a soft dip toward the camera. */
export function groundHeightAt(x: number, z: number, band: number): number {
  const behind = Math.max(0, -z - band - 3);
  const front = Math.max(0, z - band - 4);
  const hills = behind > 0 ? Math.min(1, behind / 25) * (2.5 + 6 * noise2(x * 0.04, z * 0.05)) + behind * 0.08 : 0;
  const bumps = (behind > 0 || front > 0) ? (noise2(x * 0.15, z * 0.15) - 0.5) * 0.8 : 0;
  return hills + bumps - front * 0.04;
}

function vertexColors(geo: THREE.BufferGeometry, color: (x: number, y: number, z: number) => THREE.Color): void {
  const pos = geo.getAttribute('position');
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) color(pos.getX(i), pos.getY(i), pos.getZ(i)).toArray(col, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

function skyTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, SKY_TOP);
  grad.addColorStop(0.55, SKY_MID);
  grad.addColorStop(1, `#${HORIZON.getHexString()}`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Sky gradient, fog, ground (worn battle band, grass, hills), distant mountain ridges, trees, rocks and grass tufts.
 * The band (the playable field) and the castle grounds come from the rules: laneWidth sets the band depth and the
 * base fronts set where the castles stand, so trees never grow on the field or the fortresses.
 */
export function buildTerrain(scene: THREE.Scene, owned: Owned[], rules: Rules): void {
  const own = <T extends Owned>(x: T): T => (owned.push(x), x);
  const BAND_HALF = (rules.laneWidth * SIM_TO_WORLD) / 2;
  const halfL = (rules.laneLength * SIM_TO_WORLD) / 2;
  const gate = halfL - rules.baseFrontOffset * SIM_TO_WORLD;          // |world x| of each gate face
  const castleZ = Math.min(rules.baseHalfWidth, rules.laneWidth / 2) * SIM_TO_WORLD + 6;
  const groundHeight = (x: number, z: number): number => groundHeightAt(x, z, BAND_HALF);
  /** Castle grounds: from just in front of the gate to well behind the keep, clear of trees and big rocks. */
  const onCastle = (x: number, z: number): boolean => Math.abs(x) > gate - 4 && Math.abs(x) < gate + 24 && z > -castleZ - 22 && z < castleZ + 6;
  scene.background = own(skyTexture());
  scene.fog = new THREE.Fog(HORIZON, 190, 520);

  // Ground: one big plane, displaced outside the band, vertex-coloured.
  const ground = own(new THREE.PlaneGeometry(640, 320, 320, 160));
  ground.rotateX(-Math.PI / 2);
  const p = ground.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, groundHeight(p.getX(i), p.getZ(i)));
  ground.computeVertexNormals();
  const grass = new THREE.Color('#5d7a35'), grassDark = new THREE.Color('#41592a'), dry = new THREE.Color('#8a8a45');
  const dirt = new THREE.Color('#7a6340'), mud = new THREE.Color('#5e4a31'), tmp = new THREE.Color();
  vertexColors(ground, (x, _y, z) => {
    const n = noise2(x * 0.08, z * 0.08), n2 = noise2(x * 0.5 + 9, z * 0.5);
    tmp.copy(grass).lerp(grassDark, n * 0.7).lerp(dry, Math.max(0, n2 - 0.6));
    const inBand = Math.max(0, 1 - Math.max(0, Math.abs(z) - BAND_HALF + 2) / 5); // 1 inside the band, fading out
    const worn = inBand * (0.45 + 0.4 * noise2(x * 0.12, z * 0.3));
    tmp.lerp(dirt, worn);
    const rut = Math.max(0, 1 - Math.abs(z) / 3) * inBand * (0.35 + 0.3 * n2); // trampled road down the middle
    tmp.lerp(mud, rut);
    return tmp;
  });
  const groundMesh = new THREE.Mesh(ground, own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true })));
  groundMesh.receiveShadow = true;
  groundMesh.name = 'ground';
  scene.add(groundMesh);

  // Mountain ridges: three curtains, further = paler and taller.
  const ridges: [number, number, string, number][] = [[-95, 22, '#6f7f73', 1], [-150, 40, '#8796a0', 2], [-230, 70, '#a9b4bf', 3]];
  for (const [z, h, color, seed] of ridges) {
    const rng = mulberry(seed * 977);
    const n = 48, w = 640;
    const pos: number[] = [];
    let prev = h * (0.5 + 0.5 * rng());
    for (let i = 0; i < n; i++) {
      const x0 = -w / 2 + (i * w) / n, x1 = x0 + w / n;
      const next = h * (0.35 + 0.65 * rng());
      const peak = Math.max(prev, next) * (0.9 + 0.35 * rng());
      const xm = (x0 + x1) / 2;
      pos.push(x0, -5, z, x1, -5, z, xm, peak, z, x0, -5, z, xm, peak, z, x0, prev, z, x1, -5, z, x1, next, z, xm, peak, z);
      prev = next;
    }
    const g = own(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, own(new THREE.MeshBasicMaterial({ color, fog: true })));
    scene.add(m);
  }

  // Trees: low-poly pines, dense behind the field, sparse in front; none in the band or on the castles.
  const pine = own(pineGeometry());
  const treeMat = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }));
  const spots: THREE.Matrix4[] = [];
  const rng = mulberry(4242);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < 1100 && spots.length < 420; i++) {
    const x = (rng() - 0.5) * (2 * halfL + 170);
    const behind = rng() < 0.8;
    const z = behind ? -BAND_HALF - 7 - rng() * 70 : BAND_HALF + 12 + rng() * 40;
    if (onCastle(x, z)) continue;                                            // castle grounds
    if (!behind && Math.abs(x) < halfL * 0.55 && rng() < 0.7) continue;      // keep the near view open
    if (noise2(x * 0.06, z * 0.06) < 0.42) continue;                         // clumps, not a carpet
    const k = 1.6 + rng() * 1.8;
    q.setFromAxisAngle(v.set(0, 1, 0), rng() * Math.PI * 2);
    spots.push(m.compose(v.set(x, groundHeight(x, z) - 0.2, z).clone(), q.clone(), s.set(k, k * (0.85 + rng() * 0.4), k).clone()).clone());
  }
  // Only pines near the field can throw a shadow into the shadow camera's box: the rest skip the shadow pass.
  const shadowZ = BAND_HALF + 20;
  const near = spots.filter((mx) => Math.abs(mx.elements[14]!) < shadowZ), far = spots.filter((mx) => Math.abs(mx.elements[14]!) >= shadowZ);
  for (const [group, shadow] of [[near, true], [far, false]] as const) {
    if (!group.length) continue;
    const trees = own(new THREE.InstancedMesh(pine, treeMat, group.length));
    group.forEach((mx, i) => trees.setMatrixAt(i, mx));
    trees.castShadow = shadow;
    trees.receiveShadow = true;
    trees.name = shadow ? 'trees-near' : 'trees-far';
    scene.add(trees);
  }

  // Rocks and grass tufts scattered around (a few small ones in the band for texture).
  const rock = own(new THREE.IcosahedronGeometry(1, 0));
  const rockMat = own(new THREE.MeshStandardMaterial({ color: '#8b8579', roughness: 1, flatShading: true }));
  const rocks = own(new THREE.InstancedMesh(rock, rockMat, 160));
  for (let i = 0; i < 160; i++) {
    const x = (rng() - 0.5) * (2 * halfL + 110);
    const z = rng() < 0.15 ? (rng() - 0.5) * 2 * (BAND_HALF + 1) : (rng() < 0.6 ? -1 : 1) * (BAND_HALF + 2 + rng() * 45);
    const inBand = Math.abs(z) < BAND_HALF + 1;
    const k = inBand || onCastle(x, z) ? 0.15 + rng() * 0.2 : 0.3 + rng() * 1.6;
    q.setFromEuler(new THREE.Euler(rng() * 3, rng() * 3, rng() * 3));
    rocks.setMatrixAt(i, m.compose(v.set(x, groundHeight(x, z) + k * 0.2, z), q, s.set(k * (1 + rng()), k * 0.6, k)));
  }
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  scene.add(rocks);

  const tuft = own(tuftGeometry());
  const tuftMat = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
  const tuftSpots: THREE.Matrix4[] = []; // packed: skipped tufts take no instance (no zero-scale draws)
  for (let i = 0; i < 1400; i++) {
    const x = (rng() - 0.5) * (2 * halfL + 70);
    const z = -BAND_HALF - 30 + rng() * (2 * BAND_HALF + 55);
    const inBand = Math.abs(z) < BAND_HALF - 1;
    if (inBand && rng() < 0.6) continue;
    const k = (inBand ? 0.25 : 0.4) + rng() * 0.5;
    q.setFromAxisAngle(v.set(0, 1, 0), rng() * 6.28);
    tuftSpots.push(m.compose(v.set(x, groundHeight(x, z), z), q, s.set(k, k, k)).clone());
  }
  const tufts = own(new THREE.InstancedMesh(tuft, tuftMat, tuftSpots.length));
  tuftSpots.forEach((mx, i) => tufts.setMatrixAt(i, mx));
  scene.add(tufts);
}

function pineGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.12, 0.16, 0.9, 5).translate(0, 0.45, 0);
  vertexColors(trunk, () => new THREE.Color('#5a3d26'));
  parts.push(trunk);
  const greens = ['#2f5130', '#3a6236', '#46703c'];
  [[1.0, 1.4, 0.8], [0.8, 1.2, 1.5], [0.55, 1.0, 2.15]].forEach(([r, h, y], i) => {
    const cone = new THREE.ConeGeometry(r!, h!, 7).translate(0, y! + h! / 2 - 0.2, 0);
    vertexColors(cone, () => new THREE.Color(greens[i]!));
    parts.push(cone);
  });
  const g = mergeGeometries(parts.map((p) => p.toNonIndexed()))!;
  parts.forEach((p) => p.dispose());
  return g;
}

function tuftGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.ConeGeometry(0.06, 0.45 + i * 0.07, 3).translate(0, 0.25, 0);
    blade.rotateZ((i - 1.5) * 0.3).rotateY(i * 1.7).translate((i % 2) * 0.08, 0, (i > 1 ? 1 : -1) * 0.05);
    vertexColors(blade, () => new THREE.Color(i % 2 ? '#6d8a3c' : '#56722f'));
    parts.push(blade.toNonIndexed());
  }
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return g;
}

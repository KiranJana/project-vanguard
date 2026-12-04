import * as THREE from 'three';
import { BAND_HALF } from './terrain';

export const TEAM_HEX = ['#3d6fd6', '#c8423b'] as const;
type Owned = { dispose(): void };

/** Banner cloth that ripples in a vertex shader (one shared material per side, uniform time). */
function bannerMaterial(color: string, time: { value: number }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.8, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float w = max(0.0, -position.x);
      transformed.z += sin(uTime * 3.0 + position.x * 2.5 + position.y) * 0.18 * w;`);
  };
  return mat;
}

export interface Castle {
  group: THREE.Group;
  /** Meshes whose emissive flashes when the gate takes a hit. */
  flashMats: THREE.MeshStandardMaterial[];
  /** World positions where smoke / fire rise from at each damage stage. */
  smokeSpots: THREE.Vector3[];
  /** Pieces knocked off at stage 1 (≤ 66% hp) and stage 2 (≤ 33% hp). */
  stagePieces: [THREE.Object3D[], THREE.Object3D[]];
}

/**
 * A low-poly fortress built from primitives: a curtain wall across the whole field depth with crenellations and a gate,
 * two flanking towers with team-coloured roofs, a keep behind, and waving banners. `dir` = +1 for the left castle
 * (the field is to its +x), -1 for the right one. The gate face sits at world x = wallX.
 */
export function buildCastle(side: 0 | 1, wallX: number, owned: Owned[], time: { value: number }): Castle {
  const own = <T extends Owned>(x: T): T => (owned.push(x), x);
  const dir = side === 0 ? 1 : -1;
  const group = new THREE.Group();
  group.name = `base-${side}`;
  const stone = own(new THREE.MeshStandardMaterial({ color: '#9a958a', roughness: 0.95, flatShading: true }));
  const stoneDark = own(new THREE.MeshStandardMaterial({ color: '#77736b', roughness: 0.95, flatShading: true }));
  const roof = own(new THREE.MeshStandardMaterial({ color: new THREE.Color(TEAM_HEX[side]).multiplyScalar(0.75), roughness: 0.7, flatShading: true }));
  const wood = own(new THREE.MeshStandardMaterial({ color: '#4a3220', roughness: 0.9 }));
  const banner = own(bannerMaterial(TEAM_HEX[side], time));
  const box = (w: number, h: number, d: number) => own(new THREE.BoxGeometry(w, h, d));
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = group) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const s1: THREE.Object3D[] = [], s2: THREE.Object3D[] = [];
  const back = (d: number) => wallX - dir * d; // further from the field

  // Curtain wall across the band, with crenellations.
  const wallH = 6.5, wallD = BAND_HALF * 2 + 6;
  add(box(3, wallH, wallD), stone, back(1.5), wallH / 2, 0);
  const merlon = box(1.1, 1.1, 1.2);
  for (let i = 0; i < 12; i++) {
    const z = -wallD / 2 + 1.2 + (i * (wallD - 2.4)) / 11;
    const mm = add(merlon, stone, back(0.6), wallH + 0.55, z);
    if (i % 3 === 1) s1.push(mm);
    else if (i % 3 === 2) s2.push(mm);
  }
  // Gate: dark arch with a wooden door and a portcullis lintel.
  add(box(0.6, 4.2, 5), wood, wallX + dir * 0.05, 2.1, 0);
  add(box(0.8, 0.9, 6.4), stoneDark, wallX + dir * 0.1, 4.6, 0);

  // Flanking towers.
  const towerGeo = own(new THREE.CylinderGeometry(2.6, 3, 10, 8));
  const roofGeo = own(new THREE.ConeGeometry(3.3, 4, 8));
  const ringGeo = own(new THREE.CylinderGeometry(3.1, 3.1, 0.8, 8));
  const poleGeo = own(new THREE.CylinderGeometry(0.07, 0.07, 3.2, 5));
  const flagGeo = own(new THREE.PlaneGeometry(2.2, 1.3, 8, 2).translate(-1.1, 0, 0));
  for (const z of [-wallD / 2, wallD / 2]) {
    add(towerGeo, stone, back(1.5), 5, z);
    add(ringGeo, stoneDark, back(1.5), 10.2, z);
    const r = add(roofGeo, roof, back(1.5), 12.6, z);
    const pole = add(poleGeo, wood, back(1.5), 16, z);
    const flag = add(flagGeo, banner, 0, 0.9, 0, pole);
    flag.rotation.y = side === 0 ? 0 : Math.PI;
    (z < 0 ? s2 : s1).push(r, pole);
  }

  // Keep behind the wall.
  add(box(9, 11, 11), stoneDark, back(9), 5.5, -2);
  add(own(new THREE.ConeGeometry(7.6, 5, 4).rotateY(Math.PI / 4)), roof, back(9), 13.5, -2);
  const keepTower = add(own(new THREE.CylinderGeometry(1.8, 2, 7, 8)), stone, back(6), 14, -6);
  const keepRoof = add(own(new THREE.ConeGeometry(2.3, 3.4, 8)), roof, back(6), 19.2, -6);
  const keepPole = add(poleGeo, wood, back(6), 22.3, -6);
  add(own(new THREE.PlaneGeometry(3.4, 2, 10, 3).translate(-1.7, 0, 0)), banner, 0, 1, 0, keepPole).rotation.y = side === 0 ? 0 : Math.PI;
  s2.push(keepTower, keepRoof, keepPole);

  // Banners hanging on the wall face either side of the gate.
  const drape = own(new THREE.PlaneGeometry(1.6, 3.2));
  for (const z of [-6, 6]) {
    const d = add(drape, banner, wallX + dir * 0.06, 4.2, z);
    d.rotation.y = dir * Math.PI / 2;
  }

  const smokeSpots = [new THREE.Vector3(back(1.5), 11, -wallD / 2), new THREE.Vector3(back(9), 14, -2), new THREE.Vector3(back(1.5), 7, 3)];
  return { group, flashMats: [stone, stoneDark], smokeSpots, stagePieces: [s1, s2] };
}

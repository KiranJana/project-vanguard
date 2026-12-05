import * as THREE from 'three';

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
  // Without a key three.js may hand this material a cached program compiled from a different onBeforeCompile.
  mat.customProgramCacheKey = () => 'vanguard-banner';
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
 * An open, low-poly fortress front built from primitives. The gate face sits at world x = wallX:
 * a central gatehouse with the gate, the keep behind it, two flank towers at z = ±halfWidth (the sim's baseHalfWidth,
 * where siegers spread), and low crenellated wall stubs between them. Beyond the flank towers the ground is open, so the
 * field reads as one wide battlefield rather than a walled box. Team-coloured roofs and waving banners.
 */
export function buildCastle(side: 0 | 1, wallX: number, halfWidth: number, owned: Owned[], time: { value: number }): Castle {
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

  // Gatehouse: a tall block with the gate, a portcullis lintel and crenellations.
  const gateD = 7, gateH = 8.5;
  add(box(4.5, gateH, gateD), stone, back(2.25), gateH / 2, 0);
  add(box(0.6, 4.2, 3.6), wood, wallX + dir * 0.05, 2.1, 0);
  add(box(0.8, 0.9, 4.6), stoneDark, wallX + dir * 0.1, 4.6, 0);
  const merlon = box(1.1, 1.1, 1.1);
  for (let i = 0; i < 4; i++) {
    const mm = add(merlon, stone, back(0.6), gateH + 0.55, -gateD / 2 + 0.7 + (i * (gateD - 1.4)) / 3);
    (i % 2 ? s1 : s2).push(mm);
  }

  // Low wall stubs from the gatehouse out to each flank tower.
  const stubH = 3.4, stubLen = Math.max(0, halfWidth - gateD / 2 - 1.5);
  if (stubLen > 0.5) {
    const stub = box(2, stubH, stubLen);
    const nMerl = Math.max(2, Math.round(stubLen / 2.2));
    for (const sgn of [-1, 1]) {
      const zc = sgn * (gateD / 2 + stubLen / 2);
      add(stub, stone, back(1.6), stubH / 2, zc);
      for (let i = 0; i < nMerl; i++) {
        const z = zc - stubLen / 2 + 0.7 + (i * (stubLen - 1.4)) / Math.max(1, nMerl - 1);
        const mm = add(merlon, stone, back(1.1), stubH + 0.55, z);
        if (i % 3 === 1) s1.push(mm);
        else if (i % 3 === 2) s2.push(mm);
      }
    }
  }

  // Flank towers at ±halfWidth with team roofs and banners.
  const towerGeo = own(new THREE.CylinderGeometry(2.2, 2.6, 9, 8));
  const roofGeo = own(new THREE.ConeGeometry(2.9, 3.6, 8));
  const ringGeo = own(new THREE.CylinderGeometry(2.7, 2.7, 0.7, 8));
  const poleGeo = own(new THREE.CylinderGeometry(0.07, 0.07, 3.2, 5));
  const flagGeo = own(new THREE.PlaneGeometry(2.2, 1.3, 8, 2).translate(-1.1, 0, 0));
  for (const z of [-halfWidth, halfWidth]) {
    add(towerGeo, stone, back(1.6), 4.5, z);
    add(ringGeo, stoneDark, back(1.6), 9.2, z);
    const r = add(roofGeo, roof, back(1.6), 11.4, z);
    const pole = add(poleGeo, wood, back(1.6), 14.6, z);
    const flag = add(flagGeo, banner, 0, 0.9, 0, pole);
    flag.rotation.y = side === 0 ? 0 : Math.PI;
    (z < 0 ? s2 : s1).push(r, pole);
  }

  // Keep behind the gatehouse.
  add(box(8, 11, 9), stoneDark, back(10), 5.5, -2);
  add(own(new THREE.ConeGeometry(6.6, 5, 4).rotateY(Math.PI / 4)), roof, back(10), 13.5, -2);
  const keepTower = add(own(new THREE.CylinderGeometry(1.8, 2, 7, 8)), stone, back(7.5), 14, -5);
  const keepRoof = add(own(new THREE.ConeGeometry(2.3, 3.4, 8)), roof, back(7.5), 19.2, -5);
  const keepPole = add(poleGeo, wood, back(7.5), 22.3, -5);
  add(own(new THREE.PlaneGeometry(3.4, 2, 10, 3).translate(-1.7, 0, 0)), banner, 0, 1, 0, keepPole).rotation.y = side === 0 ? 0 : Math.PI;
  s2.push(keepTower, keepRoof, keepPole);

  // Banners hanging on the gatehouse face either side of the gate.
  const drape = own(new THREE.PlaneGeometry(1.2, 3));
  for (const z of [-2.6, 2.6]) {
    const d = add(drape, banner, wallX + dir * 0.06, 5, z);
    d.rotation.y = dir * Math.PI / 2;
  }

  const smokeSpots = [new THREE.Vector3(back(1.6), 10, -halfWidth), new THREE.Vector3(back(10), 14, -2), new THREE.Vector3(back(2), gateH, 1.5)];
  return { group, flashMats: [stone, stoneDark], smokeSpots, stagePieces: [s1, s2] };
}

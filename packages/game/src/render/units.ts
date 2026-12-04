import * as THREE from 'three';
import type { BattleState, Content, SimEvent } from '@vanguard/sim';
import { SIM_TO_WORLD } from './scene';
import { VISUAL_SCALE, worldX, worldZ } from './coords';

export const UNIT_CAPACITY = 1200;
const FLASH_FRAMES = 4;
const LUNGE_FRAMES = 6;
const CORPSE_SECONDS = 0.4;
const CAP_RADIUS = 1, CAP_LENGTH = 1.4; // unit capsule; total height = 2*R + L
const HALF_HEIGHT = CAP_RADIUS + CAP_LENGTH / 2;
const TEAM = [new THREE.Color('#4a86ff'), new THREE.Color('#ff4a3d')];

interface Corpse { defId: string; side: 0 | 1; x: number; z: number; age: number }

/** Greybox units: one InstancedMesh of capsules per side, plus a team-coloured disc under each unit. */
export class UnitRenderer {
  private readonly bodies: THREE.InstancedMesh[] = [];
  private readonly discs: THREE.InstancedMesh[] = [];
  private readonly owned: { dispose(): void }[] = [];
  private readonly flash = new Map<number, number>();
  private readonly lunge = new Map<number, number>();
  private corpses: Corpse[] = [];
  private readonly baseColor = new Map<string, THREE.Color[]>();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly white = new THREE.Color('#ffffff');
  private readonly tmp = new THREE.Color();
  drawn = 0;

  constructor(scene: THREE.Scene, private readonly content: Content) {
    const body = this.own(new THREE.CapsuleGeometry(CAP_RADIUS, CAP_LENGTH, 4, 10));
    const disc = this.own(new THREE.CylinderGeometry(1.25, 1.25, 0.08, 16));
    for (const side of [0, 1] as const) {
      const mesh = new THREE.InstancedMesh(body, this.own(new THREE.MeshStandardMaterial({ roughness: 0.55 })), UNIT_CAPACITY);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, this.white);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.name = `units-${side}`;
      scene.add(mesh);
      this.bodies.push(mesh);
      const d = new THREE.InstancedMesh(disc, this.own(new THREE.MeshBasicMaterial({ color: TEAM[side], transparent: true, opacity: 0.85 })), UNIT_CAPACITY);
      d.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      d.frustumCulled = false;
      d.count = 0;
      scene.add(d);
      this.discs.push(d);
    }
    for (const def of Object.values(content.units)) {
      const c = new THREE.Color(def.color);
      // Side 0 keeps its colour (slightly cooled), side 1 is darker and warmed, so mirrored armies still read apart.
      this.baseColor.set(def.id, [c.clone().lerp(TEAM[0]!, 0.15), c.clone().multiplyScalar(0.7).lerp(TEAM[1]!, 0.2)]);
    }
  }

  onEvents(events: readonly SimEvent[], state: BattleState): void {
    for (const e of events) {
      if (e.type === 'hit') this.flash.set(e.targetId, FLASH_FRAMES);
      else if (e.type === 'attack') this.lunge.set(e.attackerId, LUNGE_FRAMES);
      else if (e.type === 'death') this.corpses.push({ defId: e.defId, side: e.side, x: e.x, z: e.z, age: 0 });
    }
    void state;
  }

  update(state: BattleState, alpha: number, dtSec: number, timeSec: number): void {
    const L = this.content.rules.laneLength;
    const counts = [0, 0];
    for (const u of state.units) {
      const def = this.content.units[u.defId];
      if (!def) continue;
      const side = u.side;
      const i = counts[side]!;
      if (i >= UNIT_CAPACITY) continue;
      const moving = u.x !== u.prevX;
      const x = u.prevX + (u.x - u.prevX) * alpha;
      const z = u.prevZ + (u.z - u.prevZ) * alpha;
      const lunge = this.lunge.get(u.id) ?? 0;
      const fwd = side === 0 ? 1 : -1;
      const scale = def.radius * SIM_TO_WORLD * VISUAL_SCALE;
      const bob = moving ? Math.abs(Math.sin(timeSec * 9 + u.id)) * 0.12 * scale : 0;
      const lean = lunge > 0 ? Math.sin((lunge / LUNGE_FRAMES) * Math.PI) * 0.35 : 0;
      this.p.set(worldX(x, L) + fwd * lean * scale, HALF_HEIGHT * scale + bob, worldZ(z));
      this.q.setFromAxisAngle(AXIS_Z, -fwd * lean);
      this.s.setScalar(scale);
      this.bodies[side]!.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
      const flashing = (this.flash.get(u.id) ?? 0) > 0;
      const hpFrac = u.hp / u.maxHp;
      this.tmp.copy(this.baseColor.get(u.defId)![side]!).multiplyScalar(0.55 + 0.45 * hpFrac);
      this.bodies[side]!.setColorAt(i, flashing ? this.white : this.tmp);
      this.p.y = 0.04;
      this.q.identity();
      this.discs[side]!.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
      counts[side] = i + 1;
    }
    this.drawn = counts[0]! + counts[1]!;
    // Corpses shrink and sink over 0.4 s after the live units.
    this.corpses = this.corpses.filter((c) => (c.age += dtSec) < CORPSE_SECONDS);
    for (const c of this.corpses) {
      const i = counts[c.side]!;
      if (i >= UNIT_CAPACITY) continue;
      const def = this.content.units[c.defId]!;
      const k = 1 - c.age / CORPSE_SECONDS;
      const scale = def.radius * SIM_TO_WORLD * VISUAL_SCALE;
      this.p.set(worldX(c.x, L), HALF_HEIGHT * scale * k, worldZ(c.z));
      this.q.setFromAxisAngle(AXIS_X, (1 - k) * 1.2);
      this.s.set(scale, scale * k, scale);
      this.bodies[c.side]!.setMatrixAt(i, this.m.compose(this.p, this.q, this.s));
      this.bodies[c.side]!.setColorAt(i, this.tmp.copy(this.baseColor.get(c.defId)![c.side]!).multiplyScalar(0.35 * k + 0.1));
      counts[c.side] = i + 1;
    }
    for (const side of [0, 1] as const) {
      const b = this.bodies[side]!;
      b.count = counts[side]!;
      b.instanceMatrix.needsUpdate = true;
      if (b.instanceColor) b.instanceColor.needsUpdate = true;
      const d = this.discs[side]!;
      d.count = Math.min(b.count, this.drawnSide(state, side));
      d.instanceMatrix.needsUpdate = true;
    }
    for (const map of [this.flash, this.lunge]) for (const [id, f] of map) { if (f <= 1) map.delete(id); else map.set(id, f - 1); }
  }

  private drawnSide(state: BattleState, side: 0 | 1): number {
    let n = 0;
    for (const u of state.units) if (u.side === side) n++;
    return Math.min(n, UNIT_CAPACITY);
  }

  dispose(): void {
    for (const m of [...this.bodies, ...this.discs]) { m.removeFromParent(); m.dispose(); }
    for (const o of this.owned) o.dispose();
  }

  private own<T extends { dispose(): void }>(x: T): T { this.owned.push(x); return x; }
}

const AXIS_Z = new THREE.Vector3(0, 0, 1);
const AXIS_X = new THREE.Vector3(1, 0, 0);

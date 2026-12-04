import * as THREE from 'three';
import { baseFront, type BattleState, type Content, type SimEvent } from '@vanguard/sim';
import { worldX, worldZ } from './coords';

const CAPACITY = 800;
const TRACER_SECONDS = 0.18;

interface Tracer { side: 0 | 1; toX: number; toZ: number; age: number }

/** Projectiles as small glowing spheres on an arc between fireTick and impactTick; tower shots as short tracers. */
export class ProjectileRenderer {
  private readonly mesh: THREE.InstancedMesh;
  private readonly geo = new THREE.SphereGeometry(0.12, 8, 6);
  private readonly mat = new THREE.MeshBasicMaterial();
  private tracers: Tracer[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly c = new THREE.Color();
  private readonly towerColor = new THREE.Color('#ffe08a');
  drawn = 0;

  constructor(scene: THREE.Scene, private readonly content: Content) {
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.c);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.name = 'projectiles';
    scene.add(this.mesh);
  }

  onEvents(events: readonly SimEvent[], state: BattleState): void {
    for (const e of events) {
      if (e.type !== 'towerShot') continue;
      const t = state.units.find((u) => u.id === e.targetId);
      if (t) this.tracers.push({ side: e.side, toX: t.x, toZ: t.z, age: 0 });
    }
  }

  update(state: BattleState, alpha: number, dtSec: number): void {
    const L = this.content.rules.laneLength;
    const now = state.tick - 1 + alpha; // units are drawn between tick-1 and tick
    let n = 0;
    for (const p of state.projectiles) {
      if (n >= CAPACITY) break;
      const span = Math.max(1, p.impactTick - p.fireTick);
      const t = Math.max(0, Math.min(1, (now - p.fireTick) / span));
      const x = p.fromX + (p.toX - p.fromX) * t;
      const arc = Math.min(3, Math.abs(p.toX - p.fromX) * 0.004) * 4 * t * (1 - t);
      this.m.makeTranslation(worldX(x, L), 0.7 + arc, worldZ(p.z));
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n, this.c.set(this.content.units[p.ownerDefId]?.color ?? '#ffffff').multiplyScalar(1.3));
      n++;
    }
    this.tracers = this.tracers.filter((tr) => (tr.age += dtSec) < TRACER_SECONDS);
    for (const tr of this.tracers) {
      if (n >= CAPACITY) break;
      const t = tr.age / TRACER_SECONDS;
      const fromX = baseFront(this.content, tr.side);
      const x = fromX + (tr.toX - fromX) * t;
      this.m.makeTranslation(worldX(x, L), 2.6 * (1 - t) + 0.5 * t, worldZ(tr.toZ * t));
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n, this.towerColor);
      n++;
    }
    this.drawn = n;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.geo.dispose();
    this.mat.dispose();
  }
}

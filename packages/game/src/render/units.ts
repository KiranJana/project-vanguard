import * as THREE from 'three';
import { InstancedMesh2 } from '@three.ez/instanced-mesh';
import type { AnimState } from '@vanguard/content';
import type { BattleState, Content, SimEvent, Unit } from '@vanguard/sim';
import { ANIM_STATES, type UnitAssets, type UnitModel } from './kaykit';
import { MODEL_SCALE, worldX, worldZ } from './coords';
import { TEAM_HEX } from './world/castle';

const CORPSE_SECONDS = 5;
const SINK_SECONDS = 1.2;
const HIT_SECONDS = 0.35;
const FLASH_SECONDS = 0.12;
/** Pose buckets per state: instances in the same bucket share one evaluated pose. */
const PHASES: Record<AnimState, number> = { idle: 6, move: 8, attack: 8, hit: 4, death: 10 };
const LOOPING: Record<AnimState, boolean> = { idle: true, move: true, attack: false, hit: false, death: false };
const TEAM = TEAM_HEX.map((h) => new THREE.Color(h));
const RING_COLOR = [new THREE.Color('#5d93ff'), new THREE.Color('#ff5a4a')];

interface Track { yaw: number; attackAt: number; hitAt: number; flashAt: number }
interface Corpse { defId: string; side: 0 | 1; x: number; z: number; yaw: number; age: number }
/** One drawable this frame: a live unit or a corpse. */
interface Item { side: 0 | 1; wx: number; wz: number; yaw: number; state: AnimState; bucket: number; time: number; flash: number; sink: number }

/** Per unit type: one skinned InstancedMesh2 (one draw call) with a fixed capacity and a bone-texture slot per instance. */
class TypeMesh {
  readonly mesh: InstancedMesh2;
  readonly stride: number;
  private visible = 0;
  private readonly pose: Float32Array;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor(scene: THREE.Scene, readonly model: UnitModel, readonly capacity: number) {
    this.mesh = new InstancedMesh2(model.geometry, model.material, { capacity });
    this.mesh.initSkeleton(model.skeleton, false);
    this.mesh.addInstances(capacity, () => {});
    for (let i = 0; i < capacity; i++) { this.mesh.setVisibilityAt(i, false); this.mesh.setColorAt(i, TEAM[0]!); this.mesh.setOpacityAt(i, 1); }
    this.mesh.perObjectFrustumCulled = false;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.name = `units-${model.defId}`;
    this.stride = model.boneCount * 16;
    this.pose = new Float32Array(this.stride);
    scene.add(this.mesh);
  }

  /** Draws `items` (already sorted into buckets). Poses are evaluated once per bucket. */
  draw(items: Item[]): void {
    const n = Math.min(items.length, this.capacity);
    const tex = this.mesh.boneTexture!;
    const bones = tex.image.data as Float32Array;
    const scale = MODEL_SCALE * this.model.scale;
    let lastBucket = -1;
    for (let i = 0; i < n; i++) {
      const it = items[i]!;
      if (it.bucket !== lastBucket) { this.model.samplePose(it.state, it.time, this.pose); lastBucket = it.bucket; }
      bones.set(this.pose, i * this.stride);
      tex.enqueueUpdate(i); // the bone texture uploads only queued rows; needsUpdate alone sends nothing
      this.q.setFromAxisAngle(this.up, it.yaw);
      this.p.set(it.wx, -it.sink, it.wz);
      this.mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s.setScalar(scale)));
      this.mesh.setColorAt(i, TEAM[it.side]!);
      this.mesh.setOpacityAt(i, 1 - it.flash * 0.5);
      if (i >= this.visible) this.mesh.setVisibilityAt(i, true);
    }
    for (let i = n; i < this.visible; i++) this.mesh.setVisibilityAt(i, false);
    this.visible = n;
  }

  dispose(): void { this.mesh.removeFromParent(); this.mesh.dispose(); }
}

/**
 * Animated KayKit armies. Each unit's animation is derived from what the sim reports (moving, `attack` and `hit` events,
 * `death`); facing follows movement, or the target while fighting. Dead units fall, lie a few seconds, then sink.
 * Persistent across battles (reset() between them) so GPU buffers are allocated once.
 */
export class UnitRenderer {
  private readonly types = new Map<string, TypeMesh>();
  private readonly tracks = new Map<number, Track>();
  private corpses: Corpse[] = [];
  private readonly rings: THREE.InstancedMesh;
  private readonly ringGeo = new THREE.RingGeometry(0.3, 0.66, 20).rotateX(-Math.PI / 2);
  private readonly ringMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false });
  private readonly byType = new Map<string, Item[]>();
  private readonly m = new THREE.Matrix4();
  private clock = 0;
  /** Paused-frame gating: when the sim tick, the interpolation alpha and animation time all stand still, the last
   * frame's poses and matrices are still right, so the bone copy and texture upload are skipped. */
  private dirty = true;
  private lastTick = -1;
  private lastAlpha = -1;
  drawn = 0;

  constructor(scene: THREE.Scene, private readonly content: Content, assets: UnitAssets) {
    const cap = content.rules.supplyCap;
    for (const [defId, model] of Object.entries(assets.models)) {
      const def = content.units[defId];
      if (!def) continue;
      // Both full armies, plus headroom for half an army of corpses (live units are drawn first anyway).
      const army = Math.ceil(cap / def.supply);
      this.types.set(defId, new TypeMesh(scene, model, Math.min(600, 2 * army + Math.max(40, Math.ceil(army / 2)))));
      this.byType.set(defId, []);
    }
    this.rings = new THREE.InstancedMesh(this.ringGeo, this.ringMat, 2 * cap + 80);
    this.rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rings.setColorAt(0, RING_COLOR[0]!);
    this.rings.frustumCulled = false;
    this.rings.count = 0;
    this.rings.renderOrder = 1;
    scene.add(this.rings);
  }

  reset(): void { this.tracks.clear(); this.corpses = []; this.clock = 0; this.dirty = true; }

  private newTrack(side: 0 | 1): Track {
    return { yaw: side === 0 ? Math.PI / 2 : -Math.PI / 2, attackAt: -99, hitAt: -99, flashAt: -99 };
  }

  /** The unit's track, created on first sight (a unit can attack or be hit before the next draw has seen it). */
  private trackOf(id: number, state: BattleState, byId: { map?: Map<number, Unit> }): Track | undefined {
    const t = this.tracks.get(id);
    if (t) return t;
    byId.map ??= new Map(state.units.map((u) => [u.id, u]));
    const u = byId.map.get(id);
    if (!u) return undefined;
    const fresh = this.newTrack(u.side);
    this.tracks.set(id, fresh);
    return fresh;
  }

  onEvents(events: readonly SimEvent[], state: BattleState): void {
    const byId: { map?: Map<number, Unit> } = {};
    for (const e of events) {
      if (e.type === 'attack') { const t = this.trackOf(e.attackerId, state, byId); if (t) t.attackAt = this.clock; }
      else if (e.type === 'hit') { const t = this.trackOf(e.targetId, state, byId); if (t) { t.hitAt = this.clock; t.flashAt = this.clock; } }
      else if (e.type === 'death') {
        const t = this.tracks.get(e.unitId);
        this.corpses.push({ defId: e.defId, side: e.side, x: e.x, z: e.z, yaw: t?.yaw ?? (e.side === 0 ? Math.PI / 2 : -Math.PI / 2), age: 0 });
        this.tracks.delete(e.unitId);
      }
    }
    if (events.length) this.dirty = true;
  }

  /** `dt` is animation time (already scaled by battle speed, 0 while paused). */
  update(state: BattleState, alpha: number, dt: number): void {
    this.clock += dt;
    if (dt > 0 || state.tick !== this.lastTick || alpha !== this.lastAlpha) this.dirty = true;
    this.lastTick = state.tick; this.lastAlpha = alpha;
    if (!this.dirty) return; // paused: nothing moved, keep last frame's GPU data
    this.dirty = false;
    const L = this.content.rules.laneLength;
    for (const list of this.byType.values()) list.length = 0;
    const byId = new Map<number, Unit>();
    for (const u of state.units) byId.set(u.id, u);
    let rings = 0;

    for (const u of state.units) {
      const list = this.byType.get(u.defId);
      const type = this.types.get(u.defId);
      if (!list || !type) continue;
      let t = this.tracks.get(u.id);
      if (!t) { t = this.newTrack(u.side); this.tracks.set(u.id, t); }
      const x = u.prevX + (u.x - u.prevX) * alpha, z = u.prevZ + (u.z - u.prevZ) * alpha;
      const dx = u.x - u.prevX, dz = u.z - u.prevZ;
      const moving = dx * dx + dz * dz > 0.0004;
      const target = byId.get(u.targetId);
      let want = t.yaw;
      if (target && (!moving || this.clock - t.attackAt < 0.6)) want = Math.atan2(target.x - u.x, target.z - u.z);
      else if (moving) want = Math.atan2(dx, dz);
      else if (!target) want = u.side === 0 ? Math.PI / 2 : -Math.PI / 2;
      t.yaw = turn(t.yaw, want, dt * 10);

      const d = type.model.durations;
      let st: AnimState = 'idle';
      let time: number;
      if (this.clock - t.attackAt < d.attack) st = 'attack';
      else if (moving) st = 'move';
      else if (this.clock - t.hitAt < HIT_SECONDS) st = 'hit';
      const ph = PHASES[st];
      let phase: number;
      if (LOOPING[st]) {
        phase = u.id % ph;
        time = (this.clock + (phase / ph) * d[st]) % d[st];
        phase = Math.floor(((time / d[st]) * ph)) % ph; // re-bucket on the quantised clip time so a bucket shares one pose
        time = ((phase + 0.5) / ph) * d[st];
      } else {
        const since = st === 'attack' ? this.clock - t.attackAt : (this.clock - t.hitAt) * (d.hit / HIT_SECONDS);
        phase = Math.min(ph - 1, Math.floor((since / d[st]) * ph));
        time = ((phase + 0.5) / ph) * d[st];
      }
      const flash = Math.max(0, 1 - (this.clock - t.flashAt) / FLASH_SECONDS);
      list.push({ side: u.side, wx: worldX(x, L), wz: worldZ(z), yaw: t.yaw, state: st, bucket: ANIM_STATES.indexOf(st) * 32 + phase, time, flash, sink: 0 });
      if (rings < this.rings.instanceMatrix.count) {
        const k = Math.max(0.8, type.model.scale);
        this.m.makeScale(k, 1, k).setPosition(worldX(x, L), 0.04, worldZ(z));
        this.rings.setMatrixAt(rings, this.m);
        this.rings.setColorAt(rings, RING_COLOR[u.side]!);
        rings++;
      }
    }
    this.drawn = state.units.length;
    for (const id of this.tracks.keys()) if (!byId.has(id)) this.tracks.delete(id);

    this.corpses = this.corpses.filter((c) => (c.age += dt) < CORPSE_SECONDS);
    for (const c of this.corpses) {
      const list = this.byType.get(c.defId);
      const type = this.types.get(c.defId);
      if (!list || !type) continue;
      const dd = type.model.durations.death;
      const ph = PHASES.death;
      const phase = Math.min(ph - 1, Math.floor((c.age / dd) * ph));
      const time = phase === ph - 1 ? dd * 0.999 : ((phase + 0.5) / ph) * dd;
      const sink = Math.max(0, c.age - (CORPSE_SECONDS - SINK_SECONDS)) * 0.9;
      list.push({ side: c.side, wx: worldX(c.x, L), wz: worldZ(c.z), yaw: c.yaw, state: 'death', bucket: 4 * 32 + phase, time, flash: 0, sink });
    }

    for (const [defId, list] of this.byType) {
      list.sort((a, b) => a.bucket - b.bucket);
      this.types.get(defId)!.draw(list);
    }
    this.rings.count = rings;
    this.rings.instanceMatrix.needsUpdate = true;
    if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    for (const t of this.types.values()) t.dispose();
    this.rings.removeFromParent();
    this.rings.dispose();
    this.ringGeo.dispose();
    this.ringMat.dispose();
  }
}

/** Rotates angle `a` toward `b` by at most `maxStep` radians, the short way round. */
function turn(a: number, b: number, maxStep: number): number {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + Math.max(-maxStep, Math.min(maxStep, d));
}

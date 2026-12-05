import * as THREE from 'three';
import type { Visuals } from '@vanguard/content';
import { baseFront, type BattleState, type Content, type Projectile, type SimEvent } from '@vanguard/sim';
import { MODEL_SCALE, SIM_TO_WORLD, worldX, worldZ } from '../coords';
import type { Castle } from '../world/castle';
import { HealthBars } from './bars';
import { ParticlePool } from './particles';

type Kind = 'arrow' | 'bolt' | 'orb';
const BAR_TEAM = [new THREE.Color('#6aa0ff'), new THREE.Color('#ff6a55')];
const NUMBER_MIN = 40;

interface Ring { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; age: number; life: number; size: number }
interface Pop { sprite: THREE.Sprite; tex: THREE.CanvasTexture; age: number; vy: number }
/** A projectile seen last frame: where it was drawn, and where its target was last seen (sim units). */
interface Flight { kind: Kind; x: number; y: number; z: number; side: 0 | 1; ownerDefId: string; tx: number; tz: number }

/**
 * All the battle feedback: projectiles in flight (arrows, bolts, magic orbs), impact sparks and dust,
 * AoE rings, heal glows, health bars, big-hit numbers, castle hit flashes, smoke and fire as a castle breaks,
 * and camera-shake requests. Reads sim state and events only.
 */
export class Effects {
  readonly soft: ParticlePool;
  readonly glow: ParticlePool;
  readonly bars: HealthBars;
  private readonly arrows: THREE.InstancedMesh;
  private readonly orbs: THREE.InstancedMesh;
  private readonly owned: { dispose(): void }[] = [];
  private readonly rings: Ring[] = [];
  private readonly pops: Pop[] = [];
  private flights = new Map<number, Flight>();
  private readonly baseFlash = [0, 0];
  private smokeClock = 0;
  /** Accumulated shake requested this frame (the camera rig consumes it). */
  shake = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly fwd = new THREE.Vector3(0, 0, 1);
  private readonly sc = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene, private readonly content: Content, private readonly visuals: Visuals, private readonly castles: [Castle, Castle]) {
    const own = <T extends { dispose(): void }>(x: T): T => (this.owned.push(x), x);
    this.soft = own(new ParticlePool(scene, 2500, false));
    this.glow = own(new ParticlePool(scene, 2500, true));
    this.bars = own(new HealthBars(scene, 700));
    const shaft = own(new THREE.BoxGeometry(0.05, 0.05, 0.9));
    this.arrows = new THREE.InstancedMesh(shaft, own(new THREE.MeshBasicMaterial({ color: '#3b2a1a' })), 600);
    this.arrows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.arrows.frustumCulled = false;
    this.arrows.count = 0;
    scene.add(this.arrows);
    this.orbs = new THREE.InstancedMesh(own(new THREE.SphereGeometry(0.28, 10, 8)), own(new THREE.MeshBasicMaterial({ color: '#d7b8ff' })), 200);
    this.orbs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.orbs.frustumCulled = false;
    this.orbs.count = 0;
    scene.add(this.orbs);
    const ringGeo = own(new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2));
    for (let i = 0; i < 16; i++) {
      const mat = own(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0 }));
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 2;
      scene.add(mesh);
      this.rings.push({ mesh, mat, age: 1, life: 1, size: 1 });
    }
  }

  reset(): void {
    this.flights.clear();
    this.soft.clear(); this.glow.clear();
    for (const r of this.rings) { r.age = r.life; r.mesh.visible = false; }
    for (const p of this.pops) { p.age = 9; }
    this.baseFlash[0] = this.baseFlash[1] = 0;
    for (const c of this.castles) for (const stage of c.stagePieces) for (const o of stage) o.visible = true;
  }

  private kindOf(defId: string): Kind { return this.visuals.units[defId]?.projectile ?? 'arrow'; }
  private unitHeight(defId: string): number { return 2.1 * MODEL_SCALE * (this.visuals.units[defId]?.scale ?? 1); }
  private aoeColor(defId: string, fallback: string): string { return this.visuals.units[defId]?.aoeColor ?? fallback; }

  onEvents(events: readonly SimEvent[], state: BattleState): void {
    const L = this.content.rules.laneLength;
    const byId = new Map(state.units.map((u) => [u.id, u]));
    for (const e of events) {
      if (e.type === 'hit') {
        // The event carries the target's def and spot, so killing blows (target already removed) still spark.
        const def = this.content.units[e.defId]!;
        const x = worldX(e.x, L), z = worldZ(e.z), y = this.unitHeight(e.defId) * 0.55;
        if (def.armor === 'armored') this.glow.emit({ x, y, z, count: 5, color: '#ffd27a', speed: 3.5, up: 2.5, gravity: 9, size: 0.18, life: 0.3 });
        else this.soft.emit({ x, y, z, count: 4, color: '#7a2a20', speed: 1.6, up: 1.5, gravity: 7, size: 0.22, life: 0.45 });
        if (e.amount >= NUMBER_MIN) this.pop(x, y + 1.2, z, e.amount);
      } else if (e.type === 'heal') {
        const t = byId.get(e.targetId);
        if (t) this.glow.emit({ x: worldX(t.x, L), y: 0.4, z: worldZ(t.z), count: 6, color: '#8dffa0', speed: 0.4, up: 2.2, size: 0.3, life: 0.8, spread: 0.5 });
      } else if (e.type === 'attack') {
        const a = byId.get(e.attackerId);
        if (!a) continue;
        const def = this.content.units[a.defId]!;
        if (def.aoeRadius > 0 && def.projectileSpeed === 0) {
          const t = byId.get(e.targetId);
          if (t) this.ring(worldX(t.x, L), worldZ(t.z), def.aoeRadius * SIM_TO_WORLD, this.aoeColor(def.id, '#ffffff'));
          this.shake += this.visuals.units[def.id]?.hitShake ?? 0;
        }
        if (def.projectileSpeed > 0 && this.kindOf(def.id) === 'orb') {
          this.glow.emit({ x: worldX(a.x, L), y: this.unitHeight(a.defId) * 0.8, z: worldZ(a.z), count: 6, color: '#c79bff', speed: 1.2, up: 1, size: 0.35, life: 0.35 });
        }
      } else if (e.type === 'death') {
        this.soft.emit({ x: worldX(e.x, L), y: 0.2, z: worldZ(e.z), count: 8, color: '#9c8a6a', speed: 1.4, up: 0.8, gravity: 1, size: 0.6, grow: 1.5, life: 0.9, spread: 0.4 });
      } else if (e.type === 'baseHit') {
        this.baseFlash[e.side] = 0.18;
        const gx = worldX(baseFront(this.content, e.side), L) + (e.side === 0 ? -1.2 : 1.2);
        this.soft.emit({ x: gx, y: 1 + Math.random() * 3, z: (Math.random() - 0.5) * 16, count: 3, color: '#8f897d', speed: 2, up: 3, gravity: 9, size: 0.3, life: 0.6 });
        if (e.amount >= 30) this.shake += 0.08;
      } else if (e.type === 'wave' && e.count > 0) {
        const gx = worldX(baseFront(this.content, e.side), L);
        for (let k = 0; k < 6; k++) this.soft.emit({ x: gx, y: 0.2, z: (k - 2.5) * 3, count: 3, color: '#a8957a', speed: 1.5, up: 0.6, size: 0.9, grow: 1.2, life: 1, spread: 1.2 });
      } else if (e.type === 'towerShot') {
        this.glow.emit({ x: worldX(e.x, L), y: 1, z: worldZ(e.z), count: 4, color: '#ffe08a', speed: 2.5, up: 2, gravity: 8, size: 0.2, life: 0.3 });
      }
    }
  }

  update(state: BattleState, alpha: number, dt: number, realDt: number, camera: THREE.Camera): void {
    const L = this.content.rules.laneLength;
    const now = state.tick - 1 + alpha;
    // Projectiles in flight.
    let na = 0, no = 0;
    const seen = new Set<number>();
    const byId = state.projectiles.length ? new Map(state.units.map((u) => [u.id, u])) : null;
    for (const p of state.projectiles) {
      seen.add(p.id);
      const kind = this.kindOf(p.ownerDefId);
      // The sim homes shots onto a live target, so draw them homing on its interpolated spot; once it is gone,
      // keep flying to where it was last seen.
      const t = byId!.get(p.targetId), last = this.flights.get(p.id);
      const tx = t ? t.prevX + (t.x - t.prevX) * alpha : last?.tx ?? p.toX;
      const tz = t ? t.prevZ + (t.z - t.prevZ) * alpha : last?.tz ?? p.toZ;
      const { x, y, z, dx, dy, dz } = this.arc(p, tx, tz, now, L, kind);
      this.flights.set(p.id, { kind, x, y, z, side: p.side, ownerDefId: p.ownerDefId, tx, tz });
      if (kind === 'orb') {
        if (no < 200) this.orbs.setMatrixAt(no++, this.m.makeTranslation(x, y, z));
        if (dt > 0) this.glow.emit({ x, y, z, count: 1, color: '#a874ff', speed: 0.2, size: 0.4, life: 0.35, spread: 0.05 });
      } else if (na < 600) {
        this.q.setFromUnitVectors(this.fwd, this.v.set(dx, dy, dz).normalize());
        const k = kind === 'bolt' ? 0.75 : 1;
        this.arrows.setMatrixAt(na++, this.m.compose(this.v.set(x, y, z), this.q, this.sc.set(1, 1, k)));
      }
    }
    for (const [id, f] of this.flights) {
      if (seen.has(id)) continue;
      this.flights.delete(id);
      const def = this.content.units[f.ownerDefId];
      if (f.kind === 'orb') {
        this.glow.emit({ x: f.x, y: f.y, z: f.z, count: 18, color: '#b98cff', speed: 3, up: 1.5, gravity: 2, size: 0.4, life: 0.5 });
        if (def && def.aoeRadius > 0) this.ring(f.x, f.z, def.aoeRadius * SIM_TO_WORLD, this.aoeColor(def.id, '#b98cff'));
      } else {
        this.soft.emit({ x: f.x, y: Math.max(0.2, f.y), z: f.z, count: 2, color: '#a08c6a', speed: 0.8, up: 0.6, size: 0.25, life: 0.35 });
      }
    }
    this.arrows.count = na; this.arrows.instanceMatrix.needsUpdate = true;
    this.orbs.count = no; this.orbs.instanceMatrix.needsUpdate = true;

    // Health bars: damaged units, plus heavies always.
    this.bars.begin();
    for (const u of state.units) {
      const def = this.content.units[u.defId]!;
      const heavy = def.supply >= 4;
      if (u.hp >= u.maxHp && !heavy) continue;
      const x = u.prevX + (u.x - u.prevX) * alpha, z = u.prevZ + (u.z - u.prevZ) * alpha;
      this.bars.add(worldX(x, L), this.unitHeight(u.defId) + 0.35, worldZ(z), u.hp / u.maxHp, BAR_TEAM[u.side]!, heavy ? 1.4 : 0.9);
    }
    this.bars.end();

    // Castles: hit flash, damage stages, smoke and fire.
    this.smokeClock += dt;
    for (const side of [0, 1] as const) {
      const c = this.castles[side];
      this.baseFlash[side] = Math.max(0, this.baseFlash[side]! - realDt);
      const f = this.baseFlash[side]!;
      for (const mat of c.flashMats) mat.emissive.setRGB(f * 2.2, f * 1.1, f * 0.3);
      const frac = state.players[side].baseHp / this.content.rules.baseHp;
      const stage = frac <= 1 / 3 ? 2 : frac <= 2 / 3 ? 1 : 0;
      c.stagePieces[0].forEach((o) => { o.visible = stage < 1; });
      c.stagePieces[1].forEach((o) => { o.visible = stage < 2; });
      if (stage > 0 && this.smokeClock > 0.08) {
        for (let k = 0; k < stage + 1 && k < c.smokeSpots.length; k++) {
          const s = c.smokeSpots[k]!;
          this.soft.emit({ x: s.x, y: s.y, z: s.z, count: 1, color: '#4a4540', speed: 0.3, up: 1.6, size: 1.2, grow: 2.5, life: 3, spread: 0.6 });
          if (stage === 2) this.glow.emit({ x: s.x, y: s.y - 0.5, z: s.z, count: 1, color: '#ff7a2a', speed: 0.4, up: 1.4, size: 0.8, grow: -0.5, life: 0.7, spread: 0.6 });
        }
      }
    }
    if (this.smokeClock > 0.08) this.smokeClock = 0;

    // Rings and number pops.
    for (const r of this.rings) {
      if (r.age >= r.life) continue;
      r.age += realDt;
      const t = Math.min(1, r.age / r.life);
      r.mesh.visible = t < 1;
      r.mesh.scale.setScalar(r.size * (0.3 + 0.7 * t));
      r.mat.opacity = 0.85 * (1 - t);
    }
    for (const p of this.pops) {
      if (p.age > 1) { p.sprite.visible = false; continue; }
      p.age += realDt;
      p.sprite.position.y += p.vy * realDt;
      p.sprite.material.opacity = Math.max(0, 1 - p.age);
    }
    this.soft.update(dt);
    this.glow.update(dt);
    void camera;
  }

  /** Position (and tangent) of a projectile on its arc toward (toX, toZ) in sim units, at sim time `now`. */
  private arc(p: Projectile, toX: number, toZ: number, now: number, L: number, kind: Kind) {
    const span = Math.max(1, p.impactTick - p.fireTick);
    const t = Math.max(0, Math.min(1, (now - p.fireTick) / span));
    const x0 = worldX(p.fromX, L), z0 = worldZ(p.fromZ), x1 = worldX(toX, L), z1 = worldZ(toZ);
    const dist = Math.hypot(x1 - x0, z1 - z0);
    const h = kind === 'arrow' ? dist * 0.22 : kind === 'bolt' ? dist * 0.06 : dist * 0.1;
    const y0 = 1.5, y1 = 1.1;
    const x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
    const y = y0 + (y1 - y0) * t + 4 * h * t * (1 - t);
    return { x, y, z, dx: x1 - x0, dy: (y1 - y0) + 4 * h * (1 - 2 * t), dz: z1 - z0 };
  }

  private ring(x: number, z: number, radius: number, color: string): void {
    const r = this.rings.find((k) => k.age >= k.life) ?? this.rings[0]!;
    r.age = 0; r.life = 0.45; r.size = radius;
    r.mat.color.set(color);
    r.mesh.position.set(x, 0.08, z);
    r.mesh.visible = true;
  }

  private pop(x: number, y: number, z: number, amount: number): void {
    let p = this.pops.find((k) => k.age > 1);
    if (!p) {
      if (this.pops.length >= 24) return;
      const canvas = document.createElement('canvas');
      canvas.width = 128; canvas.height = 64;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
      sprite.scale.set(1.6, 0.8, 1);
      sprite.renderOrder = 11;
      this.scene.add(sprite);
      p = { sprite, tex, age: 0, vy: 1.4 };
      this.pops.push(p);
    }
    const g = (p.tex.image as HTMLCanvasElement).getContext('2d')!;
    g.clearRect(0, 0, 128, 64);
    g.font = '800 44px "Alegreya Sans", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 7; g.strokeStyle = '#1a0f08'; g.strokeText(String(amount), 64, 34);
    g.fillStyle = '#ffd36b'; g.fillText(String(amount), 64, 34);
    p.tex.needsUpdate = true;
    p.age = 0;
    p.sprite.visible = true;
    p.sprite.position.set(x, y, z);
  }

  dispose(): void {
    for (const r of this.rings) r.mesh.removeFromParent();
    for (const p of this.pops) { p.sprite.removeFromParent(); p.tex.dispose(); p.sprite.material.dispose(); }
    this.arrows.removeFromParent(); this.arrows.dispose();
    this.orbs.removeFromParent(); this.orbs.dispose();
    for (const o of this.owned) o.dispose();
  }
}


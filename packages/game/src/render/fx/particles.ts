import * as THREE from 'three';

const VERT = /* glsl */ `
attribute vec3 iPos; attribute float iSize; attribute vec4 iColor;
varying vec4 vColor; varying vec2 vUv;
void main() {
  vUv = uv; vColor = iColor;
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  mv.xy += position.xy * iSize;
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */ `
varying vec4 vColor; varying vec2 vUv;
void main() {
  float d = length(vUv - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.15, d) * vColor.a;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vColor.rgb, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface Emit {
  x: number; y: number; z: number;
  count: number; color: THREE.ColorRepresentation;
  speed: number; up?: number; gravity?: number; size: number; grow?: number; life: number; spread?: number;
}

/** CPU-simulated billboard particles in one instanced draw. Two pools are used: alpha-blended and additive. */
export class ParticlePool {
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly mat: THREE.ShaderMaterial;
  private readonly mesh: THREE.Mesh;
  private readonly pos: Float32Array; private readonly vel: Float32Array;
  private readonly size: Float32Array; private readonly col: Float32Array;
  private readonly life: Float32Array; private readonly age: Float32Array;
  private readonly grav: Float32Array; private readonly grow: Float32Array; private readonly base: Float32Array;
  private readonly aPos: THREE.InstancedBufferAttribute; private readonly aSize: THREE.InstancedBufferAttribute; private readonly aCol: THREE.InstancedBufferAttribute;
  private n = 0;
  /** Set by emit(): new particles must be uploaded even on a paused (dt 0) frame. */
  private emitted = false;
  private readonly c = new THREE.Color();

  constructor(scene: THREE.Scene, private readonly capacity: number, additive: boolean) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setAttribute('uv', quad.getAttribute('uv'));
    this.pos = new Float32Array(capacity * 3); this.vel = new Float32Array(capacity * 3);
    this.size = new Float32Array(capacity); this.col = new Float32Array(capacity * 4);
    this.life = new Float32Array(capacity); this.age = new Float32Array(capacity);
    this.grav = new Float32Array(capacity); this.grow = new Float32Array(capacity); this.base = new Float32Array(capacity * 4);
    this.aPos = new THREE.InstancedBufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.InstancedBufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('iPos', this.aPos); this.geo.setAttribute('iSize', this.aSize); this.geo.setAttribute('iColor', this.aCol);
    this.geo.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 3 : 2;
    scene.add(this.mesh);
    quad.dispose();
  }

  emit(e: Emit): void {
    this.emitted = true;
    this.c.set(e.color);
    for (let k = 0; k < e.count; k++) {
      if (this.n >= this.capacity) return;
      const i = this.n++;
      const a = Math.random() * Math.PI * 2, r = Math.random();
      const sp = e.speed * (0.4 + 0.6 * Math.random());
      const spread = e.spread ?? 0.2;
      this.pos[i * 3] = e.x + Math.cos(a) * spread * r; this.pos[i * 3 + 1] = e.y; this.pos[i * 3 + 2] = e.z + Math.sin(a) * spread * r;
      this.vel[i * 3] = Math.cos(a) * sp; this.vel[i * 3 + 1] = (e.up ?? 0) * (0.6 + 0.8 * Math.random()); this.vel[i * 3 + 2] = Math.sin(a) * sp;
      this.life[i] = e.life * (0.7 + 0.6 * Math.random()); this.age[i] = 0;
      this.grav[i] = e.gravity ?? 0; this.grow[i] = e.grow ?? 0;
      this.base[i * 4] = this.c.r; this.base[i * 4 + 1] = this.c.g; this.base[i * 4 + 2] = this.c.b; this.base[i * 4 + 3] = e.size * (0.7 + 0.6 * Math.random());
    }
  }

  update(dt: number): void {
    if (this.n === 0 && this.geo.instanceCount === 0) return; // empty: nothing to simulate or upload
    if (dt === 0 && !this.emitted) return; // paused: the GPU already holds this frame
    this.emitted = false;
    let w = 0;
    for (let i = 0; i < this.n; i++) {
      const age = this.age[i]! + dt;
      if (age >= this.life[i]!) continue;
      if (w !== i) {
        for (let k = 0; k < 3; k++) { this.pos[w * 3 + k] = this.pos[i * 3 + k]!; this.vel[w * 3 + k] = this.vel[i * 3 + k]!; }
        for (let k = 0; k < 4; k++) this.base[w * 4 + k] = this.base[i * 4 + k]!;
        this.life[w] = this.life[i]!; this.grav[w] = this.grav[i]!; this.grow[w] = this.grow[i]!;
      }
      this.age[w] = age;
      this.vel[w * 3 + 1] = this.vel[w * 3 + 1]! - this.grav[w]! * dt;
      for (let k = 0; k < 3; k++) this.pos[w * 3 + k] = this.pos[w * 3 + k]! + this.vel[w * 3 + k]! * dt;
      if (this.pos[w * 3 + 1]! < 0.02) { this.pos[w * 3 + 1] = 0.02; this.vel[w * 3 + 1] = 0; }
      const t = age / this.life[w]!;
      this.size[w] = this.base[w * 4 + 3]! * (1 + this.grow[w]! * t);
      this.col[w * 4] = this.base[w * 4]!; this.col[w * 4 + 1] = this.base[w * 4 + 1]!; this.col[w * 4 + 2] = this.base[w * 4 + 2]!;
      this.col[w * 4 + 3] = (1 - t) * Math.min(1, t * 8);
      w++;
    }
    this.n = w;
    this.geo.instanceCount = w;
    for (const a of [this.aPos, this.aSize, this.aCol]) { // upload only the live prefix, not the whole capacity
      a.clearUpdateRanges(); a.addUpdateRange(0, w * a.itemSize); a.needsUpdate = true;
    }
  }

  clear(): void { this.n = 0; this.geo.instanceCount = 0; this.emitted = false; }
  dispose(): void { this.mesh.removeFromParent(); this.geo.dispose(); this.mat.dispose(); }
}

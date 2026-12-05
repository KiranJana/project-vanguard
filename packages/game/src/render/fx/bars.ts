import * as THREE from 'three';

const VERT = /* glsl */ `
attribute vec3 iPos; attribute float iFrac; attribute vec3 iColor; attribute float iWidth;
varying vec2 vUv; varying float vFrac; varying vec3 vColor;
void main() {
  vUv = uv; vFrac = iFrac; vColor = iColor;
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  mv.xy += position.xy * vec2(iWidth, 0.16);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */ `
varying vec2 vUv; varying float vFrac; varying vec3 vColor;
void main() {
  vec2 px = vUv;
  bool edge = px.y < 0.18 || px.y > 0.82 || px.x < 0.03 || px.x > 0.97;
  vec3 c = edge ? vec3(0.04) : (px.x < vFrac ? vColor : vec3(0.18, 0.05, 0.04));
  gl_FragColor = vec4(c, 0.92);
  #include <colorspace_fragment>
}`;

/** Billboard health bars over damaged units (and always over heavies). One instanced draw, drawn on top. */
export class HealthBars {
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false });
  private readonly mesh: THREE.Mesh;
  private readonly pos: Float32Array; private readonly frac: Float32Array; private readonly col: Float32Array; private readonly width: Float32Array;
  private readonly attrs: THREE.InstancedBufferAttribute[];
  private n = 0;

  constructor(scene: THREE.Scene, private readonly capacity: number) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setAttribute('uv', quad.getAttribute('uv'));
    quad.dispose();
    this.pos = new Float32Array(capacity * 3); this.frac = new Float32Array(capacity); this.col = new Float32Array(capacity * 3); this.width = new Float32Array(capacity);
    this.attrs = [
      new THREE.InstancedBufferAttribute(this.pos, 3), new THREE.InstancedBufferAttribute(this.frac, 1),
      new THREE.InstancedBufferAttribute(this.col, 3), new THREE.InstancedBufferAttribute(this.width, 1),
    ];
    ['iPos', 'iFrac', 'iColor', 'iWidth'].forEach((name, k) => this.geo.setAttribute(name, this.attrs[k]!.setUsage(THREE.DynamicDrawUsage)));
    this.geo.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    scene.add(this.mesh);
  }

  begin(): void { this.n = 0; }
  add(x: number, y: number, z: number, frac: number, color: THREE.Color, width: number): void {
    if (this.n >= this.capacity) return;
    const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.frac[i] = frac; color.toArray(this.col, i * 3); this.width[i] = width;
  }
  end(): void {
    this.geo.instanceCount = this.n;
    if (this.n === 0) return; // nothing to draw: the count change alone hides last frame's bars
    for (const a of this.attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * a.itemSize); a.needsUpdate = true; }
  }
  dispose(): void { this.mesh.removeFromParent(); this.geo.dispose(); this.mat.dispose(); }
}

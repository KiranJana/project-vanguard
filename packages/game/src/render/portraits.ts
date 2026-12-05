import * as THREE from 'three';
import type { UnitAssets } from './kaykit';

const SIZE = 160;
const PORTRAIT_TEAM = new THREE.Color('#3d6fd6');

/**
 * Renders each unit type once, in its idle pose, to a transparent PNG data URL for the recruit cards.
 * Uses the main renderer and a render target; the temporary meshes/materials are freed afterwards.
 */
export function renderPortraits(renderer: THREE.WebGLRenderer, assets: UnitAssets): Record<string, string> {
  const rt = new THREE.WebGLRenderTarget(SIZE, SIZE, { samples: 4 });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight('#ffffff', '#6a5a44', 1.6));
  const key = new THREE.DirectionalLight('#fff0dc', 2.4);
  key.position.set(2, 4, 5);
  scene.add(key);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d')!;
  const out: Record<string, string> = {};
  const prevTarget = renderer.getRenderTarget();
  const prevClear = renderer.getClearAlpha();
  for (const [id, model] of Object.entries(assets.models)) {
    const mat = (model.portrait.material as THREE.MeshStandardMaterial).clone();
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTeam = { value: PORTRAIT_TEAM };
      shader.vertexShader = 'attribute float teamMask;\nvarying float vTeam;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vTeam = teamMask;');
      shader.fragmentShader = 'uniform vec3 uTeam;\nvarying float vTeam;\n' + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb = mix(diffuseColor.rgb, uTeam * (0.35 + 1.3 * lum), vTeam);`);
    };
    mat.customProgramCacheKey = () => 'vanguard-portrait';
    const mesh = new THREE.SkinnedMesh(model.geometry, mat);
    mesh.bind(model.skeleton, new THREE.Matrix4());
    mesh.frustumCulled = false;
    mesh.rotation.y = 0.55;
    model.samplePose('idle', 0.4, new Float32Array(model.boneCount * 16)); // poses the shared skeleton the mesh is bound to
    scene.add(mesh);
    camera.position.set(0, 1.25, 5.4);
    camera.lookAt(0, 1.0, 0);
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(rt, 0, 0, SIZE, SIZE, pixels);
    const img = g.createImageData(SIZE, SIZE);
    for (let y = 0; y < SIZE; y++) img.data.set(pixels.subarray((SIZE - 1 - y) * SIZE * 4, (SIZE - y) * SIZE * 4), y * SIZE * 4);
    g.putImageData(img, 0, 0);
    out[id] = canvas.toDataURL('image/png');
    scene.remove(mesh);
    mat.dispose();
  }
  renderer.setRenderTarget(prevTarget);
  renderer.setClearAlpha(prevClear);
  rt.dispose();
  return out;
}

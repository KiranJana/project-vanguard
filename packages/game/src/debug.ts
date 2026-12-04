import type * as THREE from 'three';

export interface DebugHook {
  rendererInfo(): string;
  memory(): { geometries: number; textures: number };
  [extra: string]: unknown;
}

declare global {
  interface Window { __vanguard?: DebugHook }
}

export const debugEnabled = (): boolean =>
  import.meta.env.DEV || new URLSearchParams(window.location.search).has('debug');

/** Reads the real GPU name (UNMASKED_RENDERER_WEBGL) so tests can reject software rendering. */
export function rendererName(renderer: THREE.WebGLRenderer): string {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
}

export function installDebugHook(renderer: THREE.WebGLRenderer, extra: Record<string, unknown> = {}): void {
  if (!debugEnabled()) return;
  window.__vanguard = {
    rendererInfo: () => rendererName(renderer),
    memory: () => ({ geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }),
    ...window.__vanguard,
    ...extra,
  };
}

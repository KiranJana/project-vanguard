import type * as THREE from 'three';
import { LANE_WORLD_LENGTH } from './scene';

const ELEVATION = Math.atan2(22, 30); // ~36°, the war-table angle
const MIN_DIST = 10, MAX_DIST = 60, MAX_PAN = LANE_WORLD_LENGTH / 2;

/** Angled war-table camera: wheel zooms, left-drag pans along the lane (clamped to the lane). */
export class CameraRig {
  distance = 36;
  targetX = 0;
  private dragX: number | null = null;
  private readonly ac = new AbortController();

  constructor(private readonly camera: THREE.PerspectiveCamera, dom: HTMLElement) {
    const opts = { signal: this.ac.signal };
    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.distance = clamp(this.distance * Math.exp(e.deltaY * 0.001), MIN_DIST, MAX_DIST);
      this.apply();
    }, { ...opts, passive: false });
    dom.addEventListener('pointerdown', (e) => { if (e.button === 0) this.dragX = e.clientX; }, opts);
    window.addEventListener('pointerup', () => { this.dragX = null; }, opts);
    window.addEventListener('pointermove', (e) => {
      if (this.dragX === null) return;
      const worldPerPx = (this.distance * 1.2) / Math.max(1, dom.clientWidth);
      this.targetX = clamp(this.targetX - (e.clientX - this.dragX) * worldPerPx, -MAX_PAN, MAX_PAN);
      this.dragX = e.clientX;
      this.apply();
    }, opts);
    this.apply();
  }

  apply(): void {
    this.camera.position.set(this.targetX, Math.sin(ELEVATION) * this.distance, Math.cos(ELEVATION) * this.distance);
    this.camera.lookAt(this.targetX, 0, 0);
  }

  reset(): void { this.distance = 36; this.targetX = 0; this.apply(); }
  dispose(): void { this.ac.abort(); }
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

import * as THREE from 'three';
import type { Rules } from '@vanguard/sim';
import { SIM_TO_WORLD } from './coords';

/** Extra world units the full view frames beyond each end of the lane (the castles behind the gates). */
const FIT_MARGIN = 18;
const MIN_HALF_WIDTH = 9;
const VFOV = 30;
const EL_NEAR = 34 * (Math.PI / 180); // zoomed in: a clear look down into the ranks
const EL_FAR = 45 * (Math.PI / 180);  // zoomed out: high enough that the whole field depth reads as open ground
const FOCUS_Z = 5;                    // look in front of centre so the field clears the top HUD and the card bar
const FOCUS_Y = 1.2;
/** Following the front never frames wider than this, so a battle opens on the clash, not the whole map. */
const FOLLOW_ZOOM = 0.7;
const PAN_KEYS_SPEED = 0.9;           // view-widths per second

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const damp = (cur: number, tgt: number, rate: number, dt: number) => cur + (tgt - cur) * (1 - Math.exp(-rate * dt));

/**
 * Side-on battle-line camera. Zoom 1 = the whole battlefield fits the screen width (recomputed on resize);
 * zoom 0 = close on a clash. Wheel zooms toward the cursor, drag / A-D / arrows pan, F follows the front,
 * Home resets. All motion is damped; shake is skipped when the OS asks for reduced motion.
 */
export class CameraRig {
  zoom = 1;
  targetX = 0;
  following = false;
  /** Whether hotkeys drive the camera (the UI turns it off outside a battle and while the pause menu is open). */
  inputEnabled: () => boolean = () => true;
  private _curZoom = 1;
  private _curX = 0;
  private frontX = 0;
  private dragX: number | null = null;
  private dragMoved = 0;
  private shakeAmt = 0;
  private readonly keys = new Set<string>();
  private readonly ac = new AbortController();
  private readonly reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  /** The damped zoom and centre actually on screen (targets are `zoom` / `targetX`). They keep easing while paused. */
  get curZoom(): number { return this._curZoom; }
  get curX(): number { return this._curX; }

  /** Half-width (world units) of the full view: the whole lane plus the castles. */
  readonly fitHalfWidth: number;

  constructor(private readonly camera: THREE.PerspectiveCamera, private readonly dom: HTMLElement, rules: Rules) {
    this.fitHalfWidth = (rules.laneLength * SIM_TO_WORLD) / 2 + FIT_MARGIN;
    camera.fov = VFOV;
    camera.far = 600;
    camera.updateProjectionMatrix();
    const opts = { signal: this.ac.signal };
    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      // Normalise to pixels: Firefox and some mice report lines (deltaMode 1) or pages (2).
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1);
      const ndcX = (e.offsetX / Math.max(1, dom.clientWidth)) * 2 - 1;
      const before = this.halfWidth(this.zoom);
      const wx = this.targetX + ndcX * before;
      this.zoom = clamp(this.zoom + dy * 0.0012, 0, 1); // wheel up (deltaY < 0) zooms in
      this.targetX = this.clampX(wx - ndcX * this.halfWidth(this.zoom), this.zoom);
      if (this.zoom < 1) this.following = false;
    }, { ...opts, passive: false });
    dom.addEventListener('pointerdown', (e) => { if (e.button === 0) { this.dragX = e.clientX; this.dragMoved = 0; } }, opts);
    window.addEventListener('pointerup', () => { this.dragX = null; }, opts);
    window.addEventListener('pointermove', (e) => {
      if (this.dragX === null) return;
      const dx = e.clientX - this.dragX;
      this.dragMoved += Math.abs(dx);
      const worldPerPx = (2 * this.halfWidth(this._curZoom)) / Math.max(1, dom.clientWidth);
      this.targetX = this.clampX(this.targetX - dx * worldPerPx, this.zoom);
      this._curX = this.clampX(this._curX - dx * worldPerPx, this._curZoom);
      if (this.dragMoved > 4) this.following = false;
      this.dragX = e.clientX;
    }, opts);
    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || !this.inputEnabled()) return;
      if (e.repeat && !['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) return;
      if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(e.code)) { this.keys.add(e.code); this.following = false; }
      else if (e.code === 'KeyF') this.following = !this.following;
      else if (e.code === 'Home') this.reset(false);
    }, opts);
    window.addEventListener('keyup', (e) => this.keys.delete(e.code), opts);
    window.addEventListener('blur', () => this.keys.clear(), opts);
    this.apply();
  }

  /** Visible half-width at the focus for a zoom level, on an exponential scale so each wheel notch feels the same. */
  halfWidth(zoom: number): number { return MIN_HALF_WIDTH * Math.pow(this.fitHalfWidth / MIN_HALF_WIDTH, zoom); }
  private clampX(x: number, zoom: number): number { const m = Math.max(0, this.fitHalfWidth - this.halfWidth(zoom)); return clamp(x, -m, m); }

  /** World x of the front line (midpoint between the two armies' leading units); used while following. */
  setFront(x: number): void { this.frontX = x; }
  /** Centre the view on a world x (minimap click). */
  jumpTo(x: number): void { this.following = false; if (this.zoom > 0.75) this.zoom = 0.55; this.targetX = this.clampX(x, this.zoom); }
  shake(amount: number): void { if (!this.reducedMotion) this.shakeAmt = Math.min(0.6, this.shakeAmt + amount); }

  update(dt: number): void {
    const pan = (this.keys.has('ArrowRight') || this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('ArrowLeft') || this.keys.has('KeyA') ? 1 : 0);
    if (pan) this.targetX = this.clampX(this.targetX + pan * PAN_KEYS_SPEED * 2 * this.halfWidth(this.zoom) * dt, this.zoom);
    if (this.following) {
      if (this.zoom > FOLLOW_ZOOM) this.zoom = FOLLOW_ZOOM;
      this.targetX = this.clampX(this.frontX, this.zoom);
    }
    this._curZoom = damp(this._curZoom, this.zoom, 8, dt);
    this._curX = this.clampX(damp(this._curX, this.targetX, this.following ? 2.5 : 10, dt), this._curZoom);
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2.5);
    this.apply();
  }

  apply(): void {
    const cam = this.camera;
    const hw = this.halfWidth(this._curZoom);
    const tanV = Math.tan((cam.fov * Math.PI) / 360);
    const dist = hw / (tanV * Math.max(0.5, cam.aspect));
    const el = EL_NEAR + (EL_FAR - EL_NEAR) * this._curZoom;
    const s = this.shakeAmt * this.shakeAmt;
    const jx = s ? (Math.random() - 0.5) * s : 0, jy = s ? (Math.random() - 0.5) * s : 0;
    cam.position.set(this._curX + jx, FOCUS_Y + Math.sin(el) * dist + jy, FOCUS_Z + Math.cos(el) * dist);
    cam.lookAt(this._curX + jx, FOCUS_Y + jy, FOCUS_Z);
  }

  /** Full view. `snap` skips the damping (new battle). */
  reset(snap = true): void {
    this.zoom = 1; this.targetX = 0; this.following = false;
    if (snap) { this._curZoom = 1; this._curX = 0; }
    this.apply();
  }

  dispose(): void { this.ac.abort(); }
}

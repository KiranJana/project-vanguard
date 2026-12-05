import { AI_PRESETS, type BattleState, type Command, type Content, type Difficulty, type SimEvent } from '@vanguard/sim';
import type { Visuals } from '@vanguard/content';
import { createScene, type SceneHandle } from './render/scene';
import { CameraRig } from './render/camera';
import { worldX } from './render/coords';
import type { UnitAssets } from './render/kaykit';
import { BattleView } from './render/view';
import { Battle, type Speed } from './loop';

/** Sim x of the front line: midway between the two armies' leading units (or the lone army's lead). */
export function frontLine(state: BattleState, laneLength: number): number {
  let a = -Infinity, b = Infinity;
  for (const u of state.units) { if (u.side === 0) a = Math.max(a, u.x); else b = Math.min(b, u.x); }
  if (a === -Infinity && b === Infinity) return laneLength / 2;
  if (a === -Infinity) return b;
  if (b === Infinity) return a;
  return (a + b) / 2;
}

export const MAX_PIXEL_RATIO = 1.5;

export interface GameListener {
  /** Called once per frame after the sim advanced (the HUD throttles itself). */
  frame?(battle: Battle, events: readonly SimEvent[]): void;
  /** The tab was hidden and the battle auto-paused. */
  autoPaused?(): void;
}

/** The app shell around one canvas: renderer, camera, the current Battle + BattleView, and the rAF loop. */
export class Game {
  readonly gfx: SceneHandle;
  readonly rig: CameraRig;
  battle: Battle | null = null;
  readonly view: BattleView;
  difficulty: Difficulty = 'normal';
  /** True while the menu's attract-mode battle (AI vs AI) runs behind the menu. */
  demo = false;
  listener: GameListener = {};
  private last = 0;
  private time = 0;
  private readonly ac = new AbortController();

  constructor(private readonly canvas: HTMLCanvasElement, readonly content: Content, readonly visuals: Visuals, readonly assets: UnitAssets) {
    this.gfx = createScene(canvas, content.rules);
    this.rig = new CameraRig(this.gfx.camera, canvas, content.rules);
    this.view = new BattleView(this.gfx.scene, content, visuals, assets, this.gfx.castles);
    this.resize();
    const opts = { signal: this.ac.signal };
    window.addEventListener('resize', () => this.resize(), opts);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.battle && !this.demo && !this.battle.paused && this.battle.state.winner === null) {
        this.battle.paused = true;
        this.listener.autoPaused?.();
      }
    }, opts);
    requestAnimationFrame(this.frame);
  }

  start(difficulty: Difficulty, seed = (Math.random() * 0x7fffffff) | 0): Battle {
    this.stop();
    this.difficulty = difficulty;
    this.battle = new Battle(this.content, seed, AI_PRESETS[difficulty]);
    this.view.reset();
    this.demo = false;
    this.rig.reset();
    this.rig.following = true; // glide in from the full view to the front line
    return this.battle;
  }

  /** AI vs AI battle at 2x behind the main menu; restarts itself when it ends. */
  startDemo(): void {
    this.stop();
    this.battle = new Battle(this.content, (Math.random() * 0x7fffffff) | 0, AI_PRESETS.normal, AI_PRESETS.hard);
    this.battle.speed = 2;
    this.view.reset();
    this.demo = true;
    this.rig.reset();
    this.rig.following = true;
  }

  stop(): void {
    this.battle?.dispose();
    this.view.reset();
    this.battle = null;
    this.demo = false;
  }

  dispatch(cmd: Command): void { this.battle?.dispatch(cmd); }
  setSpeed(speed: Speed): void { if (this.battle) this.battle.speed = speed; }
  get state(): BattleState | null { return this.battle?.state ?? null; }
  get pixelRatio(): number { return this.gfx.renderer.getPixelRatio(); }

  resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.gfx.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.gfx.renderer.setSize(w, h, false);
    this.gfx.camera.aspect = w / Math.max(1, h);
    this.gfx.camera.updateProjectionMatrix();
  }

  private readonly frame = (now: number): void => {
    if (this.ac.signal.aborted) return;
    const dtMs = this.last ? Math.min(250, now - this.last) : 0;
    this.last = now;
    const dt = dtMs / 1000;
    this.time += dt;
    this.gfx.time.value = this.time;
    if (this.battle) {
      const events = this.battle.update(dtMs);
      if (events.length) this.view.onEvents(events, this.battle.state);
      const animDt = this.battle.paused || this.battle.state.winner !== null ? 0 : dt * this.battle.speed;
      this.view.render(this.battle.state, this.battle.alpha, animDt, dt, this.gfx.camera);
      this.rig.setFront(worldX(frontLine(this.battle.state, this.content.rules.laneLength), this.content.rules.laneLength));
      if (this.view.fx.shake > 0) { this.rig.shake(this.view.fx.shake); this.view.fx.shake = 0; }
      if (this.demo) {
        if (this.battle.state.winner !== null) this.startDemo();
      } else this.listener.frame?.(this.battle, events);
    }
    this.rig.update(dt);
    this.gfx.renderer.render(this.gfx.scene, this.gfx.camera);
    requestAnimationFrame(this.frame);
  };

  dispose(): void {
    this.ac.abort();
    this.stop();
    this.view.dispose();
    this.rig.dispose();
    this.gfx.dispose();
  }
}

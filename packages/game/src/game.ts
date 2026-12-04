import { AI_PRESETS, type BattleState, type Command, type Content, type Difficulty, type SimEvent } from '@vanguard/sim';
import { createScene, type SceneHandle } from './render/scene';
import { CameraRig } from './render/camera';
import { BattleView } from './render/view';
import { Battle, type Speed } from './loop';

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
  view: BattleView | null = null;
  difficulty: Difficulty = 'normal';
  /** True while the menu's attract-mode battle (AI vs AI) runs behind the menu. */
  demo = false;
  listener: GameListener = {};
  private last = 0;
  private time = 0;
  private readonly ac = new AbortController();

  constructor(private readonly canvas: HTMLCanvasElement, readonly content: Content) {
    this.gfx = createScene(canvas);
    this.rig = new CameraRig(this.gfx.camera, canvas);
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
    this.view = new BattleView(this.gfx.scene, this.content);
    this.demo = false;
    this.rig.reset();
    return this.battle;
  }

  /** AI vs AI battle at 2x behind the main menu; restarts itself when it ends. */
  startDemo(): void {
    this.stop();
    this.battle = new Battle(this.content, (Math.random() * 0x7fffffff) | 0, AI_PRESETS.normal, AI_PRESETS.hard);
    this.battle.speed = 2;
    this.view = new BattleView(this.gfx.scene, this.content);
    this.demo = true;
    this.rig.reset();
  }

  stop(): void {
    this.view?.dispose();
    this.battle?.dispose();
    this.view = null;
    this.battle = null;
    this.demo = false;
  }

  dispatch(cmd: Command): SimEvent | null { return this.battle?.dispatch(cmd) ?? null; }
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
    this.time += dtMs / 1000;
    if (this.battle && this.view) {
      const events = this.battle.update(dtMs);
      if (events.length) this.view.onEvents(events, this.battle.state);
      this.view.render(this.battle.state, this.battle.alpha, this.battle.paused ? 0 : dtMs / 1000, this.time);
      if (this.demo) {
        this.rig.targetX = Math.sin(this.time * 0.05) * 12;
        this.rig.apply();
        if (this.battle.state.winner !== null) this.startDemo();
      } else this.listener.frame?.(this.battle, events);
    }
    this.gfx.renderer.render(this.gfx.scene, this.gfx.camera);
    requestAnimationFrame(this.frame);
  };

  dispose(): void {
    this.ac.abort();
    this.stop();
    this.rig.dispose();
    this.gfx.dispose();
  }
}

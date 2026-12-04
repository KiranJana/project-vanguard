import type * as THREE from 'three';
import type { Visuals } from '@vanguard/content';
import type { BattleState, Content, SimEvent } from '@vanguard/sim';
import type { Castle } from './world/castle';
import type { UnitAssets } from './kaykit';
import { UnitRenderer } from './units';
import { Effects } from './fx/effects';

/**
 * The battle's 3D projection: animated armies plus effects. Created once per Game and reset between battles,
 * so its GPU buffers are allocated a single time (no growth across rematches).
 */
export class BattleView {
  readonly units: UnitRenderer;
  readonly fx: Effects;

  constructor(scene: THREE.Scene, content: Content, visuals: Visuals, assets: UnitAssets, castles: [Castle, Castle]) {
    this.units = new UnitRenderer(scene, content, assets);
    this.fx = new Effects(scene, content, visuals, castles);
  }

  reset(): void { this.units.reset(); this.fx.reset(); }

  onEvents(events: readonly SimEvent[], state: BattleState): void {
    this.units.onEvents(events, state);
    this.fx.onEvents(events, state);
  }

  /** `animDt` follows battle speed (0 while paused); `realDt` is wall-clock (UI-ish effects keep moving). */
  render(state: BattleState, alpha: number, animDt: number, realDt: number, camera: THREE.Camera): void {
    this.units.update(state, alpha, animDt);
    this.fx.update(state, alpha, animDt, realDt, camera);
  }

  get drawnUnits(): number { return this.units.drawn; }

  dispose(): void { this.units.dispose(); this.fx.dispose(); }
}

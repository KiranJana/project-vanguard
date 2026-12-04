import * as THREE from 'three';
import type { BattleState, Content, SimEvent } from '@vanguard/sim';
import { UnitRenderer } from './units';
import { ProjectileRenderer } from './projectiles';

/** Owns every GPU resource of one battle (the Battle class is sim-only). Dispose on rematch / main menu. */
export class BattleView {
  readonly units: UnitRenderer;
  readonly projectiles: ProjectileRenderer;
  private readonly baseFlash = [0, 0];
  private readonly baseMats: (THREE.MeshStandardMaterial | undefined)[];

  constructor(private readonly scene: THREE.Scene, content: Content) {
    this.units = new UnitRenderer(scene, content);
    this.projectiles = new ProjectileRenderer(scene, content);
    this.baseMats = [0, 1].map((s) => (scene.getObjectByName(`base-${s}`) as THREE.Mesh | undefined)?.material as THREE.MeshStandardMaterial | undefined);
  }

  onEvents(events: readonly SimEvent[], state: BattleState): void {
    this.units.onEvents(events, state);
    this.projectiles.onEvents(events, state);
    for (const e of events) if (e.type === 'baseHit') this.baseFlash[e.side] = 0.15;
  }

  render(state: BattleState, alpha: number, dtSec: number, timeSec: number): void {
    this.units.update(state, alpha, dtSec, timeSec);
    this.projectiles.update(state, alpha, dtSec);
    for (const s of [0, 1] as const) {
      const mat = this.baseMats[s];
      if (!mat) continue;
      this.baseFlash[s] = Math.max(0, this.baseFlash[s]! - dtSec);
      mat.emissive.setRGB(this.baseFlash[s]! * 5, this.baseFlash[s]! * 2, 0);
    }
  }

  get drawnUnits(): number { return this.units.drawn; }

  dispose(): void {
    this.units.dispose();
    this.projectiles.dispose();
    for (const m of this.baseMats) m?.emissive.setRGB(0, 0, 0);
    void this.scene;
  }
}

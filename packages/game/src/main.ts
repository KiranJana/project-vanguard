import { loadContent } from '@vanguard/content';
import type { Command, Difficulty, Side } from '@vanguard/sim';
import { Game } from './game';
import { installDebugHook } from './debug';
import type { Speed } from './loop';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const game = new Game(canvas, loadContent());

installDebugHook(game.gfx.renderer, {
  state: () => game.state,
  dispatch: (cmd: Command) => game.dispatch(cmd),
  setSpeed: (n: Speed) => game.setSpeed(n),
  forceBaseHp: (side: Side, hp: number) => game.battle?.debugSetBaseHp(side, hp),
  paused: () => game.battle?.paused ?? false,
  pixelRatio: () => game.pixelRatio,
  cameraAspect: () => game.gfx.camera.aspect,
  drawnUnits: () => game.view?.drawnUnits ?? 0,
  game,
});

const params = new URLSearchParams(window.location.search);
const auto = params.get('autostart') as Difficulty | null;
if (auto === 'easy' || auto === 'normal' || auto === 'hard') {
  const seed = params.has('seed') ? Number(params.get('seed')) : undefined;
  game.start(auto, seed);
}

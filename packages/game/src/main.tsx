import { loadContent, loadVisuals } from '@vanguard/content';
import type { Command, Difficulty, Side } from '@vanguard/sim';
import { Game } from './game';
import { installDebugHook } from './debug';
import type { Speed } from './loop';
import { createActions, useGame } from './ui/store';
import { mountUi } from './ui/App';
import { loadUnitAssets } from './render/kaykit';
import { renderPortraits } from './render/portraits';

const content = loadContent();
const visuals = loadVisuals(content.faction.roster);
const canvas = document.getElementById('game') as HTMLCanvasElement;
const assets = await loadUnitAssets(visuals, import.meta.env.BASE_URL);
const game = new Game(canvas, content, visuals, assets);
const portraits = renderPortraits(game.gfx.renderer, assets);
const params = new URLSearchParams(window.location.search);
const actions = createActions(game, { demo: !params.has('nodemo') });
mountUi(document.getElementById('ui')!, content, actions, portraits);
document.getElementById('boot')?.remove();

installDebugHook(game.gfx.renderer, {
  state: () => (game.demo ? null : game.state),
  dispatch: (cmd: Command) => game.dispatch(cmd),
  setSpeed: (n: Speed) => game.setSpeed(n),
  forceBaseHp: (side: Side, hp: number) => game.battle?.debugSetBaseHp(side, hp),
  paused: () => game.battle?.paused ?? false,
  pixelRatio: () => game.pixelRatio,
  cameraAspect: () => game.gfx.camera.aspect,
  drawnUnits: () => game.view.drawnUnits,
  camera: () => ({ zoom: game.rig.zoom, x: game.rig.targetX, following: game.rig.following }),
  screen: () => useGame.getState().screen,
  game,
});

const auto = params.get('autostart') as Difficulty | null;
if (auto === 'easy' || auto === 'normal' || auto === 'hard') {
  actions.start(auto, params.has('seed') ? Number(params.get('seed')) : undefined);
} else if (!params.has('nodemo')) {
  game.startDemo();
}

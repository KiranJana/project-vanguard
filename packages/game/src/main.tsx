import { loadContent } from '@vanguard/content';
import type { Command, Difficulty, Side } from '@vanguard/sim';
import { Game } from './game';
import { installDebugHook } from './debug';
import type { Speed } from './loop';
import { createActions, useGame } from './ui/store';
import { mountUi } from './ui/App';

const content = loadContent();
const canvas = document.getElementById('game') as HTMLCanvasElement;
const game = new Game(canvas, content);
const params = new URLSearchParams(window.location.search);
const actions = createActions(game, { demo: !params.has('nodemo') });
mountUi(document.getElementById('ui')!, content, actions);

installDebugHook(game.gfx.renderer, {
  state: () => (game.demo ? null : game.state),
  dispatch: (cmd: Command) => game.dispatch(cmd),
  setSpeed: (n: Speed) => game.setSpeed(n),
  forceBaseHp: (side: Side, hp: number) => game.battle?.debugSetBaseHp(side, hp),
  paused: () => game.battle?.paused ?? false,
  pixelRatio: () => game.pixelRatio,
  cameraAspect: () => game.gfx.camera.aspect,
  drawnUnits: () => game.view?.drawnUnits ?? 0,
  screen: () => useGame.getState().screen,
  game,
});

const auto = params.get('autostart') as Difficulty | null;
if (auto === 'easy' || auto === 'normal' || auto === 'hard') {
  actions.start(auto, params.has('seed') ? Number(params.get('seed')) : undefined);
} else if (!params.has('nodemo')) {
  game.startDemo();
}

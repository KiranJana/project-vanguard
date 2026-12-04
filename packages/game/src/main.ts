import { createScene } from './render/scene';
import { installDebugHook } from './debug';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const { renderer, scene, camera } = createScene(canvas);
installDebugHook(renderer);

function frame(): void {
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

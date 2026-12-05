import { createRoot } from 'react-dom/client';
import type { Content, Stance } from '@vanguard/sim';
import '@fontsource/cinzel/700.css';
import '@fontsource/alegreya-sans/500.css';
import '@fontsource/alegreya-sans/800.css';
import './hud.css';
import { useGame, type Actions } from './store';
import { Menu } from './Menu';
import { Hud } from './Hud';
import { GameOver } from './GameOver';

const STANCE_KEYS: Record<string, Stance | undefined> = { KeyQ: 'advance', KeyW: 'hold', KeyE: 'fallback' };

/** Registered synchronously at mount (not in an effect) so keys work the moment a battle starts. Returns the teardown. */
function installHotkeys(content: Content, actions: Actions): () => void {
  const byKey = new Map(content.faction.roster.map((id) => [`Digit${content.units[id]!.hotkey}`, id]));
  const onKey = (e: KeyboardEvent) => {
    const { screen, pauseMenu } = useGame.getState();
    if (screen !== 'battle' || e.repeat || e.metaKey || e.ctrlKey) return;
    if (e.altKey) { // Alt+digit toggles auto-recruit; matched by e.code because macOS Option changes e.key
      const unit = !pauseMenu && byKey.get(e.code);
      if (unit) { actions.toggleAutoRecruit(unit); e.preventDefault(); }
      return;
    }
    if (e.code === 'Escape') { actions.openPauseMenu(!pauseMenu); e.preventDefault(); return; }
    if (pauseMenu) return;
    const unit = byKey.get(e.code);
    if (unit) { (e.shiftKey ? actions.dequeue : actions.queue)(unit); e.preventDefault(); }
    else if (STANCE_KEYS[e.code]) { actions.stance(STANCE_KEYS[e.code]!); e.preventDefault(); }
    else if (e.code === 'Space') { actions.togglePause(); e.preventDefault(); }
    else if (e.code === 'Equal' || e.code === 'NumpadAdd') actions.changeSpeed(1);
    else if (e.code === 'Minus' || e.code === 'NumpadSubtract') actions.changeSpeed(-1);
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}

function App({ content, actions, portraits }: { content: Content; actions: Actions; portraits: Record<string, string> }) {
  const screen = useGame((s) => s.screen);
  return (
    <>
      {screen === 'menu' && <Menu actions={actions} />}
      {screen !== 'menu' && <Hud content={content} actions={actions} portraits={portraits} />}
      {screen === 'over' && <GameOver actions={actions} />}
    </>
  );
}

export function mountUi(el: HTMLElement, content: Content, actions: Actions, portraits: Record<string, string> = {}): void {
  const teardown = installHotkeys(content, actions);
  import.meta.hot?.dispose(teardown); // a hot reload must not stack a second set of key handlers
  createRoot(el).render(<App content={content} actions={actions} portraits={portraits} />);
}

import { useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import type { Content } from '@vanguard/sim';
import '@fontsource/cinzel/700.css';
import '@fontsource/alegreya-sans/500.css';
import '@fontsource/alegreya-sans/800.css';
import './hud.css';
import { useGame, type Actions } from './store';
import { Menu } from './Menu';
import { Hud } from './Hud';
import { GameOver } from './GameOver';

function useHotkeys(content: Content, actions: Actions) {
  useEffect(() => {
    const byKey = new Map(content.faction.roster.map((id) => [`Digit${content.units[id]!.hotkey}`, id]));
    const onKey = (e: KeyboardEvent) => {
      const { screen, pauseMenu } = useGame.getState();
      if (screen !== 'battle' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Escape') { actions.openPauseMenu(!pauseMenu); e.preventDefault(); return; }
      if (pauseMenu) return;
      const unit = byKey.get(e.code);
      if (unit) { (e.shiftKey ? actions.dequeue : actions.queue)(unit); e.preventDefault(); }
      else if (e.code === 'Space') { actions.togglePause(); e.preventDefault(); }
      else if (e.code === 'Equal' || e.code === 'NumpadAdd') actions.changeSpeed(1);
      else if (e.code === 'Minus' || e.code === 'NumpadSubtract') actions.changeSpeed(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [content, actions]);
}

function App({ content, actions }: { content: Content; actions: Actions }) {
  const screen = useGame((s) => s.screen);
  useHotkeys(content, actions);
  return (
    <>
      {screen === 'menu' && <Menu actions={actions} />}
      {screen !== 'menu' && <Hud content={content} actions={actions} />}
      {screen === 'over' && <GameOver actions={actions} />}
    </>
  );
}

export function mountUi(el: HTMLElement, content: Content, actions: Actions): void {
  createRoot(el).render(<App content={content} actions={actions} />);
}

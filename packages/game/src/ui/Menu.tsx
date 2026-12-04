import type { Difficulty } from '@vanguard/sim';
import type { Actions } from './store';

const isElectron = typeof navigator !== 'undefined' && navigator.userAgent.includes('Electron');
const LEVELS: { id: Difficulty; label: string; blurb: string }[] = [
  { id: 'easy', label: 'Easy', blurb: 'A raw recruit who buys at random' },
  { id: 'normal', label: 'Normal', blurb: 'Scouts your army and counters it' },
  { id: 'hard', label: 'Hard', blurb: 'Counters fast, wastes nothing' },
];

export function Menu({ actions }: { actions: Actions }) {
  return (
    <div className="screen menu panel-root">
      <div className="menu-card panel">
        <h1 className="title">VANGUARD</h1>
        <p className="subtitle">Hold the lane. Break their gate.</p>
        <h2>Skirmish</h2>
        <div className="levels">
          {LEVELS.map((l) => (
            <button key={l.id} className="btn big" onClick={() => actions.start(l.id)} title={l.blurb}>
              {l.label}
              <small>{l.blurb}</small>
            </button>
          ))}
        </div>
        {isElectron && <button className="btn ghost" onClick={() => window.close()}>Quit</button>}
        <p className="hint">Keys 1–0 recruit · Shift+key refunds · Space pause · +/− speed · Esc menu</p>
      </div>
    </div>
  );
}

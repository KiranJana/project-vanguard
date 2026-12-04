import { useGame, type Actions } from './store';

export function GameOver({ actions }: { actions: Actions }) {
  const result = useGame((s) => s.result);
  if (!result) return null;
  const title = result.winner === 'draw' ? 'Draw' : result.winner === 0 ? 'Victory' : 'Defeat';
  return (
    <div className="screen dim panel-root">
      <div className={`menu-card panel over ${title.toLowerCase()}`}>
        <h1 className="title">{title}</h1>
        {result.surrendered && <p className="subtitle">You yielded the field.</p>}
        <div className="summary">
          <div><b>{result.minutes}</b><span>minutes</span></div>
          <div><b>{result.fielded}</b><span>units fielded</span></div>
          <div><b>{result.kills}</b><span>enemies slain</span></div>
        </div>
        <button className="btn big" onClick={() => actions.rematch()}>Rematch</button>
        <button className="btn ghost" onClick={() => actions.mainMenu()}>Main menu</button>
      </div>
    </div>
  );
}

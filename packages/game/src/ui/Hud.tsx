import type { Content, UnitDef } from '@vanguard/sim';
import { useGame, type Actions, type HudSnapshot } from './store';

function dps(d: UnitDef, armor: 'light' | 'armored'): number {
  return (armor === 'light' ? d.dmgVsLight : d.dmgVsArmored) / (d.cooldownTicks / 30);
}

function BaseBar({ hp, max, side }: { hp: number; max: number; side: 0 | 1 }) {
  const pct = Math.max(0, Math.min(100, (hp / max) * 100));
  return (
    <div className={`basebar side-${side}`} data-testid={`base-${side}`}>
      <span className="basebar-label">{side === 0 ? 'Your gate' : 'Enemy gate'}</span>
      <div className="basebar-track"><div className="basebar-fill" style={{ width: `${pct}%` }} /></div>
      <span className="basebar-num">{hp}</span>
    </div>
  );
}

function TopBar({ hud, actions }: { hud: HudSnapshot; actions: Actions }) {
  return (
    <div className="topbar panel">
      <BaseBar hp={hud.baseHp[0]} max={hud.baseMax} side={0} />
      <div className="stats">
        <div className="stat gold" data-testid="gold"><b>{hud.gold}</b><span>gold</span></div>
        <div className="stat"><b>+{hud.income.toFixed(1)}</b><span>per sec</span></div>
        <div className="stat" data-testid="supply"><b>{hud.supplyUsed}/{hud.supplyCap}</b><span>supply</span></div>
        <div className={`stat clock ${hud.secondsLeft <= 60 ? 'late' : ''}`} data-testid="clock"><b>{Math.floor(hud.secondsLeft / 60)}:{String(hud.secondsLeft % 60).padStart(2, '0')}</b><span>time left</span></div>
        <div className={`stat wave ${hud.waveSeconds <= 3 ? 'soon' : ''}`} data-testid="wave"><b>{hud.waveSeconds}s</b><span>next wave</span></div>
        <div className="stat army"><b><i className="c0">{hud.army[0]}</i> : <i className="c1">{hud.army[1]}</i></b><span>on field</span></div>
        <div className="speed">
          <button className="btn tiny" onClick={() => actions.changeSpeed(-1)} aria-label="Slower">−</button>
          <button className="btn tiny" onClick={() => actions.togglePause()} data-testid="pause">{hud.paused ? '▶' : '❚❚'}</button>
          <span className="speed-val">{hud.speed}x</span>
          <button className="btn tiny" onClick={() => actions.changeSpeed(1)} aria-label="Faster">+</button>
        </div>
      </div>
      <BaseBar hp={hud.baseHp[1]} max={hud.baseMax} side={1} />
    </div>
  );
}

function Card({ def, hud, actions, maxDps, shakeId }: { def: UnitDef; hud: HudSnapshot; actions: Actions; maxDps: number; shakeId: number | null }) {
  const queued = hud.queue[def.id] ?? 0;
  const disabled = hud.gold < def.cost || hud.supplyUsed + def.supply > hud.supplyCap;
  return (
    <button
      key={shakeId ?? 'card'}
      className={`card ${disabled ? 'disabled' : ''} ${shakeId !== null ? 'shake' : ''}`}
      data-testid={`card-${def.id}`}
      aria-disabled={disabled}
      onClick={() => actions.queue(def.id)}
      onContextMenu={(e) => { e.preventDefault(); actions.dequeue(def.id); }}
      title={`${def.name} — ${def.role}. Left-click recruit, right-click refund.`}
      style={{ ['--unit' as string]: def.color }}
    >
      <span className="card-key">{def.hotkey}</span>
      {queued > 0 && <span className="card-queued">{queued}</span>}
      <span className={`card-armor ${def.armor}`}>{def.armor === 'light' ? 'L' : 'A'}</span>
      <span className="card-swatch" />
      <span className="card-name">{def.name}</span>
      <span className="card-cost">{def.cost}g</span>
      <span className="card-bars">
        <span className="bar l" style={{ width: `${(dps(def, 'light') / maxDps) * 100}%` }} title="vs Light" />
        <span className="bar a" style={{ width: `${(dps(def, 'armored') / maxDps) * 100}%` }} title="vs Armored" />
      </span>
    </button>
  );
}

function PauseMenu({ actions }: { actions: Actions }) {
  return (
    <div className="screen dim panel-root">
      <div className="menu-card panel small">
        <h2>Paused</h2>
        <button className="btn big" onClick={() => actions.openPauseMenu(false)}>Resume</button>
        <button className="btn" onClick={() => actions.surrender()}>Surrender</button>
        <button className="btn ghost" onClick={() => actions.mainMenu()}>Main menu</button>
      </div>
    </div>
  );
}

export function Hud({ content, actions }: { content: Content; actions: Actions }) {
  const hud = useGame((s) => s.hud);
  const pauseMenu = useGame((s) => s.pauseMenu);
  const toast = useGame((s) => s.toast);
  const shake = useGame((s) => s.shake);
  if (!hud) return null;
  const roster = content.faction.roster.map((id) => content.units[id]!);
  const maxDps = Math.max(...roster.flatMap((d) => [dps(d, 'light'), dps(d, 'armored')]));
  return (
    <>
      <TopBar hud={hud} actions={actions} />
      {hud.paused && !pauseMenu && <div className="paused-tag">PAUSED</div>}
      {toast && <div key={toast.id} className="toast">{toast.text}</div>}
      <div className="cards panel">
        {roster.map((d) => <Card key={d.id} def={d} hud={hud} actions={actions} maxDps={maxDps} shakeId={shake?.unitId === d.id ? shake.id : null} />)}
      </div>
      {pauseMenu && <PauseMenu actions={actions} />}
    </>
  );
}

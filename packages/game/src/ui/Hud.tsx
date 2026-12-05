import { useEffect, useRef } from 'react';
import type { Content, Stance, UnitDef } from '@vanguard/sim';
import { useGame, type Actions, type HudSnapshot } from './store';
import * as I from './icons';

const TEAM = ['#4a86ff', '#ff5a4d'] as const;
const STANCES: { id: Stance; label: string; key: string; Icon: typeof I.Advance; tip: string }[] = [
  { id: 'advance', label: 'Advance', key: 'Q', Icon: I.Advance, tip: 'Charge: seek out the enemy and push to their gate' },
  { id: 'hold', label: 'Hold', key: 'W', Icon: I.Hold, tip: 'Hold the line where your front stands; ranged units keep firing' },
  { id: 'fallback', label: 'Fall back', key: 'E', Icon: I.Fallback, tip: 'Retreat under your tower and regroup for a bigger push' },
];
const ENEMY_STANCE: Record<Stance, string> = { advance: 'Advancing', hold: 'Holding', fallback: 'Falling back' };

const perSec = (d: UnitDef, armor: 'light' | 'armored') => (armor === 'light' ? d.dmgVsLight : d.dmgVsArmored) / (d.cooldownTicks / 30);
function counterHint(d: UnitDef): string {
  if (d.heal > 0) return 'Heals nearby allies';
  if (d.dmgVsArmored >= d.dmgVsLight * 1.25) return 'Strong vs Armored';
  if (d.dmgVsLight >= d.dmgVsArmored * 1.25) return 'Strong vs Light';
  return 'All-rounder';
}
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function CastlePlate({ hud, side }: { hud: HudSnapshot; side: 0 | 1 }) {
  const hp = hud.baseHp[side];
  const pct = Math.max(0, Math.min(100, (hp / hud.baseMax) * 100));
  return (
    <div className={`plate panel side-${side} ${pct <= 33 ? 'low' : ''}`} data-testid={`base-${side}`}>
      <I.Shield size={30} className="plate-shield" />
      <div className="plate-body">
        <div className="plate-head">
          <span className="plate-label">{side === 0 ? 'Your gate' : 'Enemy gate'}</span>
          {side === 1 && <span className={`plate-stance s-${hud.enemyStance}`}>{ENEMY_STANCE[hud.enemyStance]}</span>}
          <span className="plate-num">{hp}</span>
        </div>
        <div className="plate-track" role="progressbar" aria-label={`${side === 0 ? 'Your' : 'Enemy'} gate health`}
          aria-valuemin={0} aria-valuemax={hud.baseMax} aria-valuenow={hp}>
          <div className="plate-fill" style={{ transform: `scaleX(${pct / 100})` }} />
        </div>
      </div>
    </div>
  );
}

/** Under the ring: manual queue, the auto-recruit projection, or both ("2 + ~7 Knight"). */
function queueLine(hud: HudSnapshot, content: Content): string {
  if (!hud.autoRecruit) return `${hud.queuedCount} queued`;
  const auto = `~${hud.autoCount} ${content.units[hud.autoRecruit]?.name ?? ''}`;
  return hud.queuedCount > 0 ? `${hud.queuedCount} + ${auto}` : auto;
}

function WaveRing({ hud, content }: { hud: HudSnapshot; content: Content }) {
  const R = 19, C = 2 * Math.PI * R;
  const frac = Math.max(0, Math.min(1, hud.waveSeconds / Math.max(1, hud.waveTotalSeconds)));
  return (
    <div className={`wave ${hud.waveSeconds <= 3 ? 'soon' : ''}`} data-testid="wave" title="Next wave: every queued unit marches out together">
      <svg width="48" height="48" viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="24" r={R} className="wave-bg" />
        <circle cx="24" cy="24" r={R} className="wave-fg" strokeDasharray={C} strokeDashoffset={C * (1 - frac)} transform="rotate(-90 24 24)" />
      </svg>
      <b>{hud.waveSeconds}s</b>
      <span className={`wave-q ${hud.autoRecruit ? 'auto' : ''}`} data-testid="wave-queue" role="status" aria-atomic="true"
        aria-label={hud.autoRecruit ? `${hud.queuedCount} queued, about ${hud.autoCount} more by auto-recruit at the horn` : undefined}>
        {hud.autoRecruit && <I.Lock size={11} />}{queueLine(hud, content)}
      </span>
    </div>
  );
}

function Plaque({ hud, content }: { hud: HudSnapshot; content: Content }) {
  return (
    <div className="plaque panel">
      <div className="stat gold" data-testid="gold" title="Gold"><I.Coin size={22} /><b>{hud.gold}</b></div>
      <div className="stat" title="Income per second"><b className="small">+{hud.income.toFixed(1)}</b><span>per sec</span></div>
      <div className={`stat ${hud.supplyUsed >= hud.supplyCap ? 'capped' : ''}`} data-testid="supply" title="Supply used / cap">
        <b className="small">{hud.supplyUsed}/{hud.supplyCap}</b><span>supply</span>
      </div>
      <WaveRing hud={hud} content={content} />
      <div className="stat army" title="Units on the field"><I.Crossed size={16} /><b className="small"><i className="c0">{hud.army[0]}</i> : <i className="c1">{hud.army[1]}</i></b></div>
      <div className={`stat clock ${hud.secondsLeft <= 60 ? 'late' : ''}`} data-testid="clock" title="Time left">
        <I.Hourglass size={16} /><b className="small">{clock(hud.secondsLeft)}</b>
      </div>
    </div>
  );
}

function Controls({ hud, actions }: { hud: HudSnapshot; actions: Actions }) {
  return (
    <div className="controls panel">
      <button className="icon-btn" onClick={() => actions.changeSpeed(-1)} aria-label="Slower" title="Slower (−)"><I.Minus /></button>
      <button className="icon-btn" onClick={() => actions.togglePause()} data-testid="pause" aria-label="Pause" aria-pressed={hud.paused} title="Pause / resume (Space)">
        {hud.paused ? <I.Play /> : <I.Pause />}
      </button>
      <span className="speed-val" aria-label={`Speed ${hud.speed}x`}>{hud.speed}x</span>
      <button className="icon-btn" onClick={() => actions.changeSpeed(1)} aria-label="Faster" title="Faster (+)"><I.Plus /></button>
    </div>
  );
}

/** Full-width tug-of-war strip: every unit as a dot, the front line, and the camera's view box. Click to look there. */
function Minimap({ hud, actions }: { hud: HudSnapshot; actions: Actions }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const pad = 14, span = w - pad * 2, X = (f: number) => pad + f * span;
    // territory tint either side of the front
    const fx = X(hud.front);
    g.fillStyle = 'rgba(74,134,255,0.16)'; g.fillRect(pad, 3, fx - pad, h - 6);
    g.fillStyle = 'rgba(255,90,77,0.16)'; g.fillRect(fx, 3, X(1) - fx, h - 6);
    // gates
    g.fillStyle = TEAM[0]; g.fillRect(2, 2, 8, h - 4);
    g.fillStyle = TEAM[1]; g.fillRect(w - 10, 2, 8, h - 4);
    // units at their real depth: the far edge of the field on top, the near edge (toward the camera) at the bottom
    for (const d of hud.dots) {
      g.fillStyle = TEAM[d.side];
      g.fillRect(X(d.x) - 1.5, h / 2 - 1.5 + d.z * (h - 10), 3, 3);
    }
    // front line
    g.fillStyle = '#f2c14e'; g.fillRect(fx - 1, 0, 2, h);
    // camera view box
    const [a, b] = hud.view;
    if (b - a < 0.98) { g.strokeStyle = 'rgba(243,234,210,0.85)'; g.lineWidth = 1.5; g.strokeRect(X(Math.max(0, a)), 1.5, X(Math.min(1, b)) - X(Math.max(0, a)), h - 3); }
  }, [hud]);
  const jump = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    actions.jumpCamera(Math.max(0, Math.min(1, (e.clientX - r.left - 14) / (r.width - 28))));
  };
  return (
    <div className="minimap panel" data-testid="minimap" title="Battle line: click to look there (F follows the front, Home resets)">
      <canvas ref={ref} onClick={jump} aria-label="Battle line minimap" role="img" />
    </div>
  );
}

function StanceBar({ hud, actions }: { hud: HudSnapshot; actions: Actions }) {
  return (
    <div className="stances" role="group" aria-label="Army orders">
      {STANCES.map(({ id, label, key, Icon, tip }) => (
        <button key={id} className={`stance s-${id} ${hud.stance === id ? 'on' : ''}`} data-testid={`stance-${id}`}
          aria-pressed={hud.stance === id} onClick={() => actions.stance(id)} title={`${tip} (${key})`}>
          <Icon />
          <span className="stance-label">{label}</span>
          <kbd>{key}</kbd>
        </button>
      ))}
    </div>
  );
}

const SHAKE: Keyframe[] = [0, -4, 4, -4, 4, 0].map((x) => ({ transform: `translateX(${x}px)` }));
const REDUCED_MOTION = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

function Card({ def, hud, actions, portrait, shakeId }: { def: UnitDef; hud: HudSnapshot; actions: Actions; portrait?: string; shakeId: number | null }) {
  const queued = hud.queue[def.id] ?? 0;
  const poor = hud.gold < def.cost;
  const full = hud.supplyUsed + def.supply > hud.supplyCap;
  const locked = hud.autoRecruit === def.id;
  const btn = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const anim = useRef<Animation | null>(null);
  // A refused recruit shakes the card. Restart the shake in place instead of remounting the button (which dropped
  // hover and focus); a newer shake cancels the one still running.
  useEffect(() => {
    if (shakeId === null || !btn.current || REDUCED_MOTION) return;
    anim.current?.cancel();
    anim.current = btn.current.animate(SHAKE, { duration: 300, easing: 'ease-out' });
  }, [shakeId]);
  /** Keeps the tooltip inside the window: shift it sideways when the card sits near an edge. */
  const clampTip = () => {
    const b = btn.current, t = tip.current;
    if (!b || !t) return;
    const r = b.getBoundingClientRect(), half = t.offsetWidth / 2, centre = r.left + r.width / 2, m = 8;
    const dx = Math.min(Math.max(0, m + half - centre), window.innerWidth - m - half - centre);
    t.style.setProperty('--tip-dx', `${dx}px`);
  };
  return (
    <div className={`card-slot ${locked ? 'locked' : ''} ${poor || full ? 'disabled' : ''}`}>
    <button
      ref={btn}
      onPointerEnter={clampTip}
      onFocus={clampTip}
      className={`card ${poor || full ? 'disabled' : ''} ${locked ? 'locked' : ''}`}
      data-testid={`card-${def.id}`}
      aria-disabled={poor || full}
      aria-label={`${def.name}, ${def.cost} gold, hotkey ${def.hotkey}${queued ? `, ${queued} queued` : ''}`}
      onClick={() => actions.queue(def.id)}
      onContextMenu={(e) => { e.preventDefault(); actions.dequeue(def.id); }}
      style={{ ['--unit' as string]: def.color }}
    >
      <span className="card-art">{portrait ? <img src={portrait} alt="" draggable={false} /> : <span className="card-swatch" />}</span>
      <span className="card-key">{def.hotkey}</span>
      <span className={`card-armor ${def.armor}`} title={def.armor === 'light' ? 'Light armor' : 'Armored'}>{def.armor === 'light' ? 'L' : 'A'}</span>
      {queued > 0 && <span className="card-queued">{queued}</span>}
      {locked && <span className="card-auto" aria-hidden="true">AUTO</span>}
      <span className="card-name">{def.name}</span>
      <span className="card-foot">
        <span className={`card-cost ${poor ? 'poor' : ''}`}>{def.cost}</span>
        <span className={`card-supply ${full ? 'full' : ''}`} title={`${def.supply} supply`}>
          {Array.from({ length: Math.min(def.supply, 6) }, (_, i) => <i key={i} />)}
        </span>
      </span>
      <span className="tip" role="tooltip" ref={tip}>
        <b>{def.name}</b> <em>{def.role}</em>
        <span className="tip-hint">{counterHint(def)}</span>
        <span className="tip-grid">
          <span>Health</span><span>{def.hp}</span>
          <span>Dmg/s vs Light</span><span>{perSec(def, 'light').toFixed(0)}</span>
          <span>Dmg/s vs Armored</span><span>{perSec(def, 'armored').toFixed(0)}</span>
          {def.heal > 0 && <><span>Heal</span><span>{def.heal}</span></>}
          <span>Range</span><span>{def.range}</span>
          <span>Speed</span><span>{def.speed}</span>
          <span>Supply</span><span>{def.supply}</span>
        </span>
        <span className="tip-keys">Click / {def.hotkey} recruit · Right-click / Shift+{def.hotkey} refund</span>
        <span className="tip-keys">Lock / Alt+{def.hotkey}: auto-recruit with all spare gold at every horn</span>
      </span>
    </button>
    <button className={`card-lock ${locked ? 'on' : ''}`} data-testid={`lock-${def.id}`} aria-pressed={locked}
      aria-label={`${locked ? 'Stop auto-recruiting' : 'Auto-recruit'} ${def.name} (Alt+${def.hotkey})`}
      title={`${locked ? 'Stop auto-recruiting' : 'Auto-recruit'} ${def.name} every wave (Alt+${def.hotkey})`}
      onClick={() => actions.toggleAutoRecruit(def.id)}>
      <I.Lock size={13} />
    </button>
    </div>
  );
}

function PauseMenu({ actions }: { actions: Actions }) {
  return (
    <div className="screen dim panel-root">
      <div className="menu-card panel small" role="dialog" aria-label="Paused">
        <h2>Paused</h2>
        <button className="btn big" onClick={() => actions.openPauseMenu(false)} autoFocus>Resume</button>
        <button className="btn" onClick={() => actions.surrender()}>Surrender</button>
        <button className="btn ghost" onClick={() => actions.mainMenu()}>Main menu</button>
      </div>
    </div>
  );
}

export function Hud({ content, actions, portraits }: { content: Content; actions: Actions; portraits: Record<string, string> }) {
  const hud = useGame((s) => s.hud);
  const pauseMenu = useGame((s) => s.pauseMenu);
  const toast = useGame((s) => s.toast);
  const shake = useGame((s) => s.shake);
  if (!hud) return null;
  const roster = content.faction.roster.map((id) => content.units[id]!);
  return (
    <>
      <div className="top-stack">
        <header className="topbar">
          <CastlePlate hud={hud} side={0} />
          <Plaque hud={hud} content={content} />
          <CastlePlate hud={hud} side={1} />
          <Controls hud={hud} actions={actions} />
        </header>
        <Minimap hud={hud} actions={actions} />
        {hud.paused && !pauseMenu && <div className="paused-tag">PAUSED</div>}
      </div>
      {toast && <div key={toast.id} className={`toast ${toast.tone ?? ''}`} role="status">{toast.text}</div>}
      <div className="command panel">
        <StanceBar hud={hud} actions={actions} />
        <div className="cards">
          {roster.map((d) => <Card key={d.id} def={d} hud={hud} actions={actions} portrait={portraits[d.id]} shakeId={shake?.unitId === d.id ? shake.id : null} />)}
        </div>
      </div>
      {pauseMenu && <PauseMenu actions={actions} />}
    </>
  );
}

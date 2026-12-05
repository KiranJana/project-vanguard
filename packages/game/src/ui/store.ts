import { create } from 'zustand';
import type { BattleState, Content, Difficulty, RejectReason, Side, SimEvent, Stance } from '@vanguard/sim';
import { frontLine, type Game } from '../game';
import { SIM_TO_WORLD, worldX } from '../render/coords';
import type { Battle, Speed } from '../loop';
import { projectedAuto } from './projection';

export interface HudSnapshot {
  gold: number; income: number; supplyUsed: number; supplyCap: number; waveSeconds: number;
  /** Length of the current wave countdown in seconds (the first wave's, then the interval), for the wave ring. */
  waveTotalSeconds: number;
  /** Auto-recruit lock (null = off) and how many it will add at the horn, counting the income still to come. */
  autoRecruit: string | null; autoCount: number;
  baseHp: [number, number]; baseMax: number; queue: Record<string, number>; speed: Speed; paused: boolean;
  army: [number, number]; secondsLeft: number;
  stance: Stance; enemyStance: Stance;
  /** Front line and every unit as a 0..1 fraction of the lane (for the minimap strip). */
  front: number; /** Units as fractions: x along the lane (0..1), z across it (-0.5..0.5, + toward the camera). */
  dots: { x: number; z: number; side: Side }[];
  queuedCount: number;
  /** Camera view as [left, right] lane fractions (minimap viewport box). */
  view: [number, number];
}
export type EndReason = 'gate' | 'time' | 'surrender';
export interface MatchResult { winner: Side | 'draw'; minutes: number; fielded: number; kills: number; reason: EndReason }
export type Screen = 'menu' | 'battle' | 'over';

interface GameStore {
  screen: Screen; difficulty: Difficulty; hud: HudSnapshot | null; result: MatchResult | null;
  pauseMenu: boolean; toast: { text: string; id: number; tone?: 'bad' | 'order' } | null; shake: { unitId: string; id: number } | null;
}

export const useGame = create<GameStore>(() => ({
  screen: 'menu', difficulty: 'normal', hud: null, result: null, pauseMenu: false, toast: null, shake: null,
}));

const HUD_INTERVAL_MS = 100; // 10 Hz
const STANCE_TEXT: Record<Stance, string> = { advance: 'Advance! Charge their lines', hold: 'Hold the line!', fallback: 'Fall back to the gate!' };
const REJECT_TEXT: Record<RejectReason, string> = {
  gold: 'Not enough gold', supply: 'Supply cap reached', 'not-queued': 'None queued',
  'unknown-unit': 'Unknown unit', 'game-over': 'The battle is over',
};

export function snapshot(state: BattleState, content: Content, battle: Battle, view: [number, number] = [0, 1]): HudSnapshot {
  const p = state.players[0];
  const queue: Record<string, number> = {};
  for (const id of p.queue) queue[id] = (queue[id] ?? 0) + 1;
  const army: [number, number] = [0, 0];
  for (const u of state.units) army[u.side]++;
  const r = content.rules;
  return {
    gold: p.gold,
    income: Math.round((p.incomeTenths / 10) * (30 / r.incomeIntervalTicks) * 10) / 10,
    supplyUsed: p.supplyUsed, supplyCap: r.supplyCap,
    waveSeconds: Math.ceil(state.waveCountdown / 30),
    waveTotalSeconds: Math.round((state.tick < r.firstWaveTicks ? r.firstWaveTicks : r.waveIntervalTicks) / 30),
    autoRecruit: p.autoRecruit, autoCount: projectedAuto(state, content),
    baseHp: [state.players[0].baseHp, state.players[1].baseHp], baseMax: r.baseHp,
    queue, speed: battle.speed, paused: battle.paused, army,
    secondsLeft: Math.max(0, Math.ceil((r.timeLimitTicks - state.tick) / 30)),
    stance: p.stance, enemyStance: state.players[1].stance,
    front: frontLine(state, r.laneLength) / r.laneLength,
    dots: state.units.map((u) => ({ x: u.x / r.laneLength, z: u.z / r.laneWidth, side: u.side })),
    queuedCount: p.queue.length,
    view,
  };
}

/** Wires the Game (three.js + sim) to the store. Everything the UI does goes through these actions. */
export function createActions(game: Game, opts: { demo: boolean } = { demo: true }) {
  let lastPush = 0, fielded = 0, kills = 0, toastId = 0, pausedBeforeMenu = false;
  const set = useGame.setState;
  const cameraView = (): [number, number] => {
    // The damped view actually on screen, so the box tracks pans and glides (also while paused).
    const span = game.content.rules.laneLength * SIM_TO_WORLD, hw = game.rig.halfWidth(game.rig.curZoom);
    return [(game.rig.curX - hw) / span + 0.5, (game.rig.curX + hw) / span + 0.5];
  };
  const push = (b: Battle) => set({ hud: snapshot(b.state, game.content, b, cameraView()) });
  // Camera keys (A/D, F, Home) only drive the battle view, never the menus or the pause menu.
  game.rig.inputEnabled = () => { const st = useGame.getState(); return st.screen === 'battle' && !st.pauseMenu; };

  const finish = (winner: Side | 'draw', surrendered: boolean) => {
    const b = game.battle;
    if (!b) return;
    b.paused = true;
    const reason: EndReason = surrendered ? 'surrender' : b.state.tick >= game.content.rules.timeLimitTicks ? 'time' : 'gate';
    set({ screen: 'over', pauseMenu: false, result: { winner, minutes: Math.round((b.state.tick / 30 / 60) * 10) / 10, fielded, kills, reason } });
  };
  const command = (type: 'queue' | 'dequeue', unitId: string) => {
    const b = game.battle;
    if (!b || useGame.getState().screen !== 'battle') return;
    b.dispatch({ type, side: 0, unitId }); // a rejection comes back as a 'rejected' event in frame()
    push(b);
  };

  game.listener = {
    frame(b: Battle, events: readonly SimEvent[]) {
      for (const e of events) {
        if (e.type === 'wave' && e.side === 0) fielded += e.count;
        else if (e.type === 'death' && e.side === 1) kills++;
        else if (e.type === 'gameOver') finish(e.winner, false);
        else if (e.type === 'rejected' && e.side === 0) {
          set({ toast: { text: REJECT_TEXT[e.reason], id: ++toastId, tone: 'bad' }, ...(e.unitId ? { shake: { unitId: e.unitId, id: toastId } } : {}) });
        } else if (e.type === 'stance' && e.side === 0) set({ toast: { text: STANCE_TEXT[e.stance], id: ++toastId, tone: 'order' } });
      }
      const now = performance.now();
      if (now - lastPush >= HUD_INTERVAL_MS || events.some((e) => e.type === 'wave')) { lastPush = now; push(b); }
    },
    autoPaused() { pausedBeforeMenu = false; set({ pauseMenu: true }); if (game.battle) push(game.battle); },
  };

  const actions = {
    start(difficulty: Difficulty, seed?: number) {
      fielded = 0; kills = 0;
      const b = game.start(difficulty, seed);
      set({ screen: 'battle', difficulty, result: null, pauseMenu: false, toast: null });
      push(b);
    },
    rematch() { actions.start(useGame.getState().difficulty); },
    mainMenu() {
      if (opts.demo) game.startDemo(); else game.stop();
      set({ screen: 'menu', hud: null, result: null, pauseMenu: false });
    },
    queue(unitId: string) { command('queue', unitId); },
    dequeue(unitId: string) { command('dequeue', unitId); },
    /** Lock this unit for auto-recruit at every horn, or unlock it if it already is. */
    toggleAutoRecruit(unitId: string) {
      const b = game.battle;
      if (!b || useGame.getState().screen !== 'battle') return;
      const cur = b.state.players[0].autoRecruit;
      b.dispatch({ type: 'autoRecruit', side: 0, unitId: cur === unitId ? null : unitId });
      if (cur !== unitId) set({ toast: { text: `Auto-recruit: ${game.content.units[unitId]!.name} every wave`, id: ++toastId, tone: 'order' } });
      else set({ toast: { text: 'Auto-recruit off', id: ++toastId, tone: 'order' } });
      if (b.paused) push(b);
    },
    togglePause() {
      const b = game.battle;
      if (!b || useGame.getState().screen !== 'battle') return;
      b.paused = !b.paused;
      if (!b.paused) set({ pauseMenu: false });
      push(b);
    },
    openPauseMenu(open: boolean) {
      const b = game.battle;
      if (!b || useGame.getState().screen !== 'battle') return;
      if (open) { pausedBeforeMenu = b.paused; b.paused = true; } else b.paused = pausedBeforeMenu;
      set({ pauseMenu: open });
      push(b);
    },
    changeSpeed(delta: 1 | -1) {
      const b = game.battle;
      if (!b) return;
      b.speed = Math.max(1, Math.min(3, b.speed + delta)) as Speed;
      push(b);
    },
    surrender() { finish(1, true); },
    stance(stance: Stance) {
      const b = game.battle;
      if (!b || useGame.getState().screen !== 'battle' || b.state.players[0].stance === stance) return;
      b.dispatch({ type: 'stance', side: 0, stance }); // the order toast comes from the 'stance' event
      push(b);
    },
    /** Minimap click: centre the camera on a lane fraction. */
    jumpCamera(frac: number) {
      const L = game.content.rules.laneLength;
      game.rig.jumpTo(worldX(frac * L, L));
      if (game.battle) push(game.battle);
    },
  };
  return actions;
}
export type Actions = ReturnType<typeof createActions>;

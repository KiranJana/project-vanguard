import { create } from 'zustand';
import type { BattleState, Content, Difficulty, RejectReason, Side, SimEvent } from '@vanguard/sim';
import type { Game } from '../game';
import type { Battle, Speed } from '../loop';

export interface HudSnapshot {
  gold: number; income: number; supplyUsed: number; supplyCap: number; waveSeconds: number;
  baseHp: [number, number]; baseMax: number; queue: Record<string, number>; speed: Speed; paused: boolean;
  army: [number, number];
}
export interface MatchResult { winner: Side | 'draw'; minutes: number; fielded: number; kills: number; surrendered: boolean }
export type Screen = 'menu' | 'battle' | 'over';

interface GameStore {
  screen: Screen; difficulty: Difficulty; hud: HudSnapshot | null; result: MatchResult | null;
  pauseMenu: boolean; toast: { text: string; id: number } | null; shake: { unitId: string; id: number } | null;
}

export const useGame = create<GameStore>(() => ({
  screen: 'menu', difficulty: 'normal', hud: null, result: null, pauseMenu: false, toast: null, shake: null,
}));

const HUD_INTERVAL_MS = 100; // 10 Hz
const REJECT_TEXT: Record<RejectReason, string> = {
  gold: 'Not enough gold', supply: 'Supply cap reached', 'not-queued': 'None queued',
  'unknown-unit': 'Unknown unit', 'game-over': 'The battle is over',
};

export function snapshot(state: BattleState, content: Content, battle: Battle): HudSnapshot {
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
    baseHp: [state.players[0].baseHp, state.players[1].baseHp], baseMax: r.baseHp,
    queue, speed: battle.speed, paused: battle.paused, army,
  };
}

/** Wires the Game (three.js + sim) to the store. Everything the UI does goes through these actions. */
export function createActions(game: Game) {
  let lastPush = 0, fielded = 0, kills = 0, toastId = 0, lastTried = '';
  const set = useGame.setState;
  const push = (b: Battle) => set({ hud: snapshot(b.state, game.content, b) });

  const finish = (winner: Side | 'draw', surrendered: boolean) => {
    const b = game.battle;
    if (!b) return;
    b.paused = true;
    set({ screen: 'over', pauseMenu: false, result: { winner, minutes: Math.round((b.state.tick / 30 / 60) * 10) / 10, fielded, kills, surrendered } });
  };

  game.listener = {
    frame(b: Battle, events: readonly SimEvent[]) {
      for (const e of events) {
        if (e.type === 'spawn') { if (b.state.units.find((u) => u.id === e.unitId)?.side === 0) fielded++; }
        else if (e.type === 'death' && e.side === 1) kills++;
        else if (e.type === 'rejected' && e.side === 0) {
          set({ toast: { text: REJECT_TEXT[e.reason], id: ++toastId }, shake: lastTried ? { unitId: lastTried, id: toastId } : null });
        } else if (e.type === 'gameOver') finish(e.winner, false);
      }
      const now = performance.now();
      if (now - lastPush >= HUD_INTERVAL_MS || events.some((e) => e.type === 'wave')) { lastPush = now; push(b); }
    },
    autoPaused() { set({ pauseMenu: true }); if (game.battle) push(game.battle); },
  };

  const actions = {
    start(difficulty: Difficulty, seed?: number) {
      fielded = 0; kills = 0;
      const b = game.start(difficulty, seed);
      set({ screen: 'battle', difficulty, result: null, pauseMenu: false, toast: null });
      push(b);
    },
    rematch() { actions.start(useGame.getState().difficulty); },
    mainMenu() { game.stop(); set({ screen: 'menu', hud: null, result: null, pauseMenu: false }); },
    queue(unitId: string) { lastTried = unitId; game.dispatch({ type: 'queue', side: 0, unitId }); },
    dequeue(unitId: string) { lastTried = unitId; game.dispatch({ type: 'dequeue', side: 0, unitId }); },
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
      b.paused = open;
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
  };
  return actions;
}
export type Actions = ReturnType<typeof createActions>;

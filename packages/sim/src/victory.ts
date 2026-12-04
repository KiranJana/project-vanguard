import type { BattleState, Content, SimEvent } from './types';

function end(state: BattleState, events: SimEvent[], winner: BattleState['winner'] & {}): void {
  state.winner = winner;
  events.push({ type: 'gameOver', winner });
}

/** A base at 0 hp loses; both at 0 in the same tick is a draw. */
export function checkVictory(state: BattleState, events: SimEvent[]): void {
  if (state.winner !== null) return;
  const [a, b] = [state.players[0].baseHp <= 0, state.players[1].baseHp <= 0];
  if (a && b) end(state, events, 'draw');
  else if (a) end(state, events, 1);
  else if (b) end(state, events, 0);
}

/** At the time limit the higher base hp wins; equal is a draw. Runs after tick++. */
export function checkTimeLimit(state: BattleState, content: Content, events: SimEvent[]): void {
  if (state.winner !== null || state.tick < content.rules.timeLimitTicks) return;
  const [h0, h1] = [state.players[0].baseHp, state.players[1].baseHp];
  end(state, events, h0 > h1 ? 0 : h1 > h0 ? 1 : 'draw');
}

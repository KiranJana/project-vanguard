import type { Command, Content, Stance, UnitDef } from '../types';
import type { PlayerView } from '../view';
import { DECIDE_EVERY_TICKS, type Controller } from './controller';
import { randomBot } from './bots';
import { Purse, rosterDefs } from './purse';

export interface CounterProfile {
  /** Fraction of current gold kept back each time it shops. */
  reserveFraction: number;
  /** ±fraction of noise on each unit's score (0 = always the textbook pick). */
  randomness: number;
  /** How often (ticks) it reads your army and shops; it saves gold in between. */
  scanEveryTicks: number;
  /** Fall back to the rally line when its field army is worth less than this × the enemy's (0 = never). */
  fallbackBelow: number;
  /** Advance again once its field army is worth at least this × the enemy's. */
  advanceAbove: number;
}

const armyValue = (counts: Record<string, number>, content: Content): number =>
  Object.entries(counts).reduce((g, [id, n]) => g + n * content.units[id]!.cost, 0);

/**
 * Stance by army value, with hysteresis: retreat under the towers when clearly behind (so the next wave can merge),
 * push again once roughly level. No order while it has nothing on the field.
 */
export function stanceCommand(profile: CounterProfile, view: PlayerView, content: Content): Command | null {
  if (profile.fallbackBelow <= 0) return null;
  const own = armyValue(view.own, content);
  if (own === 0) return null;
  const enemy = armyValue(view.enemy, content);
  let want: Stance = view.stance;
  if (own < profile.fallbackBelow * enemy) want = 'fallback';
  else if (own >= profile.advanceAbove * enemy) want = 'advance';
  return want === view.stance ? null : { type: 'stance', side: view.side, stance: want };
}

/** Damage per second (per 30 ticks) a unit deals to light / armored targets, counting AoE splash once. */
const dpsVs = (d: UnitDef, armor: 'light' | 'armored'): number =>
  ((armor === 'light' ? d.dmgVsLight : d.dmgVsArmored) * 30) / d.cooldownTicks;

/** Most extra targets one splash can expect: melee splash reaches only its own contact zone, ranged lands in the crowd. */
const AOE_CAP_MELEE = 3, AOE_CAP_RANGED = 6, MELEE_RANGE = 30;

/** Expected enemies hit per attack: same-side units bunch in ranks, so splash scales with enemy count, up to a cap. */
const aoeTargets = (d: UnitDef, enemyCount: number): number => {
  if (d.aoeRadius <= 0) return 1;
  const cap = d.range <= MELEE_RANGE ? AOE_CAP_MELEE : AOE_CAP_RANGED;
  return 1 + (d.aoeRadius / 40) * 0.5 * Math.min(Math.max(enemyCount - 1, 0), cap);
};

/**
 * Lanchester-style value for gold against the enemy that is actually on the field:
 * sqrt(effective damage × effective toughness) / cost, where damage follows the enemy's light/armored mix
 * (with splash and a small range bonus) and toughness divides hp by how hard the enemy hits this unit's armor.
 * The mix is weighted by HP, not head count: one juggernaut is more armor to chew through than ten levies are light.
 */
export function counterScore(def: UnitDef, view: PlayerView, content: Content): number {
  const total = view.enemyArmor.light + view.enemyArmor.armored;
  let lightHp = 0, allHp = 0;
  let eVsLight = 0, eVsArmored = 0;
  for (const [id, n] of Object.entries(view.enemy)) {
    const e = content.units[id]!;
    allHp += n * e.hp;
    if (e.armor === 'light') lightHp += n * e.hp;
    eVsLight += n * dpsVs(e, 'light') * aoeTargets(e, 6);
    eVsArmored += n * dpsVs(e, 'armored') * aoeTargets(e, 6);
  }
  const lr = allHp > 0 ? lightHp / allHp : 0.5;
  const avg = (eVsLight + eVsArmored) / 2;
  const vulnerability = avg > 0 ? (def.armor === 'light' ? eVsLight : eVsArmored) / avg : 1;
  const damage = (lr * dpsVs(def, 'light') + (1 - lr) * dpsVs(def, 'armored')) * aoeTargets(def, total) * (1 + def.range / 400)
    + (def.heal * 30) / def.cooldownTicks;
  const toughness = def.hp / Math.max(vulnerability, 0.25);
  return Math.sqrt(damage * toughness) / def.cost;
}

/**
 * Seconds of income the bot is willing to wait to afford its top pick instead of settling for the next best. Not cut
 * at the wave horn, so it can save across a wave for a big unit, unless it is outnumbered: then it buys what reaches
 * the next wave.
 */
export const SAVE_HORIZON_SECONDS = 10;

export function counterBot(profile: CounterProfile): Controller {
  return {
    name: `counter(${profile.reserveFraction},${profile.randomness},${profile.scanEveryTicks})`,
    decide(view, content, rng) {
      const order = stanceCommand(profile, view, content);
      const shop = shopFor(profile, view, content, rng);
      return order ? [order, ...shop] : shop;
    },
  };
}

/** Opening buy before any enemy shows: the best income boost per gold among affordable non-healers; ties → cheaper. */
export function ecoOpener(view: PlayerView, content: Content): UnitDef | null {
  let best: UnitDef | null = null;
  for (const d of rosterDefs(content)) {
    if (d.heal > 0 || d.cost > view.gold) continue;
    if (!best) { best = d; continue; }
    const lhs = d.incomeBoostTenths * best.cost, rhs = best.incomeBoostTenths * d.cost; // compare ratios without division
    if (lhs > rhs || (lhs === rhs && d.cost < best.cost)) best = d;
  }
  return best;
}

function shopFor(profile: CounterProfile, view: PlayerView, content: Content, rng: () => number): Command[] {
  // Shop on scan ticks, and always on the last decision before the wave horn (queued units spawn then).
  const lastCall = view.waveCountdown <= DECIDE_EVERY_TICKS;
  if (!lastCall && view.tick % profile.scanEveryTicks >= DECIDE_EVERY_TICKS) return [];
  const purse = new Purse(view);
  const defs = rosterDefs(content);
  const enemies = view.enemyArmor.light + view.enemyArmor.armored;
  const secondWave = content.rules.firstWaveTicks + content.rules.waveIntervalTicks;

  if (enemies === 0 && view.tick < secondWave) {
    // Nothing to counter yet: invest in income (fighters it can afford now; healers alone hold no line).
    const eco = ecoOpener(view, content);
    if (eco) while (purse.canBuy(eco)) purse.buy(eco);
    return purse.commands;
  }

  const reserve = Math.floor(view.gold * profile.reserveFraction);
  const outnumbered = armyValue(view.own, content) < armyValue(view.enemy, content);
  const horizonTicks = outnumbered ? Math.min(view.waveCountdown, SAVE_HORIZON_SECONDS * content.rules.tickHz) : SAVE_HORIZON_SECONDS * content.rules.tickHz;
  const incomePerTick = view.incomeTenths / 10 / content.rules.incomeIntervalTicks;
  const saveBudget = view.gold + incomePerTick * horizonTicks;
  const noisy = defs.map((d) => ({ d, s: counterScore(d, view, content) * (1 + profile.randomness * (rng() * 2 - 1)) }))
    .sort((a, b) => b.s - a.s || (a.d.id < b.d.id ? -1 : 1));
  for (;;) {
    const fits = noisy.filter(({ d }) => d.supply <= purse.supplyFree);
    const top = fits[0];
    if (!top) break;
    if (purse.canBuy(top.d, reserve)) { purse.buy(top.d); continue; }
    if (top.d.cost <= saveBudget) break; // worth saving for
    const alt = fits.find(({ d }) => purse.canBuy(d, reserve));
    if (!alt) break;
    purse.buy(alt.d);
  }
  return purse.commands;
}

export const EASY: Controller = randomBot();
export const NORMAL: Controller = counterBot({ reserveFraction: 0.2, randomness: 0.25, scanEveryTicks: 300, fallbackBelow: 0.5, advanceAbove: 0.9 });
export const HARD: Controller = counterBot({ reserveFraction: 0.1, randomness: 0.05, scanEveryTicks: 150, fallbackBelow: 0.6, advanceAbove: 0.95 });

export type Difficulty = 'easy' | 'normal' | 'hard';
export const AI_PRESETS: Record<Difficulty, Controller> = { easy: EASY, normal: NORMAL, hard: HARD };

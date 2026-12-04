import type { Controller } from './controller';
import { Purse, rosterDefs } from './purse';

const MIN_SPEND = 30;

/** EASY: buys random affordable units while it has at least 30 gold. */
export function randomBot(): Controller {
  return {
    name: 'random',
    decide(view, content, rng) {
      const purse = new Purse(view);
      const defs = rosterDefs(content);
      while (purse.gold >= MIN_SPEND) {
        const options = defs.filter((d) => purse.canBuy(d));
        if (options.length === 0) break;
        purse.buy(options[Math.floor(rng() * options.length)]!);
      }
      return purse.commands;
    },
  };
}

/** Buys as many of one unit as it can. */
export function spamBot(unitId: string): Controller {
  return {
    name: `spam(${unitId})`,
    decide(view, content) {
      const purse = new Purse(view);
      const def = content.units[unitId]!;
      while (purse.canBuy(def)) purse.buy(def);
      return purse.commands;
    },
  };
}

/**
 * Leans on one unit: while the favoured unit is at most half of the army's value (field + queue),
 * it buys that unit; otherwise it defers to `inner`. Stateless (reads everything from the view).
 */
export function favorBot(unitId: string, inner: Controller): Controller {
  return {
    name: `favor(${unitId},${inner.name})`,
    decide(view, content, rng) {
      const def = content.units[unitId]!;
      const counts: Record<string, number> = { ...view.own };
      for (const id of view.queue) counts[id] = (counts[id] ?? 0) + 1;
      let fav = 0, other = 0;
      for (const [id, n] of Object.entries(counts)) {
        const v = n * content.units[id]!.cost;
        if (id === unitId) fav += v; else other += v;
      }
      if (fav <= other) {
        const purse = new Purse(view);
        while (purse.canBuy(def) && fav <= other) { purse.buy(def); fav += def.cost; }
        return purse.commands;
      }
      return inner.decide(view, content, rng);
    },
  };
}

import type { Controller } from '../src/index';

/** Test helper: a Controller that queues `unitId` whenever it can afford it and has supply. */
export const bot = (unitId: string): Controller => ({
  name: `bot(${unitId})`,
  decide(view, content) {
    const def = content.units[unitId]!;
    const n = Math.min(Math.floor(view.gold / def.cost), Math.floor((view.supplyCap - view.supplyUsed) / def.supply));
    return Array.from({ length: Math.max(0, n) }, () => ({ type: 'queue' as const, side: view.side, unitId }));
  },
});

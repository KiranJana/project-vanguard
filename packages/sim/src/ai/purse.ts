import type { Command, Content, UnitDef } from '../types';
import type { PlayerView } from '../view';

/** Local copy of a player's gold and supply, so a bot never emits a command the sim would reject. */
export class Purse {
  gold: number;
  supplyFree: number;
  readonly commands: Command[] = [];
  constructor(private readonly view: PlayerView) {
    this.gold = view.gold;
    this.supplyFree = view.supplyCap - view.supplyUsed;
  }
  canBuy(def: UnitDef, keep = 0): boolean {
    return def.cost <= this.gold - keep && def.supply <= this.supplyFree;
  }
  buy(def: UnitDef): void {
    this.gold -= def.cost;
    this.supplyFree -= def.supply;
    this.commands.push({ type: 'queue', side: this.view.side, unitId: def.id });
  }
}

export const rosterDefs = (content: Content): UnitDef[] => content.faction.roster.map((id) => content.units[id]!);

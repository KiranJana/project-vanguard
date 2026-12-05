// Frozen content with the plan's ORIGINAL starting values. Mechanics tests use this so balance tuning of the
// shipped JSON (packages/content/data) never changes what a mechanics test means. AI/golden/balance tests use loadContent().
import { parseContent } from '@vanguard/content';
import type { Content } from '../src/index';

const rows = `levy|Levy|fodder|1|30|1|3|80|light|8|4|30|12|32|6|0|0|0|#c9b27c
bowman|Bowman|ranged|2|50|1|4|60|light|9|3|36|140|26|6|300|0|0|#6fbf5a
shieldbearer|Shieldbearer|tank|3|70|2|6|260|armored|6|6|40|12|22|8|0|0|0|#8a96a8
duelist|Duelist|anti-light|4|80|2|6|120|light|22|6|24|14|36|6|0|0|0|#e0a03a
halberdier|Halberdier|anti-armor|5|90|2|7|180|armored|7|24|42|22|24|7|0|0|0|#b5563c
crossbowman|Crossbowman|ranged anti-armor|6|110|2|8|90|light|6|30|60|170|22|6|420|0|0|#3f8f7a
battlemage|Battlemage|aoe|7|150|3|10|90|light|18|10|75|150|20|6|220|40|0|#9b5fd6
cleric|Cleric|support|8|120|2|8|100|light|3|3|45|120|22|6|0|0|18|#f2eac2
knight|Knight|shock|9|200|4|14|420|armored|26|18|36|14|44|9|0|0|0|#4f7fd9
juggernaut|Juggernaut|titan|0|400|8|25|1400|armored|30|45|54|18|16|12|0|30|0|#5b4636`;
const keys = 'id name role hotkey cost supply incomeBoostTenths hp armor dmgVsLight dmgVsArmored cooldownTicks range speed radius projectileSpeed aoeRadius heal color'.split(' ');
const text = new Set(['id', 'name', 'role', 'hotkey', 'armor', 'color']);
const units = rows.split('\n').map((r) => Object.fromEntries(r.split('|').map((v, i) => [keys[i]!, text.has(keys[i]!) ? v : Number(v)])));

export const planContent: Content = parseContent({
  rules: {
    tickHz: 30, startGold: 150, baseIncomeTenths: 100, maxIncomeTenths: 0, incomeIntervalTicks: 30, firstWaveTicks: 300, waveIntervalTicks: 450,
    supplyCap: 50, laneLength: 1000, laneWidth: 60, baseHp: 3000, baseFrontOffset: 40, sightRange: 220, timeLimitTicks: 36000,
    formationSpacing: 12, separationIterations: 2, holdAggro: 60, rallyOffset: 80, siegeBlockRange: 220, baseHalfWidth: 30, siegeSpread: false, siegeDamagePct: 100, lateralSteerPct: 100, targetDepthWeight: 1,
    towerDamage: 0, towerCooldownTicks: 30, towerRange: 150, towerFalloffStartTicks: 36000, towerFalloffEndTicks: 36000, damageVariancePct: 0, // towers off, no variance: the plan's original rules had none
  },
  units,
  faction: { id: 'iron-empire', name: 'Iron Empire', roster: units.map((u) => u.id as string) },
});

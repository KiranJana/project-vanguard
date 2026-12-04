> Archived 2026-12-04. Status and open items now live in `docs/HANDOFF-2026-12-04.md`.

# Phase 1 Redo: "Battlefield", a full-screen war instead of 4 blobs on a bridge

## Context
Playtest of `79bcfbc` on the Mac app: the mechanics (economy, waves, counters) work, but it looks and feels wrong:
- **Thin strip.** The lane is a 56×6 box (`render/scene.ts`) under a fixed ~36° camera, so 70% of the screen is empty plane.
- **Blobs, not battles.** Units are capsules locked to 5 z-slots. They only move along x (`sim/src/combat.ts:32` `moveToward`) and never collide, so they stack and fights are unreadable.
- **Locked, just watching.** The only input is buying units. There is no way to influence a fight, and the camera barely moves.
- **Sluggish.** Crossing the lane takes 25–60 s, and only 10–45 units are ever on the field.
- The KayKit crowd spike (`packages/game/spike/crowd.ts`, 60 fps @ 1000 on M3) was never wired into the game.

Decisions taken with the owner:
- Side-on battle-line camera filling the whole screen, like the classic genre.
- Fix all four: readable clashes, faster pacing, free camera, army stance commands.
- KayKit models now, not in Phase 2.
- No superpowers workflow: one simple plan, commit per task, test once at the end (see memory "efficient execution").
- UI follows the UI/UX Pro Max checks (below).

The work becomes the new end of **Phase 1**. Task 14 of the old plan (release v0.1.0) moves to the end of this plan.

## Design direction (UI/UX Pro Max output, adapted)
- **Style:** "3D & immersive", dark iron/leather panels with a gold edge. Keep the existing tokens in `ui/hud.css` (`--gold #f2c14e`, `--panel`, `--edge`), with team blue `#3d6fd6` and red `#c8423b`.
- **Type:** Cinzel for ALL-CAPS labels and titles, plus Alegreya Sans for numbers and body text. Both are already bundled via `@fontsource`, so it works offline. The search's Cinzel pairing confirms the choice; its cyberpunk Orbitron suggestion was rejected as off-genre.
- **Rules to meet:** SVG icons only (no emoji), contrast ≥ 4.5:1, visible focus rings, hit targets ≥ 44 px, 150–300 ms hover transitions, and `prefers-reduced-motion` turns off camera shake and pops.
- **Three.js:** ACES tone mapping and `SRGBColorSpace` output. Controls are a custom rig, not OrbitControls, because a side-on game needs constrained pan and zoom.

---

## Tasks (one commit each)

### [x] 1. Docs: redefine Phase 1
- Update the spec §5 so that Phase 1 = mechanics + **Battlefield**:
  - side-on full-screen map
  - KayKit units
  - 2D clashes
  - stances
  - free camera
- Phase 2 keeps tilt-shift, SFX and music, Retro View, and particle polish.
- Write this plan to `docs/plans/2026-12-04-phase-1-battlefield.md`. This is a plain checklist, not in `docs/superpowers/`. Point `CLAUDE.md` "Current plan" at it.
- Commit the pending `docs/playtest-log.md` row.

### [x] 2. Sim: real 2D clashes (`packages/sim`)
- **2D movement.** `combat.ts` `moveToward` steers in (x, z) toward the target, at the existing max step `speed/30`.
- **2D everywhere else.** Targeting, range checks, heal search and AoE use 2D distance, compared squared (`Math.sqrt` only to normalise).
- **Spatial index.** `spatial.ts` keeps its per-side x-sorted arrays (good broad phase) and gains `nearestEnemy2D` / `unitsWithinCircle`, which filter by dz.
- **Separation (new `collision.ts`, runs after movement).**
  - Every overlapping pair of units of either side is pushed apart along the normalised delta, half each. Pairs are processed in id order for determinism.
  - When two units sit exactly on top of each other, they split on z by id parity.
  - Enemies block too, so this produces battle lines. Melee units that can't reach slide along z to find a gap.
  - z is clamped to ±laneWidth/2.
- **Formation spawning.** `waves.ts` spawns waves as ranks spread across the full lane width: melee in front, ranged behind, and the number of columns from `laneWidth / formationSpacing`.
  - In JSON, `laneSlots` is replaced by `formationSpacing`.
  - Zod schema in `packages/content`.
- **Projectiles** gain `fromZ` / `toZ` so the renderer can draw arcs.
- **Rules JSON:** `laneWidth 60 → 200` (a deep field), `formationSpacing`, `separationIterations` (1–2).
- **Tests** (`combat.test.ts`, new `collision.test.ts`):
  - no overlapping units after 300 ticks of a big clash
  - a wave of 20 spreads across ≥ 70% of the width
  - 2D range: a unit outside range on z does not hit
  - same seed gives the same hash
  - `perf.test.ts` still passes with 200 units

### [x] 3. Sim: army stance commands
- **New command:** `{type:'stance', side, stance:'advance'|'hold'|'fallback'}`, stored in `PlayerState.stance` (default `advance`). It applies while paused, like queue.
- **advance:** today's behaviour (seek enemies, then the base).
- **hold:** units stop at their current x and spread on z. They engage only enemies within `range + rules.holdAggro`, and ranged units keep firing.
- **fallback:** units walk back to `rules.rallyOffset` in front of their own gate (inside tower cover) and hold there.
  - This lets you save one wave and merge it with the next into a big push.
  - New wave units obey the current stance.
- **AI (`packages/sim` ai):**
  - falls back when its field army value is < `aiFallbackRatio` × the enemy's
  - holds while rebuilding
  - advances when it is ahead
  - easy uses advance only
- **Tests:**
  - hold units don't cross their line
  - fallback units end near the rally x
  - stance applies to new spawns
  - a rejected stance after game-over gives `game-over`

### [~] 4. Pacing + army size + balance retune (JSON only)
- **Targets:**
  - lane crossing 15–25 s (unit speeds ×~1.6)
  - `waveIntervalTicks 450 → 360`, `firstWaveTicks 300 → 210`
  - 40–80 units on the field mid-game (tune `supplyCap` / `baseIncomeTenths`)
  - gold stays the binding constraint (`CLAUDE.md` balance notes)
- **Tools:** `tsx packages/tools/src/autotune.ts`, then `npm run balance`. Exit: every unit's favor win rate is 40–60%. The current report already FAILs, so this pass is overdue anyway.
- `scripts/trace-match.ts` checks the unit counts and match length (target median 7–10 min).
- **Regenerate golden replays** (`npm run golden:update -w @vanguard/sim`). The commit message says why: 2D movement, stances, pacing.
- **Added during the pass (playtest screenshots showed the AI never broke a gate, then armies collapsing into one ball):**
  - `siegePriority`: a non-healer in range of the enemy wall hits the wall, so defenders respawning at their gate can't stall forever.
  - `lateralSteerPct` (35): chasing, the sideways step is capped, so armies close as lines.
  - `targetDepthWeight` (3): target choice weighs sideways distance ×3 (sight stays true distance), so units fight the enemy in front of them. `scripts/z-probe.ts` measures the spread.

### [x] 5. Side-on camera + world scale (`packages/game/src/render`)
- **World scale.** `coords.ts` / `scene.ts`: `SIM_TO_WORLD 0.05 → 0.1` (lane 100 world units wide, field 20 deep). Drop the `Z_SPREAD` and `VISUAL_SCALE` hacks; the field is now really deep.
- **Rewrite `camera.ts`:**
  - Low elevation of about 14–18°, looking across the field (+z toward the camera). Gates sit at the screen edges.
  - **Fit-to-width:** at default zoom, the lane plus both castles exactly fill the viewport width, recomputed on resize. The ground fills the lower ~70% and the sky/backdrop the rest.
  - Wheel zooms toward the cursor, from full lane down to about 6 units across. Elevation rises a little as you zoom out.
  - Drag, A/D or ←/→ pan along x.
  - **F** toggles follow-the-front: the camera smoothly tracks the midpoint between the two armies' front units.
  - **Home** resets to the full view.
  - Clicking the minimap strip (task 8) jumps the camera there.
  - Damped motion; the demo menu battle uses follow mode.

### [x] 6. Battlefield environment (`render/scene.ts` → split into `render/world/`)
- **Terrain:** a large ground with vertex-colour variation (grass, a worn dirt band down the battle line, darker edges). It runs past the screen edges so there is never empty void.
- **Backdrop:**
  - a gradient sky dome
  - 2–3 layered low-poly hill and mountain silhouettes behind the field
  - distance fog
- **Props:** instanced pines, rocks and grass tufts along the far and near edges of the field (none in the playable band). Positions are seeded so the layout is stable.
- **Castles (procedural low-poly):**
  - a keep, two crenellated towers, a wall and a gate
  - team-coloured banners that wave via a vertex shader
  - they replace the gate boxes and keep the `base-0` / `base-1` names for e2e
- **Damage stages** at 66% and 33% HP: a crenellation chunk drops off, and smoke and fire particle emitters start.
- **Lighting:** warm low sun with soft shadows (a shadow camera that fits the lane), hemisphere fill, ACES tone mapping.

### [x] 7. KayKit unit renderer (replace capsules in `render/units.ts`)
- **Visual recipes as data:** new `packages/content/data/visuals/iron-empire.json` + zod schema. It is loaded by the game only and kept **out of the sim content hash**, so replays are unaffected. Per unit: model file, body meshes, weapon/shield meshes, scale, and animation clips (idle / move / attack / hit / death).

  | Unit | Model | Gear | Scale |
  |---|---|---|---|
  | Levy | Barbarian | 1H_Axe, no hat | 0.9 |
  | Bowman | Rogue_Hooded | 1H_Crossbow | |
  | Shieldbearer | Knight | Rectangle_Shield + 1H_Sword | |
  | Duelist | Rogue | Knife + Knife_Offhand | |
  | Halberdier | Barbarian | 2H_Axe | |
  | Crossbowman | Rogue | 2H_Crossbow | |
  | Battlemage | Mage | 2H_Staff | |
  | Cleric | Mage | Spellbook_open + 1H_Wand | |
  | Knight | Knight | Badge_Shield + 1H_Sword, helmet + cape | |
  | Juggernaut | Knight | 2H_Sword + Spike_Shield | 1.6 |

  All of these meshes are already inside the GLBs in `public/assets/kaykit/adventurers/` (verified).
- **Mesh build:** port the spike's merge-into-one-skinned-geometry approach (`spike/crowd.ts`). Weapons parented to hand bones become skinned with weight 1 on that bone.
  - One `InstancedMesh2` per unit type: 10 draw calls, capacity per type.
  - All four models share the 41-joint rig, so animations load once from Knight.glb.
- **Team colour:** capes and hats get a `teamMask` vertex attribute. A small `onBeforeCompile` patch paints masked vertices blue or red, so sides read instantly without tinting the whole model. A faint ground ring under each unit gives a second cue.
- **Animation:** reuse the spike's pose buckets, keyed by (unit type, clip, phase).
  - moving → `Running_A`
  - in range with no cooldown event → idle
  - an `attack` event → that unit's attack clip, once
  - `hit` → a brief `Hit_A`
  - `death` → `Death_A` once, then the body lingers in `Death_A_Pose` for about 4 s and sinks
- **Facing:** units face their movement or target direction (yaw from the interpolated delta).

### [x] 8. Combat feedback (`render/fx/`)
- HP bars: instanced billboards, shown only when damaged, plus always on Knight and Juggernaut.
- Hit sparks and dust puffs from a pooled particle system.
- Arrows and bolts as oriented thin meshes on a ballistic arc; magic orbs with additive glow.
- An AoE ground blast ring for Battlemage and Juggernaut, and a heal glow for Cleric.
- Base hits make the castle flash and throw debris.
- Light camera shake on Juggernaut hits and big base hits (off when reduced motion is set).
- Floating damage numbers only for hits ≥ 40, so the screen doesn't clutter.

### [x] 9. HUD redesign (`ui/`)
- **Top bar, slimmer:**
  - castle HP bars at the corners with SVG shield icons
  - a centre plaque with gold (large), income/s, supply, and the wave timer as a draining ring showing "N queued"
- **Front-line strip** under the top bar: a full-width minimap with blue and red dots and a marker at each army's front, which shows the tug-of-war at a glance. Click to jump the camera.
- **Stance control** to the left of the cards: three 48 px buttons (Advance / Hold / Fall back, hotkeys **Q / W / E**) with the active one lit, plus a toast when it changes.
- **Unit cards:**
  - real **portraits**, rendered once at load: each unit model is rendered offscreen to a data URL
  - cost turns red when you can't afford it
  - supply pip, L/A badge, and a short counter hint ("strong vs Armored")
  - queued badge and hotkey 1–0
  - a tooltip with full stats
- **Speed and pause** controls move to the top right. Pause menu and game-over keep their behaviour.
- Keep every existing `data-testid`, and add `stance-*` and `minimap`.
- Store: `snapshot()` adds stance, army front positions, and per-side unit dots (10 Hz, as today).

### [ ] 10. Verify, playtest, release
- `npm run verify` green: lint, typecheck, tests, content validation, balance smoke.
- `npm run e2e` green:
  - update `e2e/skirmish.spec.ts` for the new HUD
  - add a stance test: press W, then check that `__vanguard.state().players[0].stance === 'hold'`
  - add an fps check with 200 model units on screen at 1080p (≥ 60 fps on M3); adapt the crowd spec
- Build `npm run dist:mac -w @vanguard/game` and play.
- Add a row to `docs/playtest-log.md`.
- Then do old Task 14: Windows portable check, tag `v0.1.0`.

## Critical files
- Sim: `packages/sim/src/{combat,spatial,waves,commands,types,state}.ts`, new `collision.ts`, AI file, `test/*`, `test/golden/*`
- Content: `packages/content/data/rules.json`, `data/units/iron-empire.json`, new `data/visuals/iron-empire.json`, schemas
- Game: `packages/game/src/render/{scene,camera,coords,units,projectiles,view}.ts`, new `render/world/*`, `render/fx/*`, `src/ui/{Hud,App,store}.tsx|ts`, `hud.css`, `game.ts`
- Reuse: the spike's merge and pose-bucket code (`packages/game/spike/crowd.ts`), `InstancedMesh2` (already a dependency at `0.3.16`), and `advanceClock` / `Battle` in `loop.ts`

## Verification
1. `npm run verify`, including the new collision and stance tests and the regenerated goldens.
2. `npm run balance` report: PASS, every unit at 40–60%.
3. `npx tsx scripts/trace-match.ts normal normal 3`: 40–80 units on the field mid-game, crossing time ≤ 25 s.
4. `npm run e2e` on the M3: HUD, stance, and ≥ 60 fps at 200 units.
5. Manual: launch the Mac app and check that:
   - the battlefield fills the screen
   - the armies form lines and clash visibly
   - Q/W/E change behaviour
   - F follows the front
   - the cards show portraits

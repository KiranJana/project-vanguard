# Project Vanguard — rules for agents

A personal, offline, single-player lane-battle game (genre: wave-based lane battlers). The owner plays; Claude builds.
**Start here: `docs/HANDOFF-2026-12-04.md`** (status, open items, how to run, playtest log). Background design, plans and
notes are in `docs/archive/`.

## Architecture boundary (do not cross)

```
@vanguard/content  →  @vanguard/sim  ←  @vanguard/game (three.js, React HUD, Electron)
   (JSON + zod)        (pure domain)  ←  @vanguard/tools (balance CLI, validators)
```

- `packages/sim` is the **domain layer**: `step(state, content, commands) → events` at a fixed 30 Hz. It imports nothing from
  three.js, React, zod, Node built-ins, `@vanguard/game` or `@vanguard/content` (ESLint enforces this; `test/purity.test.ts` proves it).
  Its tsconfig has `lib: ["ES2023"]`, `types: []`, so DOM globals do not even typecheck.
- `packages/content` owns all game data (JSON) and its zod schemas. It may import types and hashing from the sim.
- `packages/game` only **reads** sim state and **sends** `Command`s. Never mutate `BattleState` from the view.
- `packages/tools` runs headless matches (balance tournaments, validators).
- Workspace packages export TypeScript source directly (`exports: ./src/index.ts`); there is no per-package build.

## Global constraints

- $0 tooling only: no paid services, APIs or assets.
- Targets: macOS Apple Silicon (M3 16 GB is the performance floor) and Windows x64.
- Determinism bans in `packages/sim/src`: `Math.random`, `Date`, `performance`, `Math.sin/cos/tan/atan2/pow/exp/log`, timers.
  Only `+ - * / Math.sqrt Math.floor Math.ceil Math.abs Math.min Math.max Math.round` on numbers. Randomness comes from the
  seeded RNG in `rng.ts`.
- HP, gold, damage, supply and cost are **integers**. Positions may be floats.
- Fixed tick: **30 Hz**. All durations in sim and content are in **ticks**.
- All game data lives in JSON validated by zod. Change rules in JSON, not code, whenever a field exists.
- Every rules change gets a test.
- Original names only — nothing named, drawn or sounding like any existing game. Art is CC0 (KayKit / Kenney / Quaternius).
- `three` and `@three.ez/instanced-mesh` are pinned to **exact versions** (no `^`).
- Single lane, one faction ("Iron Empire") until the plan says otherwise.
- LF line endings (`.gitattributes`); binary assets go through Git LFS.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Definition of done

`npm run verify` is green (lint + typecheck + tests + content validation + balance smoke). Rendering/UI work also needs
`npm run e2e` green (needs a real GPU; not part of `verify`).

## Golden replays

`packages/sim/test/golden/*.json` pin the exact outcome of recorded matches. Regenerate them (`npm run golden:update -w @vanguard/sim`)
**only** when a rules or balance change is intended, and say why in the commit message.

## Game-dev ↔ SWE glossary

| Game dev | Software engineering |
|---|---|
| tick / fixed step | one reducer call: `step(state, commands)` |
| sim | pure domain layer / state machine |
| content / data | config schema + validated config files |
| replay | event log: `{seed, contentHash, commands[]}` re-applied to the reducer |
| golden replay | snapshot test of an event log's final state hash |
| balance tournament | property-style load test: thousands of bot-vs-bot matches |
| renderer / view | read-only projection of state, interpolated between ticks |
| HUD | UI layer subscribed to a 10 Hz state snapshot |
| instancing | batching N draws of one mesh into one GPU call |

## Building the apps

- Mac: `npm run dist:mac -w @vanguard/game` → `packages/game/release/mac-arm64/Vanguard.app` (+ zip). Unsigned: first launch needs
  System Settings → Privacy & Security → "Open Anyway".
- Windows: `npm run dist:win -w @vanguard/game` **works on the Mac** (no Wine needed for the `portable` target, verified
  2026-12-04) → `packages/game/release/Vanguard-<version>-portable.exe`. Copy it to the Windows PC; SmartScreen → More info → Run anyway.

## Balance (how the economy is meant to work — learned in Phase 1 tuning)

- `npm run balance` (200 matches/cell, ~90 s) writes `reports/balance-<date>.md`; `npm run balance:smoke` is in `verify`.
  `tsx packages/tools/src/autotune.ts` nudges unit costs (keeps the average price constant). `scripts/sweep.ts` and
  `scripts/trace-match.ts` are dev probes for rules and single matches.
- **Gold must be the binding constraint, not supply.** If both sides sit at the supply cap with spare gold, the loser of a
  fight rebuys everything next wave and the lane stalemates. Hence: small permanent income boosts (~0.04 tenths per gold),
  **paid when the unit spawns** (not when queued, so queue-then-refund can't farm income), **capped at `maxIncomeTenths`**
  (350 = 35 g/s; 0 = uncapped). Income ramps 19 → 35 g/s in about 3 minutes, then stays flat. Uncapped, it reached ~90 g/s
  by minute 15 and mirrors stalled; a 55 g/s cap still stalled 10/32. Levy gives none. The opener buys the best boost per
  gold among non-healers (halberdier).
- **Base towers** stop early rushes; their damage **fades between minutes 4.5 and 9.5** so late game turns decisive.
- **Damage variance (±15%, seeded)** keeps outcomes from being all-or-nothing, which also makes win rates tunable.
- **Siege block range** (`siegeBlockRange`, replaced the old siege priority): a unit in range of the enemy wall hits it only
  when no enemy is within `max(siegeBlockRange, its range)`. Too big and defenders respawning at the gate stall matches to the
  time limit (70 did; 30 doesn't); too small and attackers ignore the defenders. Attackers spread along `baseHalfWidth`.
- **Auto-Recruit** is a sim command (`autoRecruit`): at each wave horn the locked unit is bought with all spare gold and supply.
- **Lines, not a ball:** `lateralSteerPct` caps sideways chasing and `targetDepthWeight` makes units prefer the enemy in front
  of them; without both, every unit converges on one spot. Check with `scripts/z-probe.ts`.
- Counter-picking swings are what end matches: an AI that blends its army evenly causes mirror stalemates.
- Sim *mechanics* tests use `packages/sim/test/fixture.ts` (the plan's original numbers, towers off, no variance) so tuning the
  shipped JSON never changes what a mechanics test means. AI, golden and balance tests use the shipped content.

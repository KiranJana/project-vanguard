# Vanguard Phase 0 (Foundation) + Phase 1 (Classic) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a playable, nostalgic greybox-3D Skirmish match (one 10-unit faction vs a counter-picking AI) that runs on macOS and Windows. It's backed by a deterministic headless sim, a balance-tournament CLI and a crowd-rendering spike that proves 500 animated units hold 60 fps.

**Architecture:** An npm-workspaces monorepo. `@vanguard/sim` is a pure, deterministic TypeScript domain layer: `step(state, content, commands) → events` at 30 Hz, with no DOM or three.js. `@vanguard/content` is validated JSON data. `@vanguard/game` is the Three.js renderer, React HUD and Electron shell, and it only reads sim state. `@vanguard/tools` is the CLI for balance and validation. Playwright drives end-to-end, visual and performance checks.

**Tech Stack:** Node 26 LTS, TypeScript (strict), Vite, Vitest, fast-check, zod, Three.js (WebGL2, exact-pinned), `@three.ez/instanced-mesh`, React 19 + Zustand (HUD only), Electron + electron-builder, Playwright (+ Playwright MCP), tsx, ESLint (flat config).

**Spec:** `docs/specs/2026-12-04-vanguard-preproduction-design.md`

## Global Constraints

- $0 tooling only. No paid services, APIs or assets.
- Targets: macOS Apple Silicon (arm64, M3 16 GB is the performance floor) and Windows x64.
- `packages/sim` has no DOM, no three.js, no React, no Node built-ins and no zod: sim tsconfig `lib: ["ES2023"]`, `types: []`, plus ESLint `no-restricted-imports`.
- Determinism bans in `packages/sim/src`: `Math.random`, `Date`, `performance`, `Math.sin/cos/tan/atan2/pow/exp/log`, timers. Only `+ - * / Math.sqrt Math.floor Math.ceil Math.abs Math.min Math.max Math.round` on numbers.
- HP, gold, damage, supply and cost are integers. Positions may be floats.
- Fixed tick: **30 Hz**. All durations in sim and content are in **ticks**.
- All game data lives in JSON validated by zod. Rule changes go in JSON, not code, whenever a field exists.
- Every rules change gets a test. `npm run verify` must pass before any task is called done.
- Original names only. Nothing named, drawn or sounding like Miragine War. Art is CC0 (KayKit/Kenney/Quaternius).
- Three.js and `@three.ez/instanced-mesh` are pinned to **exact versions** (no `^`) in package.json.
- Single lane, one faction ("Iron Empire") in this plan.
- Line endings LF (`.gitattributes`). Binary assets go through Git LFS.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Window hidden or minimised, then restored**: `requestAnimationFrame` stalls and returns a huge delta. The game must auto-pause on `visibilitychange` and never catch up more than 5 ticks per frame (Task 11).
2. **Retina display (devicePixelRatio 2 on the M3)**: rendering at 4× the pixels tanks FPS. Pixel ratio is capped at 1.5, and resizing the window must not stretch the canvas (Task 11).
3. **An AoE wipe kills dozens of units in one tick**: survivors still pointing at dead target ids must re-target without crashing (Task 7).
4. **Packaged Electron app loading from `file://`**: absolute asset paths break and leave a black screen. Vite `base: './'`, with an Electron smoke test against the built app (Task 3).
5. **Ten rematches in a row**: GPU geometry and instance buffers leak and FPS decays. `renderer.info.memory.geometries` must stay flat across rematches (Task 12).

---

## File Structure

```
/                         package.json (workspaces, scripts), tsconfig.base.json, eslint.config.js,
                          vitest.config.ts, playwright.config.ts, .gitignore, .gitattributes, CLAUDE.md
packages/sim/src/         types.ts, rng.ts, hash.ts, state.ts, commands.ts, economy.ts, waves.ts,
                          spatial.ts, combat.ts, step.ts, view.ts, match.ts, replay.ts, index.ts
packages/sim/src/ai/      controller.ts, bots.ts, counter.ts
packages/sim/test/        *.test.ts (one per src module), golden/*.json
packages/content/         data/rules.json, data/units/iron-empire.json, data/factions/iron-empire.json,
                          src/schema.ts, src/load.ts, src/index.ts, test/content.test.ts
packages/tools/src/       balance.ts (CLI), tournament.ts, report.ts, validate-content.ts
packages/game/            index.html, vite.config.ts, src/main.ts, src/loop.ts, src/render/{scene.ts,units.ts,
                          projectiles.ts,camera.ts}, src/ui/{App.tsx,Menu.tsx,Hud.tsx,GameOver.tsx,store.ts},
                          src/debug.ts, electron/main.ts, electron-builder.yml,
                          spike/crowd.html, spike/crowd.ts, public/assets/kaykit/** (LFS)
e2e/                      shell.spec.ts, skirmish.spec.ts, crowd.spec.ts, electron.spec.ts
docs/                     playtest-log.md, specs/, superpowers/plans/
reports/                  balance-*.md, crowd-spike.md
```

## Shared Domain Types (defined in Task 5, used everywhere)

```ts
// packages/sim/src/types.ts
export type Side = 0 | 1;
export type Armor = 'light' | 'armored';
export interface UnitDef {
  id: string; name: string; role: string; hotkey: string; color: string; // color "#rrggbb"
  cost: number; supply: number; incomeBoostTenths: number;            // +0.1 g/s per point
  hp: number; armor: Armor; dmgVsLight: number; dmgVsArmored: number;
  cooldownTicks: number; range: number; speed: number;                // speed: lane units / second
  radius: number; projectileSpeed: number;                            // 0 = instant (melee)
  aoeRadius: number; heal: number;                                    // 0 = none
}
export interface Rules {
  tickHz: 30; startGold: number; baseIncomeTenths: number; incomeIntervalTicks: number;
  firstWaveTicks: number; waveIntervalTicks: number; supplyCap: number;
  laneLength: number; laneWidth: number; baseHp: number; baseFrontOffset: number;
  sightRange: number; timeLimitTicks: number; laneSlots: number[];
}
export interface FactionDef { id: string; name: string; roster: string[] }
export interface Content { rules: Rules; units: Record<string, UnitDef>; faction: FactionDef; hash: string }

export interface Unit {
  id: number; defId: string; side: Side; hp: number; maxHp: number;
  x: number; z: number; prevX: number; prevZ: number;
  cooldown: number; targetId: number; // -1 = none
  kills: number;
}
export interface Projectile {
  id: number; side: Side; ownerDefId: string; targetId: number;
  fromX: number; toX: number; z: number; fireTick: number; impactTick: number;
}
export interface PlayerState {
  gold: number; incomeTenths: number; incomeAcc: number;
  queue: string[]; supplyUsed: number; baseHp: number;
}
export interface BattleState {
  tick: number; rng: number; nextId: number; waveCountdown: number;
  players: [PlayerState, PlayerState];
  units: Unit[]; projectiles: Projectile[];
  winner: Side | 'draw' | null;
}
export type Command =
  | { type: 'queue'; side: Side; unitId: string }
  | { type: 'dequeue'; side: Side; unitId: string };
export type RejectReason = 'gold' | 'supply' | 'unknown-unit' | 'not-queued' | 'game-over';
export type SimEvent =
  | { type: 'spawn'; unitId: number }
  | { type: 'attack'; attackerId: number; targetId: number }          // targetId -1 = base
  | { type: 'projectile'; projectileId: number }
  | { type: 'hit'; targetId: number; amount: number }
  | { type: 'heal'; targetId: number; amount: number }
  | { type: 'death'; unitId: number; side: Side; defId: string; x: number; z: number }
  | { type: 'baseHit'; side: Side; amount: number }
  | { type: 'wave'; side: Side; count: number }
  | { type: 'rejected'; side: Side; reason: RejectReason }
  | { type: 'gameOver'; winner: Side | 'draw' };
```

---

# PHASE 0: Foundation

### Task 1: Monorepo, tooling, purity guards, CLAUDE.md

**Files:**
- Create: `package.json`, `tsconfig.base.json`, `eslint.config.js`, `vitest.config.ts`, `.gitignore`, `.gitattributes`, `CLAUDE.md`
- Create: `packages/{sim,content,game,tools}/package.json` + `tsconfig.json`
- Create: `packages/sim/src/index.ts` (exports `VERSION = '0.0.0'`)
- Test: `packages/sim/test/purity.test.ts`

**Interfaces:**
- Produces: workspace names `@vanguard/sim`, `@vanguard/content`, `@vanguard/game`, `@vanguard/tools`. Root scripts `lint`, `typecheck`, `test`, `verify` (later tasks append `validate:content`, `balance:smoke`, `e2e`).

- [ ] **Step 1: Machine prereqs.** Run `brew install git-lfs && git lfs install`. Expected: `Git LFS initialized.`
- [ ] **Step 2: Write the config files.** `.gitignore` per spec §6. `.gitattributes`: `* text=auto eol=lf`, plus `filter=lfs diff=lfs merge=lfs -text` for `*.glb *.gltf *.bin *.png *.jpg *.ogg *.wav *.mp3 *.hdr`. Root `package.json`: `"private": true`, `"type": "module"`, `"workspaces": ["packages/*"]`, `"engines": {"node": ">=26"}`. Base tsconfig: `strict`, `noUncheckedIndexedAccess`, `module`/`moduleResolution: "bundler"`, `target: "ES2023"`. The sim tsconfig overrides to `lib: ["ES2023"]`, `types: []`.
- [ ] **Step 3: Write `eslint.config.js`.** typescript-eslint recommended, plus a block for `packages/sim/src/**` with:
  - `no-restricted-imports`: patterns `three`, `three/*`, `react*`, `zod`, `node:*`, `@vanguard/game*`, `@vanguard/content*`
  - `no-restricted-globals`: `window document performance Date setTimeout setInterval requestAnimationFrame`
  - `no-restricted-properties`: `Math.random sin cos tan atan2 pow exp log`
- [ ] **Step 4: Write the failing purity test** (`packages/sim/test/purity.test.ts`):

```ts
import { ESLint } from 'eslint';
const eslint = new ESLint();
const lint = async (code: string) =>
  (await eslint.lintText(code, { filePath: 'packages/sim/src/__fixture.ts' }))[0]!.messages.map(m => m.ruleId);
test('sim may not import three', async () => {
  expect(await lint(`import * as T from 'three'; export const t = T;`)).toContain('no-restricted-imports');
});
test('sim may not use Math.random', async () => {
  expect(await lint(`export const r = Math.random();`)).toContain('no-restricted-properties');
});
test('sim may not touch document', async () => {
  expect(await lint(`export const d = document.title;`)).toContain('no-restricted-globals');
});
test('clean sim code passes', async () => {
  expect(await lint(`export const add = (a: number, b: number) => a + b;`)).toEqual([]);
});
```

- [ ] **Step 5: Run it.** `npx vitest run packages/sim/test/purity.test.ts`. Expected: FAIL until the deps (`npm i -D typescript eslint typescript-eslint vitest`) and config exist, then PASS.
- [ ] **Step 6: Write `CLAUDE.md`.** The architecture boundary (sim ↔ content ↔ game ↔ tools), the Global Constraints above, a "definition of done = `npm run verify` green", and a "game-dev ↔ SWE" glossary (tick = reducer step, content = config schema, replay = event log).
- [ ] **Step 7: Verify.** `npm run verify`. Expected: lint, typecheck and tests all pass.
- [ ] **Step 8: Commit.** `git add -A && git commit -m "chore: monorepo scaffold with sim purity guards"`

### Task 2: Agent tooling, assets, remote (USER CHECKPOINT)

**Files:**
- Create: `packages/game/public/assets/kaykit/` (LFS), `packages/game/public/assets/ASSETS.md` (source URL + licence per pack)

- [ ] **Step 1: Add the MCP servers.** `claude mcp add playwright -- npx @playwright/mcp@latest`, then the Context7 MCP. Before running it, check Context7's current install command on its official README. Verify with `claude mcp list`: both should be listed (they take effect after a session restart).
- [ ] **Step 2: Ask the user (outward-facing):** create a free **private GitHub repo** with `gh` for backup and Windows pulls? If yes: `brew install gh && gh auth login`, `gh repo create vanguard --private --source . --push`. If no: Windows gets builds over AirDrop, USB or a cloud drive.
- [ ] **Step 3: User downloads the CC0 packs** (free on itch.io, choose $0): KayKit *Character Pack: Adventurers*, *Skeletons*, *Character Animations*, and Kenney *Castle Kit*. Unzip them into `packages/game/public/assets/kaykit/` and `.../kenney/`. Claude writes `ASSETS.md` with each pack's URL and licence (CC0).
- [ ] **Step 4: Verify LFS tracking.** `git lfs ls-files | head`. Expected: the `.glb`/`.png` files are listed.
- [ ] **Step 5: Commit.** `git add -A && git commit -m "chore: add CC0 asset packs via LFS"`

### Task 3: Game shell (Vite + Three.js + Electron) with smoke e2e

**Files:**
- Create: `packages/game/{index.html,vite.config.ts,src/main.ts,src/render/scene.ts,src/debug.ts}`, `packages/game/electron/{main.ts,tsconfig.json}`, `packages/game/electron-builder.yml`, `playwright.config.ts`, `e2e/shell.spec.ts`, `e2e/electron.spec.ts`

**Interfaces:**
- Produces:
  - `createScene(canvas: HTMLCanvasElement): { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; dispose(): void }`. It renders a ground plane 50×6 world units and two base boxes. Constant `SIM_TO_WORLD = 0.05`.
  - `window.__vanguard` debug hook, installed when `import.meta.env.DEV` or `?debug` is set: `{ rendererInfo(): string; memory(): { geometries: number; textures: number } }`. Later tasks extend it.
  - Scripts: `dev` (vite), `build` (vite build + tsc electron), `app` (build + `electron .`), `dist:mac` (`electron-builder --mac dir zip --arm64`), `dist:win` (`electron-builder --win portable --x64`).

- [ ] **Step 1: Write the failing e2e** (`e2e/shell.spec.ts`):

```ts
test('scene renders on real GPU', async ({ page }) => {
  await page.goto('/?debug');
  await expect(page.locator('canvas')).toBeVisible();
  const r = await page.evaluate(() => (window as any).__vanguard.rendererInfo());
  expect(r).not.toMatch(/SwiftShader|llvmpipe|Software/i);
  await page.screenshot({ path: 'test-results/shell.png' });
});
```

  `playwright.config.ts`: `webServer: { command: 'npm run dev -w @vanguard/game', port: 5173 }`. On darwin, chromium `launchOptions.args: ['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist']`. Run `npx playwright install chromium` once.
- [ ] **Step 2: Run it.** `npx playwright test e2e/shell.spec.ts`. Expected: FAIL (no game package yet).
- [ ] **Step 3: Implement** `createScene`, `main.ts` and `debug.ts`. `vite.config.ts` sets `base: './'`. `rendererInfo` reads `WEBGL_debug_renderer_info` `UNMASKED_RENDERER_WEBGL`. Install `three` at an exact version.
- [ ] **Step 4: Run it.** Expected: PASS. Look at `test-results/shell.png`: the ground and two bases should be visible.
- [ ] **Step 5: Write the Electron e2e** (`e2e/electron.spec.ts`). Use `_electron.launch({ args: ['packages/game'] })` after `npm run build -w @vanguard/game`, then assert `window.firstWindow()` has a visible `canvas` (this covers Review Focus #4). `electron/main.ts` loads `dist/index.html` via `loadFile` when packaged and `VITE_DEV_SERVER_URL` otherwise. The window is 1600×900 with `backgroundColor '#1b1d23'`.
- [ ] **Step 6: Run it.** Expected: PASS.
- [ ] **Step 7: Package.** `npm run dist:mac -w @vanguard/game`. Expected: `packages/game/release/mac-arm64/Vanguard.app` opens. Then try `npm run dist:win` on the Mac. If electron-builder needs Wine, record that in `CLAUDE.md` and use Task 4's Windows path instead.
- [ ] **Step 8: Commit.** `git commit -am "feat(game): three.js shell, electron wrapper, smoke e2e"`

### Task 4: First Windows launch (USER CHECKPOINT)

- [ ] **Step 1:** Give the user the exact steps for their Windows PC:
  - Install Git for Windows and Node 26 LTS.
  - `git clone <repo>`, `cd vanguard`, `git lfs pull`, `npm ci`.
  - `npm run dist:win -w @vanguard/game`.
  - Run `packages/game/release/Vanguard*.exe`. SmartScreen will warn: choose **More info → Run anyway**.

  Without GitHub, use the zip built in Task 3 Step 7, copied over.
- [ ] **Step 2:** The user confirms the window shows the ground and two bases. Record their GPU name in `docs/playtest-log.md` (create it with headings `Date / Build / Machine / Notes / Wants`).
- [ ] **Step 3: Commit.** `git commit -am "docs: playtest log + windows launch verified"`. **Phase 0 exit: a window opens on both machines.**

---

# PHASE 1: Classic

### Task 5: Content package: types, schemas, Iron Empire data

**Files:**
- Create: `packages/sim/src/types.ts` (Shared Domain Types above), `packages/sim/src/hash.ts`
- Create: `packages/content/{src/schema.ts,src/load.ts,src/index.ts,data/rules.json,data/units/iron-empire.json,data/factions/iron-empire.json}`, `packages/tools/src/validate-content.ts`
- Test: `packages/content/test/content.test.ts`, `packages/sim/test/hash.test.ts`

**Interfaces:**
- Produces:
  - `fnv1a(str: string): string` (8-char hex) and `canonicalStringify(v: unknown): string` (sorted keys) in `@vanguard/sim`
  - `loadContent(): Content` and `parseContent(raw: { rules: unknown; units: unknown; faction: unknown }): Content` (throws `ContentError` whose message includes the zod path) in `@vanguard/content`. The schemas are written as `satisfies z.ZodType<UnitDef>` etc.
  - Root script `validate:content`

**Starting values** (Task 10 tunes them; the fields are fixed now):

`rules.json`: `tickHz 30, startGold 150, baseIncomeTenths 100, incomeIntervalTicks 30, firstWaveTicks 300, waveIntervalTicks 450, supplyCap 50, laneLength 1000, laneWidth 60, baseHp 3000, baseFrontOffset 40, sightRange 220, timeLimitTicks 36000, laneSlots [-24,-12,0,12,24]`

| id | name | role | key | cost | sup | inc⅒ | hp | armor | vsL | vsA | cd | range | spd | rad | proj | aoe | heal |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| levy | Levy | fodder | 1 | 30 | 1 | 3 | 80 | light | 8 | 4 | 30 | 12 | 32 | 6 | 0 | 0 | 0 |
| bowman | Bowman | ranged | 2 | 50 | 1 | 4 | 60 | light | 9 | 3 | 36 | 140 | 26 | 6 | 300 | 0 | 0 |
| shieldbearer | Shieldbearer | tank | 3 | 70 | 2 | 6 | 260 | armored | 6 | 6 | 40 | 12 | 22 | 8 | 0 | 0 | 0 |
| duelist | Duelist | anti-light | 4 | 80 | 2 | 6 | 120 | light | 22 | 6 | 24 | 14 | 36 | 6 | 0 | 0 | 0 |
| halberdier | Halberdier | anti-armor | 5 | 90 | 2 | 7 | 180 | armored | 7 | 24 | 42 | 22 | 24 | 7 | 0 | 0 | 0 |
| crossbowman | Crossbowman | ranged anti-armor | 6 | 110 | 2 | 8 | 90 | light | 6 | 30 | 60 | 170 | 22 | 6 | 420 | 0 | 0 |
| battlemage | Battlemage | aoe | 7 | 150 | 3 | 10 | 90 | light | 18 | 10 | 75 | 150 | 20 | 6 | 220 | 40 | 0 |
| cleric | Cleric | support | 8 | 120 | 2 | 8 | 100 | light | 3 | 3 | 45 | 120 | 22 | 6 | 0 | 0 | 18 |
| knight | Knight | shock | 9 | 200 | 4 | 14 | 420 | armored | 26 | 18 | 36 | 14 | 44 | 9 | 0 | 0 | 0 |
| juggernaut | Juggernaut | titan | 0 | 400 | 8 | 25 | 1400 | armored | 30 | 45 | 54 | 18 | 16 | 12 | 0 | 30 | 0 |

Colors: pick 10 distinct, readable hex values and record them in the JSON.

- [ ] **Step 1: Write the failing tests:**

```ts
test('loads Iron Empire with 10 units, roster order = hotkeys 1..0', () => {
  const c = loadContent();
  expect(c.faction.roster).toHaveLength(10);
  expect(c.faction.roster.map(id => c.units[id]!.hotkey).join('')).toBe('1234567890');
});
test('rejects a negative cost with a path', () => {
  const raw = rawFixture(); raw.units[0].cost = -1;
  expect(() => parseContent(raw)).toThrow(/units\.0\.cost/);
});
test('rejects a roster id that has no unit', () => {
  const raw = rawFixture(); raw.faction.roster.push('ghost');
  expect(() => parseContent(raw)).toThrow(/ghost/);
});
test('content hash is stable and changes when a stat changes', () => {
  const a = loadContent().hash, b = loadContent().hash;
  expect(a).toBe(b);
  const raw = rawFixture(); raw.units[0].hp += 1;
  expect(parseContent(raw).hash).not.toBe(a);
});
// hash.test.ts
test('canonicalStringify ignores key order', () => {
  expect(canonicalStringify({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe(canonicalStringify({ a: [2, { c: 2, d: 1 }], b: 1 }));
});
```

  (`rawFixture()` is a deep copy of the three JSON files.)
- [ ] **Step 2: Run.** `npx vitest run packages/content packages/sim/test/hash.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the schemas (all numbers integers ≥ 0, `cost`/`hp`/`cooldownTicks` ≥ 1, `armor` enum, `hotkey` a single char, `color` `/^#[0-9a-f]{6}$/`), `parseContent` (adds the cross-reference check and `hash = fnv1a(canonicalStringify({rules,units,faction}))`), `loadContent` (static JSON imports `with { type: 'json' }`), and the CLI `validate-content.ts` (exits 1 with the message on error).
- [ ] **Step 4: Run.** Expected: PASS. `npm run validate:content` prints `content ok <hash>`.
- [ ] **Step 5: Commit.** `git commit -am "feat(content): schemas and Iron Empire starting roster"`

### Task 6: Sim core: RNG, state, commands, economy, waves

**Files:**
- Create: `packages/sim/src/{rng.ts,state.ts,commands.ts,economy.ts,waves.ts,step.ts}`
- Test: `packages/sim/test/{rng,economy,commands,waves}.test.ts`

**Interfaces:**
- Consumes: `Content`, the types (Task 5)
- Produces:
  - `nextRandom(state: BattleState): number` (mulberry32 on `state.rng`, returns [0,1)) and `makeRng(seed: number): () => number` (standalone, for the AI)
  - `createBattle(content: Content, seed: number): BattleState`: gold = startGold, incomeTenths = baseIncomeTenths, baseHp = rules.baseHp, waveCountdown = firstWaveTicks
  - `applyCommand(state, content, cmd): SimEvent | null`: returns `{type:'rejected',…}` on failure, otherwise `null`. Queueing deducts gold, adds `supply` to `supplyUsed`, adds `incomeBoostTenths` to `incomeTenths`. Dequeueing refunds gold and supply but **not** income.
  - `step(state, content, commands: Command[]): SimEvent[]`: order is commands → economy → waves → (Task 7 systems) → `tick++`
  - Timing (pinned so the tests are exact): within a step, income is paid when `(tick + 1) % incomeIntervalTicks === 0`; `waveCountdown` decrements once per step and the wave fires in the step where it reaches 0; `tick++` comes last. Side 0's spawns go into `units` before side 1's.
  - Rules: income is paid every `incomeIntervalTicks` as `incomeAcc += incomeTenths; gold += floor(incomeAcc/10); incomeAcc %= 10`. At wave time, all queued units spawn for both sides at their base front (`side 0: x = baseFrontOffset`, `side 1: x = laneLength − baseFrontOffset`). Spawn `k` gets `z = laneSlots[k % len]` and `x` pushed back by `6 * floor(k / len)`. Melee spawns before ranged (`range ≤ 30` = melee). Then `waveCountdown = waveIntervalTicks`.

- [ ] **Step 1: Write the failing tests** (exact values from the starting data):

```ts
const c = loadContent();
test('rng is deterministic per seed', () => {
  const a = createBattle(c, 42), b = createBattle(c, 42);
  expect([nextRandom(a), nextRandom(a)]).toEqual([nextRandom(b), nextRandom(b)]);
});
test('income: 10 g/s base → +10 gold after 30 ticks', () => {
  const s = createBattle(c, 1); for (let i = 0; i < 30; i++) step(s, c, []);
  expect(s.players[0].gold).toBe(160);
});
test('fractional income accumulates: one levy (+0.3 g/s) → +103 gold after 10 s', () => {
  const s = createBattle(c, 1); step(s, c, [{ type: 'queue', side: 0, unitId: 'levy' }]);
  const g0 = s.players[0].gold; for (let i = 0; i < 300; i++) step(s, c, []);
  expect(s.players[0].gold - g0).toBe(103);
});
test('queue rejects when gold is short; gold never goes negative', () => {
  const s = createBattle(c, 1);
  const ev = step(s, c, [{ type: 'queue', side: 0, unitId: 'juggernaut' }]);
  expect(ev).toContainEqual({ type: 'rejected', side: 0, reason: 'gold' });
  expect(s.players[0].gold).toBe(150);
});
test('queue rejects past the supply cap of 50', () => { /* give 99999 gold, queue 51 levies → 51st rejected 'supply', supplyUsed 50 */ });
test('dequeue refunds gold and supply but keeps income', () => { /* queue+dequeue levy → gold 150, supply 0, incomeTenths 103 */ });
test('first wave at tick 300 spawns queued units at base fronts', () => {
  const s = createBattle(c, 1);
  step(s, c, [{ type: 'queue', side: 0, unitId: 'levy' }, { type: 'queue', side: 1, unitId: 'bowman' }]);
  for (let i = 1; i < 300; i++) step(s, c, []);
  expect(s.units.map(u => [u.side, u.defId, u.x])).toEqual([[0, 'levy', 40], [1, 'bowman', 960]]);
  expect(s.players[0].queue).toEqual([]); expect(s.waveCountdown).toBe(450);
});
```

- [ ] **Step 2: Run.** `npx vitest run packages/sim`. Expected: FAIL.
- [ ] **Step 3: Implement** the modules to the interfaces above.
- [ ] **Step 4: Run.** Expected: PASS. `npm run lint` is clean (purity rules).
- [ ] **Step 5: Commit.** `git commit -am "feat(sim): rng, economy, commands, waves"`

### Task 7: Sim combat: movement, targeting, attacks, projectiles, AoE, heal, bases, victory

**Files:**
- Create: `packages/sim/src/{spatial.ts,combat.ts}`, modify `step.ts`
- Test: `packages/sim/test/combat.test.ts`

**Interfaces:**
- Consumes: `step`, `createBattle`, `nextRandom` (Task 6)
- Produces:
  - `spawnUnit(state, content, side, defId, x, z): Unit` (exported for tests and the sandbox)
  - `buildIndex(units): { bySide: [Unit[], Unit[]] }`, sorted by x, ties broken by id
  - `nearestEnemy(index, unit, maxDx): Unit | null`: smallest |dx|, ties go to the lower id
- Behaviour per tick, in this order (and this order is the spec):
  1. Store prevX/prevZ.
  2. Rebuild the index.
  3. **Target:** keep the current target if it's alive and |dx| ≤ sightRange, else `nearestEnemy(sightRange)`. A cleric first picks the ally within range with the lowest hp/maxHp below 1.
  4. **Act:**
     - If the target is within `range` (|dx| ≤ range + target.radius), attack when cooldown is 0, then set cooldown = cooldownTicks.
     - Damage = target is light ? `dmgVsLight` : `dmgVsArmored`.
     - `projectileSpeed > 0` creates a projectile with `impactTick = tick + ceil(|dx| / projectileSpeed * 30)`. Otherwise damage applies now.
     - `aoeRadius > 0` hits every enemy with |x − target.x| ≤ aoeRadius.
     - Heal adds `heal`, capped at maxHp.
  5. **Base:** if there's no target and |x − enemyBaseFront| ≤ range, attack the base using `dmgVsArmored`.
  6. **Move:** otherwise move toward the target (or the enemy base front) by `speed / 30`, never past the stopping distance.
  7. **Projectiles:** resolve those whose `impactTick === tick`. If the target is dead the projectile fizzles, unless it has AoE, in which case it explodes at `toX`.
  8. **Deaths:** units with hp ≤ 0 are removed; free their supply and give the killer +1 kills.
  9. **Victory:** baseHp ≤ 0, or at `timeLimitTicks` the higher baseHp wins, with a tie as `'draw'`. Once `winner` is set, `step` is a no-op and commands get `'game-over'`.

- [ ] **Step 1: Write the failing tests:**

```ts
test('counters work: duelist beats levy faster than halberdier does', () => {
  expect(ticksToKill(c, 'duelist', 'levy')).toBeLessThan(ticksToKill(c, 'halberdier', 'levy'));
  expect(ticksToKill(c, 'halberdier', 'shieldbearer')).toBeLessThan(ticksToKill(c, 'duelist', 'shieldbearer'));
});
test('projectile fizzles if its target dies first', () => { /* bowman shot in flight, target removed → no hit event */ });
test('battlemage AoE hits every levy within 40', () => { /* 5 levies within 30 units → 5 hit events from one impact */ });
test('cleric heals the most-wounded ally in range', () => { /* two damaged allies → heal targets the lower ratio, +18 capped */ });
test('unopposed levy walks to the enemy base and damages it', () => { /* baseHit side 1 amount 4 (levy vsArmored) */ });
test('base at 0 hp ends the game; further steps are no-ops', () => { /* set baseHp 4, levy hits → gameOver winner 0; tick frozen */ });
test('time limit: higher base hp wins; equal = draw', () => { /* tick = timeLimitTicks-1, step → winner */ });
test('mass AoE wipe leaves no survivor pointing at a dead target', () => {   // Review Focus #3
  // 30 levies (side 1) clustered, 3 duelists (side 0) targeting them, a juggernaut AoE kills 30 in one tick
  // after the next step: every alive unit's targetId is -1 or the id of an alive unit; no throw
});
```

  (`ticksToKill(c, attacker, defender)` is a test helper: spawn one of each, adjacent, and step until death.)
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `spatial.ts` (sort with insertion sort for O(n) on nearly-sorted input, plus binary search) and `combat.ts`, and wire them into `step` in the order above.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat(sim): combat, projectiles, aoe, heal, bases, victory"`

### Task 8: Headless match runner, replays, golden tests, invariants, performance

**Files:**
- Create: `packages/sim/src/{match.ts,replay.ts,view.ts}`, `packages/sim/src/ai/controller.ts`
- Test: `packages/sim/test/{match,replay,invariants,perf}.test.ts`, `packages/sim/test/golden/*.json`

**Interfaces:**
- Consumes: `createBattle`, `step` (Tasks 6–7)
- Produces:
  - `PlayerView = { side; tick; gold; incomeTenths; supplyUsed; supplyCap; queue: string[]; waveCountdown; baseHp: [number, number]; own: Record<string, number>; enemy: Record<string, number>; enemyArmor: { light: number; armored: number } }` and `makeView(state, content, side): PlayerView`
  - `interface Controller { readonly name: string; decide(view: PlayerView, content: Content, rng: () => number): Command[] }`. It's called every 15 ticks; the AI rng is `makeRng(seed * 2 + side + 1)`.
  - `runMatch(content, seed, controllers: [Controller, Controller], opts?: { record?: boolean }): MatchResult` where `MatchResult = { winner: Side | 'draw'; ticks: number; finalHash: string; replay?: Replay; spent: [Record<string, number>, Record<string, number>] }`
  - `Replay = { seed: number; contentHash: string; commands: { tick: number; cmd: Command }[] }`
  - `replayMatch(content, replay): MatchResult`, which throws if `contentHash` doesn't match
  - `hashState(state): string` = `fnv1a(canonicalStringify(state))`

- [ ] **Step 1: Write the failing tests:**

```ts
test('same seed + controllers → identical final hash', () => {
  expect(runMatch(c, 7, [bot('levy'), bot('bowman')]).finalHash).toBe(runMatch(c, 7, [bot('levy'), bot('bowman')]).finalHash);
});
test('replay reproduces the match bit-exactly', () => {
  const r = runMatch(c, 9, [bot('duelist'), bot('halberdier')], { record: true });
  expect(replayMatch(c, r.replay!).finalHash).toBe(r.finalHash);
});
test('replay with changed content is refused', () => { /* alter a stat → throws /content hash/ */ });
test('golden replays still match', () => { /* for each golden/*.json: replayMatch(...).finalHash === file.expectedHash */ });
test('invariants hold for random command streams', () => {
  fc.assert(fc.property(fc.integer(), fc.array(fc.record({ tick: fc.nat(3000), side: fc.constantFrom(0, 1), unit: fc.constantFrom(...c.faction.roster), dq: fc.boolean() })), (seed, cmds) => {
    // run 3000 ticks applying cmds; after every step: gold ≥ 0, 0 ≤ supplyUsed ≤ 50, every hp integer and ≤ maxHp, no NaN x
  }), { numRuns: 200 });
});
test('perf: 1000 units, average step < 2 ms', () => { /* spawn 500 per side mid-lane, step 300 ticks, measure */ });
```

  (`bot(id)` is a test helper: a Controller that queues that unit whenever it can afford it.)
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** them. `runMatch` loops until `winner` is set. With `record`, it appends each accepted command with its tick. Create **3 golden files** by running fixed matchups with `record: true` and writing `{replay, expectedHash}` via a one-off script `npm run golden:update -w @vanguard/sim`. Document in CLAUDE.md that regenerating golden files is allowed only when a rules change is intended.
- [ ] **Step 4: Run.** Expected: PASS, with perf < 2 ms on the M3.
- [ ] **Step 5: Commit.** `git commit -am "feat(sim): match runner, deterministic replays, invariants, perf budget"`

### Task 9: AI controllers: random, spam, favour, counter

**Files:**
- Create: `packages/sim/src/ai/{bots.ts,counter.ts}`
- Test: `packages/sim/test/ai.test.ts`

**Interfaces:**
- Consumes: `Controller`, `PlayerView`, `runMatch` (Task 8)
- Produces:
  - `randomBot(): Controller` (buys a random affordable unit while gold ≥ 30)
  - `spamBot(unitId): Controller`
  - `favorBot(unitId, inner: Controller): Controller` (50% of purchase decisions buy `unitId`, the rest delegate to `inner`)
  - `counterBot(profile: CounterProfile): Controller` with `CounterProfile = { reserveFraction: number; randomness: number; scanEveryTicks: number }`. Presets: `EASY = randomBot()`, `NORMAL = counterBot({reserveFraction: 0.2, randomness: 0.25, scanEveryTicks: 300})`, `HARD = counterBot({reserveFraction: 0.1, randomness: 0.05, scanEveryTicks: 150})`.
- Counter scoring (decided here): for each affordable unit, with `lr = enemyArmor.light / max(1, total)`:

```
score = ((lr*dmgVsLight + (1-lr)*dmgVsArmored) * 30/cooldownTicks * (1 + aoeRadius/40) + heal*0.5 + hp/40) / cost
```

  Then multiply by `1 + randomness*(rng()*2-1)`. Buy the best while `gold > reserve`. With no enemies on the field, the bot favours income (the highest `incomeBoostTenths/cost`) until the second wave.

- [ ] **Step 1: Write the failing tests:**

```ts
test('counter AI beats random ≥ 80% over 50 seeds', () => {
  const wins = range(50).filter(s => runMatch(c, s, [HARD, randomBot()]).winner === 0).length;
  expect(wins).toBeGreaterThanOrEqual(40);
});
test('facing an all-armored army, counter picks halberdier or crossbowman', () => { /* view.enemyArmor = {light:0, armored:12}, gold 300 → first queue ∈ {halberdier, crossbowman} */ });
test('facing an all-light army, counter picks duelist or battlemage', () => { /* symmetric */ });
test('AI never issues a rejected command', () => { /* runMatch HARD vs NORMAL x10, count rejected events for both sides = 0 */ });
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the bots. Each one checks `view.gold` and `supplyCap − supplyUsed` before emitting commands.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat(ai): random, spam, favor and counter-picking controllers"`

### Task 10: Balance tournament CLI + first balance pass

**Files:**
- Create: `packages/tools/src/{tournament.ts,report.ts,balance.ts}`
- Modify: `packages/content/data/units/iron-empire.json` (tuning only)
- Test: `packages/tools/test/balance.test.ts`
- Output: `reports/balance-YYYY-MM-DD.md`

**Interfaces:**
- Consumes: `runMatch`, the bots, `loadContent`
- Produces:
  - `runTournament(content, { runs: number; workers: number }): BalanceResult` using `node:worker_threads`, one worker per CPU − 1
  - `BalanceResult = { mono: Record<string, Record<string, number>>; favor: Record<string, number>; counterVsRandom: number; medianMinutes: number; pass: boolean; failures: string[] }`
  - `renderReport(r): string` (Markdown with the matrix table and pass/fail per criterion)
  - Scripts: `balance` (`tsx packages/tools/src/balance.ts --runs 200`), `balance:smoke` (`--runs 4 --no-assert`, added to `verify`)
- Pass criteria (from the spec):
  - (a) `counterVsRandom` ≥ 0.80
  - (b) for every unit U, `favor[U]` (favorBot(U, NORMAL) vs NORMAL) is within [0.40, 0.60]
  - (c) in the mono matrix no unit beats every other unit ≥ 0.5, and every unit is beaten ≥ 0.65 by at least one other
  - (d) median NORMAL-vs-NORMAL match length is 8–12 minutes

  Sides alternate per seed to cancel any side bias.

- [ ] **Step 1: Write the failing test:**

```ts
test('tournament produces a full report', async () => {
  const r = await runTournament(loadContent(), { runs: 2, workers: 1 });
  expect(Object.keys(r.mono)).toHaveLength(10);
  expect(renderReport(r)).toMatch(/\| levy \|/);
  expect(typeof r.pass).toBe('boolean');
});
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the tournament, the report and the CLI. The CLI writes `reports/balance-<date>.md` and exits 1 if `!pass` (unless `--no-assert` is set).
- [ ] **Step 4: Run** `npm run balance`. Read `failures`, adjust **only the JSON stats**, and repeat until it passes. Re-run `npm test`, since the golden replays will change: regenerate them with `golden:update` and say why in the commit.
- [ ] **Step 5: Commit.** `git commit -am "balance: first pass — all criteria green" -- reports packages/content packages/sim/test/golden`

### Task 11: Game loop + greybox battle rendering

**Files:**
- Create: `packages/game/src/{loop.ts,render/units.ts,render/projectiles.ts,render/camera.ts}`, modify `src/main.ts`, `src/debug.ts`
- Test: `packages/game/test/loop.test.ts`, `e2e/skirmish.spec.ts` (render part)

**Interfaces:**
- Consumes: `createBattle`, `step`, `SimEvent`, `Controller` presets, `createScene` (Task 3)
- Produces:
  - `advanceClock(accMs: number, dtMs: number, speed: 1|2|3, paused: boolean): { ticks: number; accMs: number; alpha: number }` with `TICK_MS = 1000/30` and `MAX_CATCHUP_TICKS = 5` (excess time is dropped)
  - `class Battle { constructor(content, seed, ai: Controller); dispatch(cmd: Command): void; update(dtMs): SimEvent[]; state: BattleState; speed; paused; dispose(): void }`. The player is side 0.
  - `UnitRenderer`: one `InstancedMesh` of capsules per side (capacity 1200), coloured per instance by `UnitDef.color`, scaled by radius, positions interpolated from `prevX → x` by `alpha`. Side 1 is mirrored with a darker team tint. Hit flash for 4 frames, and dead units fade over 0.4 s via a short "corpse" list. Projectiles are small spheres lerped from `fireTick` to `impactTick`. The camera is an angled war-table view with wheel zoom and drag pan, clamped to the lane.
  - Pixel ratio = `min(devicePixelRatio, 1.5)`. On `resize` the renderer and camera update. On `visibilitychange` to hidden, `paused = true`.
  - The debug hook gains: `state()`, `dispatch(cmd)`, `setSpeed(n)`, `forceBaseHp(side, hp)`, `memory()`.

- [ ] **Step 1: Write the failing tests:**

```ts
// loop.test.ts
test('1 s at 1x over 60 frames → 30 ticks', () => {
  let acc = 0, ticks = 0;
  for (let f = 0; f < 60; f++) { const r = advanceClock(acc, 1000 / 60, 1, false); acc = r.accMs; ticks += r.ticks; }
  expect(ticks).toBe(30);
});
test('a 10 s stall is clamped to 5 ticks', () => expect(advanceClock(0, 10_000, 1, false).ticks).toBe(5));   // Review Focus #1
test('paused → 0 ticks', () => expect(advanceClock(0, 1000, 3, true).ticks).toBe(0));
test('3x speed triples ticks (within catch-up cap)', () => expect(advanceClock(0, 50, 3, false).ticks).toBe(4));
```

```ts
// e2e/skirmish.spec.ts (render part)
test('units appear after the first wave and fight', async ({ page }) => {
  await page.goto('/?debug&autostart=normal');
  await page.evaluate(() => { const v = (window as any).__vanguard; for (let i = 0; i < 5; i++) v.dispatch({ type: 'queue', side: 0, unitId: 'levy' }); v.setSpeed(3); });
  await page.waitForFunction(() => (window as any).__vanguard.state().units.length >= 5, null, { timeout: 15000 });
  await page.screenshot({ path: 'test-results/battle.png' });
});
test('hidden tab auto-pauses', async ({ page }) => { /* dispatch visibilitychange with document.hidden mocked → state().tick stops advancing */ });
test('HiDPI capped and resize keeps aspect', async ({ page }) => {                                                        // Review Focus #2
  /* page with deviceScaleFactor 2 → renderer pixelRatio 1.5; setViewportSize(800,600) → canvas.width/height ≈ 800*1.5/600*1.5 */
});
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** them. `?autostart=easy|normal|hard` skips the menu (for tests).
- [ ] **Step 4: Run.** Expected: PASS. Review `test-results/battle.png` (Claude reads the image): two coloured armies should meet mid-lane.
- [ ] **Step 5: Commit.** `git commit -am "feat(game): fixed-step loop, interpolated greybox battle rendering"`

### Task 12: HUD, menu, hotkeys, game over, rematch

**Files:**
- Create: `packages/game/src/ui/{App.tsx,Menu.tsx,Hud.tsx,GameOver.tsx,store.ts}`
- Test: `e2e/skirmish.spec.ts` (UI part)

**Interfaces:**
- Consumes: `Battle` (Task 11), `loadContent`
- Produces:
  - Zustand `useGame` store `{ screen: 'menu'|'battle'|'over'; difficulty: 'easy'|'normal'|'hard'; hud: HudSnapshot; result?: { winner; minutes; spent } }`, with `HudSnapshot = { gold; income: number /*g/s, one decimal*/; supplyUsed; supplyCap; waveSeconds; baseHp: [number, number]; queue: Record<string, number>; speed; paused }`. It's pushed from the loop at 10 Hz.
  - **Menu:** title "VANGUARD", Skirmish with Easy/Normal/Hard, and Quit (Electron only).
  - **HUD:** top bar (gold, +income/s, supply, wave countdown, both base HP bars). Bottom bar of 10 unit cards: name, cost, key, armor icon (L/A letter), a vsL/vsA mini-bar, and the queued count. Cards are disabled when unaffordable or over supply. A shake plus a "Not enough gold" toast on a rejected command.
  - **Hotkeys** use `event.code`: `Digit1..Digit0` queue, `Shift+Digit` dequeues, `Space` pauses, `Equal`/`Minus` change speed, `Escape` opens the pause menu (Resume / Surrender / Main menu).
  - **Game over:** Victory/Defeat, minutes played, units spent, and Rematch (same difficulty, new seed) plus Main menu.
  - `Battle.dispose()` frees all geometries, materials and instance buffers.

- [ ] **Step 1: Write the failing e2e tests:**

```ts
test('menu → skirmish → hotkey queues a levy and spends 30 gold', async ({ page }) => {
  await page.goto('/?debug'); await page.getByRole('button', { name: 'Normal' }).click();
  const g0 = await page.evaluate(() => (window as any).__vanguard.state().players[0].gold);
  await page.keyboard.press('Digit1');
  await expect.poll(() => page.evaluate(() => (window as any).__vanguard.state().players[0].gold)).toBe(g0 - 30);
  await expect(page.getByTestId('card-levy')).toContainText('1');
});
test('space pauses the wave timer', async ({ page }) => { /* press Space; tick unchanged after 1 s */ });
test('defeat screen and rematch', async ({ page }) => { /* forceBaseHp(0, 1) + enemy levy queued, 3x → "Defeat" visible → Rematch → HUD visible, tick < 60 */ });
test('10 rematches do not leak GPU memory', async ({ page }) => {                                  // Review Focus #5
  /* record memory().geometries after the 1st match start; loop 10× forceBaseHp(1,0)+Rematch; final geometries ≤ first + 2 */
});
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the UI (React overlay `position: fixed` over the canvas, `pointer-events` only on the panels). Use a chunky, readable fantasy style with a Google Font served locally from `public/fonts` (no network at runtime).
- [ ] **Step 4: Run.** Expected: PASS. Add `e2e` to the root scripts (it isn't in `verify`, because it needs a GPU).
- [ ] **Step 5: Commit.** `git commit -am "feat(ui): menu, HUD, hotkeys, game over, rematch"`

### Task 13: Crowd-rendering spike (500 animated KayKit units)

**Files:**
- Create: `packages/game/spike/{crowd.html,crowd.ts}`, `e2e/crowd.spec.ts`
- Output: `reports/crowd-spike.md`

**Interfaces:**
- Produces: `window.__spike = { ready: boolean; result?: { avgFps: number; p95FrameMs: number; renderer: string; instances: number } }`. The page reads `?n=500`.

- [ ] **Step 1:** List the files in `public/assets/kaykit/`. Choose one humanoid model (prefer a knight-like character) plus the walk and one attack clip from the Character Animations pack, and record the filenames in the spike report.
- [ ] **Step 2: Write the failing e2e:**

```ts
for (const n of [500, 1000]) test(`crowd ${n} @ ≥58 fps on real GPU`, async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(`/spike/crowd.html?n=${n}`);
  await page.waitForFunction(() => (window as any).__spike?.result, null, { timeout: 60000 });
  const r = await page.evaluate(() => (window as any).__spike.result);
  expect(r.renderer).not.toMatch(/SwiftShader|llvmpipe|Software/i);
  if (n === 500) expect(r.avgFps).toBeGreaterThanOrEqual(58);   // 1000 is informational
});
```

- [ ] **Step 3: Run.** Expected: FAIL.
- [ ] **Step 4: Implement** with `InstancedMesh2` and `initSkeleton`/`setBonesAt`. Give each instance a random animation phase, half walking and half attacking, spread over a 50 × 6 lane, with frustum culling on. Measure 600 frames after a 120-frame warm-up. Exact-pin the package version.
- [ ] **Step 5: Run.** If 500 is under 58 fps, try the fallbacks in order: bone-count/LOD reduction, updating bones at 30 Hz with interpolation, then vertex-animation-texture baking. Record each attempt and its numbers.
- [ ] **Step 6:** Write `reports/crowd-spike.md`: the approach chosen for Phase 2, the numbers at 500 and 1000, and the renderer string.
- [ ] **Step 7: Commit.** `git commit -am "spike: 500 animated instanced units — <result>"`

### Task 14: Phase 1 release + playtest (USER CHECKPOINT)

- [ ] **Step 1:** `npm run verify && npm run e2e`. Expected: all green.
- [ ] **Step 2:** `npm run dist:mac -w @vanguard/game` on the Mac, and the Windows build per Task 4. The user plays at least 3 Skirmishes on each machine (Easy, Normal, Hard).
- [ ] **Step 3:** Log the notes in `docs/playtest-log.md`: fun, frustration, match length, which units felt useless, FPS feel.
- [ ] **Step 4: Commit.** `git commit -am "release: phase 1 classic"`, then tag `v0.1.0`.
- [ ] **Phase 1 exit:** a full Skirmish is playable and can be won or lost on both OSes, the balance report passes, and the crowd spike holds ≥ 58 fps at 500 units. The playtest notes then shape the Phase 2 plan.

# Project Vanguard — Pre-Production Package & Phased Plan

## Context
You want a personal, offline game in the Miragine War style: lane battles, wave timer, gold income and Light/Armored counters. It should feel like those games did, but play like it was made in 2026. You want to play it any time without getting bored, and you want the "100x" claim to hold for systems, modes and AI as well as graphics. You're a software engineer who wants **a game to play, not a course in game dev**. Claude builds it and you play-test. Constraints: **$0 tooling**, runs on **macOS (Apple Silicon M3, 16 GB) and Windows** (you have a Windows PC), and it's built in **phases**, each ending in something playable.

The project folder holds only `context.txt` (the earlier brainstorm), so there's no code to reuse. Nothing is installed yet beyond Git, Node 26, Homebrew, Python, VS Code and Xcode.

The design copies the genre's mechanics only. Unit names, factions, art and audio are all original or CC0. Nothing is lifted from Miragine War itself.

---

## 1. Critical audit of `context.txt`

| Claim in context.txt | Verdict |
|---|---|
| Unity 6 is the best engine | **Challenged** for this user (see §2). Good engine, wrong fit for "Claude does everything, I just play". |
| `unity mcp configure claude` | **Outdated.** The AI Assistant MCP was deprecated in Nov 2026. It's now Unity CLI plus the official `unity-agent-plugin` (skills, no MCP). |
| Sprixen MCP for icons | **Unverifiable.** Dropped. Use game-icons.net (free) instead. |
| Meshy MCP + Mixamo pipeline | **Not free and fragile.** The Meshy API needs a Pro plan, its lowpoly model retired Oct 30 2026 and meshy-7 retires Dec 31 2026. Mixamo is unmaintained and flaky. |
| "Ragdolls on every death, true physics" with 300–1,000 units | **Trap.** A physics engine can't decide outcomes in a deterministic sim at that unit count. Physics is **cosmetic only**, in the render layer. |
| 300–1,000 animated 3D units "run effortlessly" | **Trap.** Standard skinned animation tops out at dozens of units. You need GPU-instanced skinning or baked vertex-animation textures, and a spike must prove it in Phase 1. |
| Headless sim core + thin view + JSON data | **Validated.** This is the best idea in the file, and we keep it. |
| Cross-compiling Windows builds from Mac | **Unity trap.** IL2CPP Windows builds can't be made on macOS, and Mono is being removed in Unity 6.8. Avoided entirely by the stack below. |
| "3–5 weekends" | Plausible for the core. The full "100x" vision is more like 6 phases of steady sessions. |

---

## 2. The stack decision (my call, with reasons)

**Chosen: TypeScript + Three.js (WebGL2) + Vite, packaged as a desktop app with Electron.** Everything is free and open source.

Why it beats Unity for *you*:
- **Claude can close the loop alone.** Code, tests, balance simulations, *and visual checks* (Playwright screenshots and FPS readings) all run from the terminal. Unity needs its editor open, has dialogs that need clicking, and stores scenes and prefabs in YAML that agents mishandle.
- **Mac vs Windows stops being a question.** Electron ships the same Chromium on both, so one codebase behaves the same on both machines. No Metal/DirectX shader issues and no IL2CPP.
- **Zero install weight.** Node is already on your Mac. Unity needs an account, a large editor install, and is mid-way through a runtime migration (Mono → CoreCLR in 6.8).
- **Crowds are solved.** `@three.ez/instanced-mesh` (InstancedMesh2) supports skinned instancing and has a 3,000-animated-unit demo. The fallback is vertex-animation-texture baking at load time.
- **TypeScript is Claude's strongest language**, and the "pure domain layer" maps directly onto how you already think as a software engineer.

What we give up: no visual editor, and fewer turnkey "game engine" features. For a single-lane game, every one of those (particles, post-processing, audio, UI) is a well-known library.

### 2D or 3D? → **3D low-poly from day one, plus a "Retro 2D" camera**
- Free CC0 3D packs (KayKit) come **rigged, with about 75 shared animations on one skeleton**. In practice that's *less* work than finding consistent 2D sprite sheets for 10+ units.
- Phase 1 uses coloured capsules, so 3D costs nothing extra early on.
- **Nostalgia feature:** a toggleable *Retro View*. It switches to a side-on orthographic camera, adds a pixelation and limited-palette filter, and swaps in chiptune sound effects, so it looks like a 2010 Flash game. You get the 2D feel and the 3D wow from the same engine.

### Is Mac or Windows easier to build for? → **Build on the Mac, play on both**
- Your Mac is the build machine because Claude Code, Playwright and the tests run there. Day to day you play in the browser or in the Mac Electron app.
- To build for Windows, run `git pull && npm ci && npm run dist:win` on your Windows PC. That gives a portable `.exe` with no installer. Optionally, free GitHub Actions can build it automatically.
- Performance target: the **M3's integrated GPU**, which is very likely the weaker machine, so Windows should run as well or better.
- Unsigned-app prompts are a one-time click on each OS ("Open Anyway" on Mac, "Run anyway" for Windows SmartScreen). There's no notarization, since it's for personal use.

---

## 3. Architecture (game dev mapped to software engineering)

```
vanguard/                      npm workspaces monorepo
├─ packages/sim/       DOMAIN LAYER. Pure TS, no DOM, no three.js (tsconfig lib has no "dom"; ESLint bans imports)
│   state.ts           BattleState: struct-of-arrays unit storage (an ECS-lite "table")
│   step.ts            step(state, commands[]) -> state'   (pure reducer, fixed 30 Hz tick)
│   systems/           economy, waves, movement, targeting, combat, status, projectiles, abilities, AI
│   rng.ts             seeded PRNG (no Math.random, Date.now or Math.sin in the sim; all lint-banned)
├─ packages/content/   DATA. JSON + zod schemas: units, factions, relics, commanders, maps, mutators, AI profiles
├─ packages/game/      PRESENTATION + APP. three.js renderer, audio, React HUD/menus, input, saves, Electron shell
├─ packages/tools/     CLI: balance tournaments, content validator, replay verifier, asset optimizer
└─ e2e/                Playwright: smoke play, screenshots, FPS budget
```

- **Game loop = fixed-step reducer plus an interpolating view.** The sim advances in 33 ms ticks. The renderer runs at display rate and interpolates between the last two snapshots. It's the same idea as event-sourcing: the state is a function of the seed plus the timestamped commands.
- **Determinism:** HP, gold and damage use integers, the PRNG is seeded, and iteration order is fixed. That gives you **replays and battle reports almost for free**: store `{seed, contentHash, commands[]}` and the whole battle can be replayed.
- **Collision:** no physics engine in the sim. Units are circles on a 2D lane plane with a uniform-grid spatial hash and simple separation and engagement rules. Projectiles are simulated with analytic travel times, so arcs are only drawn, not simulated. Flying corpses, debris and arrows stuck in shields are **render-only effects** that never feed back into the sim.
- **State management:** the sim owns the truth. The view and UI subscribe to read-only snapshots, and the UI sends commands. React (with Zustand) is used for the HUD and menus only, never per unit.
- **Content is data:** relics, powers and mutators are written in a small JSON **effect vocabulary**, e.g. `{on:"death", filter:{armor:"light"}, every:5, effect:{spawn:"skeleton"}}`, built on a stat-modifier pipeline. Named TypeScript handlers cover anything the vocabulary can't express. Vite hot-reloads the JSON, so stat tweaks show up live in the sandbox.
- **Saves:** versioned JSON with migrations. Electron writes to the OS user-data folder, and the browser fallback uses localStorage.

### Automated testing from the CLI
| Layer | Tool | Purpose |
|---|---|---|
| Rules unit tests | Vitest | damage matrix, economy formulas, effect vocabulary |
| Property tests | fast-check | invariants: gold ≥ 0, supply ≤ cap, no NaN, the sim always terminates |
| Golden replays | Vitest | recorded battles must reproduce a known final-state hash (regression net) |
| **Balance tournaments** | `npm run balance` (Node) | thousands of headless AI-vs-AI matches in seconds, producing a unit win-rate and cost-efficiency matrix that flags outliers outside 40–60% |
| Visual / perf smoke | Playwright (+ Playwright MCP for Claude) | runs a scripted battle, takes screenshots for Claude to review, asserts an FPS budget with N units |
| Content | zod validator | every JSON file is valid before the game starts |

---

## 4. Game design: what makes it "100x"

**Pillars:** (1) *The nostalgic core is sacred*: wave horn, gold ticking, "will my reinforcements make it?" (2) *Every wave is a decision*, with no passive waiting. (3) *The AI is smart, not a cheater.* (4) *Endless variety*: no two sessions play the same. (5) *Spectacle*: a living miniature war-table you want to watch.

### Core (Phase 1, faithful to the genre)
A single lane with two bases. Gold ticks in and the wave timer counts down. You queue unit types, and buying units raises your income. There's a supply cap and split damage (vs Light / vs Armored). The original **Iron Empire** roster has 10 units, from Levy fodder through Bowman, Shieldbearer, Duelist, Halberdier, Crossbowman, Battlemage, Cleric and Knight up to Juggernaut. Game speed is 1x/2x/3x, and you can pause any time.

### The "wow" feature set
**Tactics (every wave matters)**
- Formations for each wave: Phalanx, Wedge or Scatter.
- **Commander Powers:** 3 slots, charged by "Valor" from kills. Examples: Meteor, Rally Banner, Overdrive (spawn now).
- **Status combos:** Chill + Heavy hit = Shatter, Oil + Fire = Inferno, Wet + Lightning = Chain.
- Lane terrain: a **central ridge** (+30% range for ranged units that hold it) and a **mid-lane shrine** (capture it for bonus income).
- **Veterancy and named heroes:** surviving units rank up. The top veteran gets a generated name and a kill count ("Sir Brannoc, 47 kills"), and fallen heroes go on a memorial wall. This creates your own stories over time.
- **Destructible bases:** gate, then towers, then keep. Losing the gate moves the enemy's forward spawn up.

**Smart (AI and insight)**
- **Counter-scanning AI:** it reads your army mix every few seconds and drafts counters with the same gold rules you play by.
- **AI personalities:** Turtle, Rusher, Economist, Counter-Picker, Chaos. Difficulty comes from *intelligence and personality*, never from bonus gold.
- **"Enemy Intel" ticker:** it shows the AI's reasoning ("Enemy commander spots your Bowmen, mustering cavalry"). You can see why it's doing things, and it teaches you the counters as you play.
- **Nemesis generals:** named AI rivals that remember your past strategies. They adapt to the openings you favour and taunt you about your last match. This runs offline from rules, with no LLM involved.
- **Battle Report:** gold, army-value and damage graphs, an automatically detected "turning point", and a **replay with a scrubbable timeline** plus an auto "moment of the match" cinematic.
- An optional **Advisor** that hints at counters.

**Modes (play whenever, never bored)**
- **Skirmish:** classic 8–12 minute matches with configurable rules (the nostalgia mode).
- **Conquest:** a roguelike run of about 45–60 minutes across a branching map with battles, elites, events, shops and bosses. You **draft relics** between battles and can save at any point.
- **Meta-progression:** unlock units, commanders and factions, plus Ascension difficulty tiers.
- **Daily and Weekly Challenge:** a date-seeded run with mutators, ranked against your own past scores (fully offline).
- **Endless Gauntlet:** escalating waves with stacking mutators.
- **War Table (spectate):** AI vs AI with personalities, plus betting with play money, for a lazy evening.
- **Sandbox Lab:** god mode, a spawn brush, time scale from 0.1x to 4x, a live stat editor, and *"simulate 1,000 battles"* with a win-rate chart.
- **Scenarios:** hand-made puzzle battles ("hold 3 minutes with 400 gold").

**Spectacle (juice)**
A tilt-shift "miniature diorama" look, a camera that zooms from the war-table down to eye level, hit-stop and slow-motion on big impacts, screen shake, damage numbers, arrows sticking into things, flying debris, the base crumbling in stages, **adaptive music** that adds layers as the fighting intensifies, a day/night cycle, and **Retro View**.

**Factions:** 1 at the start (Iron Empire), growing to 4 asymmetric factions: Iron Empire, Crimson Coven (undead/night), Clockwork Syndicate (elite constructs), Wild Verdant (swarm and poison).

### Core data models (high level)
- `UnitDef` {id, faction, cost, supply, incomeBoost, hp, armor: light|armored|construct, dmgVsLight, dmgVsArmored, attackRate, range, speed, role, tags[], abilities[], model, anims}
- `FactionDef` {id, roster[], commanders[], passives[], palette}
- `CommanderPowerDef` {id, valorCost, cooldown, targeting, effects[]}
- `RelicDef` / `MutatorDef` {id, rarity, modifiers[], triggers[] (effect vocabulary)}
- `MapDef` {laneLength, width, zones[ridge|shrine|chokepoint], baseLayout, weather?}
- `AIProfile` {personality weights, scanInterval, savingBehavior, aggression}
- `BattleState` {tick, rng, players[{gold, income, supply, queue, valor, base}], units SoA, projectiles, statuses, zones}
- `RunState` {seed, mapNodes, currentNode, relics, roster, gold, heroes}
- `SaveProfile` {version, unlocks, stats, nemesisMemory, dailyBests, settings}
- `Replay` {seed, contentHash, commands[{tick, player, cmd}]}

---

## 5. Phases (each ends in something you can play)

| Phase | Name | What you get | Exit criteria |
|---|---|---|---|
| **0** | Foundation | Repo, tooling, CLAUDE.md rules, MCPs, CC0 assets downloaded, an empty Electron window opening on **both** Mac and Windows | `npm test`, `npm run dev` and `npm run dist:win` all work, and the window opens on Windows |
| **1** | Classic + Battlefield | The core game: economy, waves, Light/Armored matrix, 10-unit roster, a counter AI, Skirmish mode, balance CLI, golden replays. **Battlefield redo (after the first playtest):** a side-on battle-line view that fills the whole screen, KayKit units with animations, true 2D clashes (collision, battle lines), army stances (Advance / Hold / Fall back), a free camera with follow-the-front, faster pacing, a procedural castle-and-terrain map, combat feedback (HP bars, sparks, projectiles), and a redesigned HUD | You can play and win or lose a full Skirmish, and it reads as a war rather than a few blobs. Balance report has no unit outside 40–60%. ≥ 60 fps at 1080p with 200 model units on the M3 |
| **2** | Beautiful | Polish on the Phase 1 battlefield: tilt-shift, particle polish, SFX and music, hit-stop, more destructible base stages, Retro View, a Kenney/Quaternius prop pass | Playwright screenshot review passes, and ≥ 60 fps at 1080p with 600 units on the M3 |
| **3** | Smart | Formations, Commander Powers, status combos, ridge and shrine, veterancy and named heroes, AI personalities with the Intel ticker, Battle Report and replays | Each AI personality beats a naive bot more than 80% of the time, replays verify bit-exact, and you can feel the difference between personalities |
| **4** | Endless | Conquest roguelike (map, 40+ relics, events, shop, bosses), meta-progression, Daily/Weekly challenges, Endless Gauntlet, mutators, save and continue | A full run is completable and resumable after quitting, and the daily seed is identical on Mac and Windows |
| **5** | Vast | Factions 2–4, weather and day/night, Nemesis generals, War Table spectate and betting, full Sandbox Lab, Scenarios | Cross-faction balance matrix within 40–60%, Nemesis memory persists across sessions |
| **6** | Beyond (optional) | Multi-lane maps, gamepad support, WebGPU upgrade, 1,000+ units via LOD and impostors, optional AI-generated custom units (free tiers or open models via Blender MCP) | Picked from your play-testing notes |

The rule for every phase: **play it before moving on.** Your play-testing notes go into `docs/playtest-log.md` and drive the next phase's priorities.

---

## 6. Repo and Git setup
- `git init`, with GitHub as an optional private remote (free) for backup and Windows builds via Actions.
- **Git LFS** for `*.glb *.gltf *.png *.jpg *.ogg *.wav *.hdr`. Everything else (code and JSON content) is plain text that diffs and is easy for agents to read. There are no binary scene files, because scenes are code and JSON.
- `.gitignore`: `node_modules/ dist/ release/ .vite/ coverage/ playwright-report/ test-results/ *.log .DS_Store Thumbs.db .env*`
- `.gitattributes`: `* text=auto eol=lf` plus the LFS patterns, so Windows checkouts don't break line endings.
- Paths: use `path.join`/`URL` everywhere and never hardcode `/`. Saves go through Electron's `app.getPath('userData')`.
- Input: keyboard and mouse with remappable hotkeys (Mac ⌘ vs Windows Ctrl handled by Electron accelerators). Gamepad comes in Phase 6.
- `CLAUDE.md` enforces: sim purity (no DOM or three.js imports), determinism bans, content changes through JSON plus schema, every rules change gets a test, `npm run verify` (lint + typecheck + test + balance smoke) before calling anything done.

---

## 7. Pre-build prerequisites checklist (all free)

**Mac (build machine)**
- [x] Node 26 LTS, Git, Homebrew, VS Code (already installed)
- [ ] `brew install git-lfs && git lfs install`
- [ ] `npx playwright install chromium` (done during Phase 0)
- [ ] Playwright MCP: `claude mcp add playwright -- npx @playwright/mcp@latest` (lets Claude see and play the game)
- [ ] Context7 MCP (current docs for Three.js, Electron and other libraries): `claude mcp add context7 -- npx -y @upstash/context7-mcp`, command to be checked in Phase 0
- [ ] Optional: `brew install gh` + `gh auth login` (GitHub backup and Actions)
- [x] Claude Code plugin `superpowers` (already installed: planning, TDD, verification workflows)

**Windows PC (play and test machine)**
- [ ] Git for Windows (with LFS) and Node 26 LTS, *or* nothing at all if you use GitHub Actions builds
- [ ] Up-to-date GPU drivers

**Free CC0 assets (about 10 minutes of clicking on itch.io / Kenney, Phase 0)**
- KayKit: Adventurers, Skeletons, Character Animations (shared rig, CC0)
- Kenney: Castle Kit, Nature Kit, Particle Pack, UI Pack, Impact/RPG audio (CC0)
- Quaternius: Universal Animation Library (CC0, backup)
- game-icons.net (CC BY 3.0) for unit, relic and power icons. Poly Haven (CC0) for lighting HDRIs. OpenGameArt CC0 for music. jsfxr for retro SFX.

**Explicitly not needed:** Unity, Unreal, Blender (until optional Phase 6), Meshy, Mixamo, or any paid tool.

---

## 8. Decision gate (approving this plan signs off on these)
1. **Stack:** TypeScript + Three.js + Electron instead of Unity, for an agent-driven, $0, identical-on-both-OS workflow.
2. **Visuals:** 3D low-poly from day one (greybox first), with Retro View providing the 2D nostalgia. No separate 2D version.
3. **Platform:** build on the Mac, play on both. Windows `.exe` built on your Windows PC (or via Actions).
4. **Scope:** single lane with terrain zones until Phase 6. One faction until Phase 5.
5. **Originality:** genre mechanics only, with an original roster and names and CC0 art.

## 9. After approval
1. `git init`, then save this package as `docs/specs/2026-12-04-vanguard-preproduction-design.md`.
2. Write the detailed Phase 0 + Phase 1 implementation plan (task-by-task, test-first).
3. Run Phase 0 setup: installs, MCPs, scaffold, asset drop, and the first Windows launch check.

## Verification (how we'll know each phase works)
- `npm run verify` runs lint, typecheck, Vitest unit/property/golden tests, and a 200-match balance smoke test.
- `npm run balance -- --runs 5000` produces the win-rate matrix report (Markdown and charts) in `reports/`.
- `npm run e2e` has Playwright launch the game, play a scripted battle, save screenshots for Claude to review and assert the FPS budget.
- Manual: you play the phase's build on the Mac, then on Windows via the portable `.exe`, and log notes in `docs/playtest-log.md`.

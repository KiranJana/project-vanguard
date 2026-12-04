# Crowd-rendering spike — 2026-12-04

**Verdict: PASS.** 500 animated KayKit knights hold **60 fps** (the display cap) on the M3, and so do 1000.

| Instances | avg fps | p95 frame | CPU per frame (poses + render submit) | Renderer |
|---|---|---|---|---|
| 500 | 60.0 | 16.7 ms | 2.58 ms | ANGLE Metal Renderer: Apple M3 |
| 1000 | 60.0 | 16.8 ms | 2.88 ms | ANGLE Metal Renderer: Apple M3 |

1920×1080 viewport, pixel ratio 1.5, shadows on, 600 frames measured after a 120-frame warm-up (`npx playwright test e2e/crowd.spec.ts`).
fps is capped by vsync, so the CPU column is the real headroom: about 14 ms of a 16.7 ms frame is still free at 1000 units.

## What was used
- Model: `public/assets/kaykit/adventurers/Knight.glb` (CC0, 41-joint rig, 76 clips). The 8 skinned body parts
  (Helmet, Cape, ArmLeft/Right, Body, Head, LegLeft/Right) are merged into one geometry: one material, one draw call.
- Clips: `Walking_A` and `1H_Melee_Attack_Chop`, half the crowd on each.
- Library: `@three.ez/instanced-mesh` **0.3.16** (exact pin): `InstancedMesh2` + `initSkeleton`, with per-instance frustum culling.

## Approach chosen for Phase 2: pose buckets
Running one AnimationMixer per unit does not scale. Instead, each clip gets **12 phase buckets**. Each frame the mixer evaluates
12 × 2 = 24 poses (41 bone matrices each), and every instance's bone-texture slot is filled with a `Float32Array.set` copy
of its bucket's pose. CPU cost becomes O(buckets × bones) + O(N × memcpy), which is why going from 500 to 1000 units costs only 0.3 ms.
Fallbacks (bone LOD, 30 Hz bone updates, vertex-animation textures) were **not needed**.

## Notes for Phase 2
- Some helmet and weapon/shield meshes are rigid nodes parented to bones, not skinned, so the spike drew knights without
  weapons. To add them, bake each into the merged skin with weight 1 on its parent bone (head / hand) at load time.
- In-game, buckets become per (unit type × animation state). Attack clips should start on the sim's `attack` event, by
  snapping a unit to the bucket nearest its swing start.
- Side colour can use `InstancedMesh2.setColorAt` (per-instance tint) on top of the shared texture.

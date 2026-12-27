# Highways Web

## Vision
An independent browser-based road-network engineering and traffic-management simulation built with Three.js, Vite, and vanilla JavaScript. Players design road networks, configure directional lanes and junctions, construct grade-separated infrastructure and railways, connect destinations, run deterministic traffic simulations, inspect bottlenecks, and optimize networks to satisfy scenario objectives or sandbox goals.

Inspired by publicly documented concepts in the *Highways & Co.* category, with 100% original code, procedural/CC0 assets, and original scenarios.

## Target Runtime & Hardware Budget
- Windows desktop browsers with WebGL2
- Development baseline: Intel Core i5 11th gen, NVIDIA RTX 3050 4 GB VRAM, 8 GB DDR4 RAM
- Stack: ES Modules, Three.js `^0.180.0`, Vite `^7.1.12`, Node `node:test`

## Verified Existing Baseline (Commit `9696b32`)
- **Task 01 (`4cd684e` + `b54638b`):** Modular road geometry engine (`src/road/`), endpoint/mid-road snapping, XZ intersection detection, triangulated T/four-way/multi-way junctions with Bezier curb fillets, flat quad-ribbon markings, stop lines, crosswalks, instanced studs, select/delete, undo/redo, clear, budget.
- **Task 02 (`7b8beb2`):** GLTF-ready asset pipeline (`src/assets/`), procedural fallbacks (6 vehicle categories, instanced vegetation, 5 building archetypes, roadside props), lake-safe placement, dynamic road clearance, procedural PBR terrain/asphalt/water textures, `WASD`/`Q`/`E`/`Shift` camera (`src/camera/CameraController.js`), `Low`/`Medium`/`High` presets (`src/config/graphics.js`).
- **Task 03 / 03.1 (`ad9c98a` + `6b1c2e7`):** Connected traffic simulation (`src/traffic/`), IDM/steering/collision/lane-changing physics (`src/physics/`), vehicle controllers (`src/vehicles/`), lane-specific Bezier junction connectors, precomputed conflict sets, reservation locks, signal cycles, broad-phase spatial indexing, lane-legal routing.
- **Tests & Build:** `30/30` passing (`npm test`), production build clean (`npm run build`, `2.07s`).

## Locked Architectural Decisions
<decisions>
- Independent clean-room implementation; zero copied proprietary code, assets, or campaign maps.
- Incremental evolution over existing modules — no wholesale rewrite.
- Decouple authoritative simulation/map domain data from Three.js rendering (must run & test in Node without WebGL).
- Keep the purpose-built IDM/steering/collision traffic physics model (no heavyweight rigid-body engine without profiled need).
- One user-drawn road equals one stable logical road ID regardless of render mesh count.
- Roads at different elevations visually cross without forming at-grade junctions unless connected by a ramp.
- Save files store versioned logical data only (never transient Three.js objects).
- Procedural/CC0 assets only; keep unbundled external GLBs disabled (`enabled: false`) by default to prevent 404s.
- Classify all requirements by evidence class: `Reference-confirmed`, `Project implementation`, or `Project extension`.
- Separate `Code`, `Test`, `Browser`, and `Git` verification columns; never push without explicit user approval.
</decisions>

## Key Risks & Unknowns
1. **Unverified reference-game details:** Exact names/specs of the 10 road presets, 7 elevation layer labels, official campaign maps, and hidden controls remain TBD until verified from reference demo/footage.
2. **Determinism gap:** Current traffic modules use `Math.random()` and variable frame `dt`; M1 introduces seeded PRNG + fixed-step clock.
3. **Full vehicle reset on road edit:** `TrafficManager.rebuild()` currently clears all active vehicles on any edit; must evolve to preserve unaffected vehicles and replan/remove only impacted routes.
4. **Terrain & vertical complexity:** Seven-level vertical roads, automatic bridges, tunnel portals, and cut/fill terrain deformation require careful separation from the current flat XZ plane.
5. **Memory/VRAM headroom (8 GB RAM / 4 GB VRAM):** Instancing, shared materials, capped texture resolutions, and proper disposal must be enforced as buildings, bridges, trains, and overlays scale up.
6. **Monolithic `src/main.js` growth:** Currently 514 lines handling scene, input, HUD, and loop; extract `src/ui/` and `src/core/` incrementally before adding M3/M4 editors.

## Reference Documents
- Scope reference: `MASTER_FEATURE_SPEC.md`
- Progress mirror: `DEVELOPMENT_PROGRESS.md`
- Conflict report: `.planning/INGEST-CONFLICTS.md`
- Asset registry & licensing: `assets/ASSET_CREDITS.md`, `assets/asset-manifest.json`

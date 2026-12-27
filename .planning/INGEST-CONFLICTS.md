## Conflict Detection Report

### BLOCKERS (0)

### WARNINGS (4)

[WARNING] Non-deterministic RNG and variable dt in traffic simulation
  Found: `src/traffic/TrafficManager.js`, `src/traffic/TrafficSpawner.js`, `src/traffic/JunctionController.js`, and `src/vehicles/VehicleController.js` use `Math.random()` and variable `dt` from `THREE.Clock`.
  Impact: Simulations cannot be deterministically replayed across runs, which conflicts with MASTER_FEATURE_SPEC Section 4.8 (deterministic fixed-timestep simulation with seeded RNG).
  → Address in M1 (`Phase 1` / `src/core/`): introduce fixed-timestep simulation accumulator and seeded PRNG injected into traffic and spawning modules.

[WARNING] Hardcoded 3-type road catalog vs 10-preset independent-lane target
  Found: `src/road/constants.js` defines 3 hardcoded symmetric road types (`highway`, `avenue`, `street`); `src/road/network.js` rebuilds from those fixed specs.
  Impact: Cannot represent asymmetric cross-sections (e.g. 3+2), one-way roads, or 10 data-driven road presets without refactoring road definitions.
  → Address in M2 (after M1 schema/IDs stabilize): migrate to a versioned data-driven road catalog and independent directional lane definitions while preserving existing 3 presets as defaults.

[WARNING] Road edits clear all active vehicles rather than only affected ones
  Found: `TrafficManager.rebuild()` in `src/traffic/TrafficManager.js` calls `clearVehicles()` and re-seeds on any road add/delete/undo/redo.
  Impact: Conflicts with data-model invariant #8 in MASTER_FEATURE_SPEC ("Removing or editing a road invalidates only dependent topology, then safely replans/removes affected vehicles").
  → Address in M1/M9: preserve unaffected vehicles across road edits and replan or cleanly despawn only vehicles whose active route references modified lanes/connectors.

[WARNING] Task 03.1 hardening has unit/build verification but no dedicated browser click-through
  Found: Task 03.1 (`6b1c2e7`) passed `npm test` (30/30) and `npm run build`, but no browser verification recording exists specifically testing lane-specific connector turns and conflict reservations interactively.
  Impact: Cannot classify Task 03.1 as Browser Verified until live interactive junction behavior is observed.
  → Keep Task 03.1 status as `Unit Tested / Pushed` (not `Browser Verified`) in `DEVELOPMENT_PROGRESS.md` and run a browser verification check in Phase 1/Phase 4.

### INFO (4)

[INFO] Reference-game unknown details intentionally left unspecified
  Note: Exact names/properties of the 10 road presets, 7 elevation level labels, official campaign maps, and hidden controls from Highways & Co. are not verified and are kept as TBD placeholders per MASTER_FEATURE_SPEC Section 2.

[INFO] Visual traffic-light bulbs not yet synced to logical signal phases
  Note: `JunctionController` simulates green/amber/all-red cycles logically, while roadside `prop.trafficLight` meshes in `EnvironmentAssets.js` remain static. Planned for M3.

[INFO] External GLB/GLTF models are optional and unbundled by default
  Note: All 20 entries in `src/assets/AssetRegistry.js` have `enabled: false` and render procedural fallbacks, resulting in zero 404 network errors on startup.

[INFO] GSD standalone agent prompt files are not installed locally
  Note: `gsd-tools.cjs init ingest-docs` reports `@opengsd/gsd-core` v1.18.0 with `agents_installed: false` under `C:\Users\Kush\.gemini\antigravity\agents`. Planning artifacts were synthesized directly by inspecting the repo and docs.

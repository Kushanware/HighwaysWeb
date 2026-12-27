---
phase: 01-reliable-simulation-and-map-foundation
plan: 01
status: implemented-unit-tested-partial-browser
completed_at: 2026-12-27
requirements: [CORE-01, CORE-02, CORE-03, CORE-04, MAP-01, TRF-00]
tests_passed: 38
tests_total: 38
build_status: passed
git_status: pushed (7a5f3f7)
---

# Phase 1 Summary — Reliable Simulation & Map Foundation (M1)

## Delivered Modules
- `src/core/rng.js` (`CORE-01`) — `SeededRNG` (Mulberry32) + `createSeededFn()` supporting `next`, `range`, `int`, `pick`, `getState`, `setState`, and `reset`.
- `src/core/clock.js` (`CORE-02`) — `SimulationClock` fixed-timestep accumulator (`1/60s`), spiral-of-death clamping, pause/resume, speed multiplier (`0.25x`–`8x`), and `stepOnce`.
- `src/core/events.js` — lightweight `EventBus` (`on`, `off`, `emit`, `clear`).
- `src/core/commands.js` (`CORE-03`) — transactional `CommandHistory` + `createSnapshotCommand()` ignoring failed/no-op commands without clearing redo.
- `src/road/validator.js` (`CORE-04`) — `validateNetwork()` checking duplicate road/junction IDs, control points, lengths, orphan arm refs, short omitted spans (`< 2.2` warning), and connector refs.
- `src/maps/schema.js` (`MAP-01`) — `MAP_SCHEMA_VERSION = 1`, `serializeMap()`, `validateMapData()`, `deserializeMap()` storing strictly logical JSON (no Three.js objects).

## Modified Files
- `src/traffic/TrafficManager.js` (`TRF-00`, `CORE-01`) — owns `SeededRNG` + `EventBus`; replaced full vehicle wipe in `rebuild()` with targeted retention, downstream replanning, and selective removal of impacted vehicles; emits `rebuild` stats (`retained`, `replanned`, `removed`).
- `src/traffic/JunctionController.js` — accepts optional injected `rng` for deterministic phase timer offsets.
- `src/vehicles/VehicleController.js` & `src/vehicles/VehicleFactory.js` — accept optional injected `rng` for deterministic lane-change cooldowns.
- `src/main.js` & `index.html` — wired `SimulationClock` fixed-step loop, `CommandHistory` undo/redo, compact `Save`/`Load` browser-storage buttons (schema v1), and read-only `window.__highwaysWeb.getState()` diagnostics. Removed unused `restoreSnapshot()` helper.
- `package.json` — added `tests/core-schema.test.js` to `npm test`.
- `tests/core-schema.test.js` — 8 new automated unit & integration tests.

## Verification Evidence
- **`npm test`:** **38/38 passing** (`340.4 ms`) — all 30 baseline tests preserved + 8 new Phase 1 tests covering RNG determinism, clock clamping/stepping, event bus, command atomicity, topology validator, schema v1 round-trip & corruption rejection, deterministic `TrafficManager` replay, and targeted vehicle retention across unrelated road edits.
- **`npm run build`:** **Passed** (`1.46s`, 43 modules, `dist/assets/index-CaWl6iKn.js`).
- **Browser verification (`http://localhost:5173/`):**
  - *Verified:* Clean 3D scene render, **0 console errors, 0 warnings, 43/43 requests `200`/`304`** (all new `src/core/`, `src/maps/`, `src/road/validator.js` loaded cleanly), top-right action bar layout including `Save` / `Load`, empty `Load` toast (`"No saved map found in browser storage."`), and empty `Save` toast (`"Saved map (0 roads, schema v1)."`).
  - *Not directly executed by browser agent:* Canvas coordinate clicks (drawing/deleting roads, undo/redo after drawing, live traffic motion across Task 03.1 connectors/reservations) because the Chrome DevTools MCP tool only supports `uid`-based clicks (WebGL `<canvas>` has no `uid`) and `evaluate_script` is denied. Recommend a brief manual browser check before pushing or marking Browser column fully `Browser Verified`.

## Known Deviations / Notes
- Phase 1 uses snapshot-backed `CommandHistory` built atop `serializeMap()`/`deserializeMap()` (logical JSON, zero Three.js objects) rather than rewriting `RoadNetwork` internals.
- **Pushed to GitHub (`origin/main`)** at commit `7a5f3f7` (`feat: implement Phase 1 deterministic core, schema v1, commands, and targeted rebuild`).
- **Follow-up Phase 1.1 QA Fixes (local, uncommitted):**
  - Save/Load monotonic `revision` + `savedAt` + read-back verification + guard against saving while a preview road is unfinished (`src/maps/schema.js`, `src/main.js`).
  - Junction mouth end-cap omission + outward skirt winding + streetlight/pole junction clearance (`src/road/geometry.js`, `src/road/network.js`, `src/assets/EnvironmentAssets.js`).
  - Configurable minimum turning radius / acute corner validation with red invalid preview & clean rejection (`src/road/constants.js`, `src/road/geometry.js`, `src/main.js`).
  - Deterministic snap tie-breaking + zoom-aware snap tolerance (`src/road/intersections.js`, `src/main.js`).
  - Added 4 regression tests (`npm test`: **42/42 passing**; `npm run build`: **passed in `2.00s`**).

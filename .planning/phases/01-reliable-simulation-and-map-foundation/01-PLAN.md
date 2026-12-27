---
phase: 01-reliable-simulation-and-map-foundation
plan: 01
type: execute
wave: 1
depends_on: []
requirements: [CORE-01, CORE-02, CORE-03, CORE-04, MAP-01, TRF-00]
files_modified:
  - src/core/rng.js
  - src/core/clock.js
  - src/core/events.js
  - src/core/commands.js
  - src/road/validator.js
  - src/maps/schema.js
  - src/traffic/TrafficManager.js
  - src/traffic/TrafficSpawner.js
  - src/traffic/JunctionController.js
  - src/traffic/RoutePlanner.js
  - src/vehicles/VehicleController.js
  - src/main.js
  - package.json
  - tests/core-schema.test.js
  - tests/traffic-physics.test.js
  - DEVELOPMENT_PROGRESS.md
autonomous: true
must_haves:
  truths:
    - "Same seed + same road map + same fixed-step tick count produces identical final vehicle states."
    - "Map schema v1 round-trips all roads, types, control points, and budget with zero Three.js objects."
    - "Topology validator detects duplicate IDs, short control arrays, non-finite coordinates, and orphan junction references."
    - "Transactional command history executes add/delete/clear with atomic undo/redo and never pushes wasted entries."
    - "Adding or deleting an unrelated road preserves unaffected active vehicles and cleanly replans/removes only impacted ones."
    - "All 30 existing tests plus new Phase 1 tests pass and `npm run build` succeeds."
---

# Phase 1 Plan — Reliable Simulation & Map Foundation (M1)

**Goal:** Lock down deterministic simulation (`src/core/`), transactional editing commands, topology validation, versioned JSON map schema v1 (`src/maps/`), and targeted `TrafficManager` rebuilds — before starting M2/M3 editors and roundabouts.

**Baseline:** Commit `b8edbe68cfe560f7f7d24c3208c37fffba8032f5` (`30/30` tests passing, clean build).

## Tracer-First Task Breakdown

### Task 1 (Tracer): Deterministic Core (`src/core/`) & Traffic Injection
- **REQ-IDs:** `CORE-01`, `CORE-02`
- **Files:**
  - Create `src/core/rng.js` — `SeededRNG` (`mulberry32` + `next()`, `range()`, `int()`, `pick()`, `getState()`, `reset(seed)`).
  - Create `src/core/clock.js` — `SimulationClock` (fixed timestep `FIXED_DT = 1/60`, accumulator clamped against spiral-of-death, `paused`, `speedMultiplier` `1x`/`2x`/`4x`, `stepOnce()`, tick counter).
  - Create `src/core/events.js` — lightweight `EventBus` (`on`, `off`, `emit`).
  - Update `src/traffic/{TrafficManager,TrafficSpawner,JunctionController,RoutePlanner}.js` and `src/vehicles/VehicleController.js` to accept an optional injected `rng` (defaulting to a seeded `SeededRNG` in `TrafficManager`, preserving backward compatibility for direct callers).
  - Update `src/main.js` animation loop to drive `trafficManager.update(fixedDt)` through `SimulationClock`.
- **Verification:** Add unit tests in `tests/core-schema.test.js` proving identical seed + identical step count yields byte-equal positions/velocities across two headless `TrafficManager` runs.

### Task 2: Transactional Commands & Topology Validator
- **REQ-IDs:** `CORE-03`, `CORE-04`
- **Files:**
  - Create `src/core/commands.js` — `CommandHistory` (`execute(cmd)`, `undo()`, `redo()`, `clear()`, max depth `40`, ignores no-op commands returning `false`).
  - Create `src/road/validator.js` — `validateNetwork(roads, junctions, laneManager)` returning structured `{ valid, errors, warnings }` covering: duplicate road IDs, invalid/non-finite points, `< 2` points, orphan junction arm road IDs, short omitted spans (`< 2.2` warning from `.planning/codebase/CONCERNS.md`), and zero-length connectors.
  - Wire `CommandHistory` into `src/main.js` for add/delete/clear/undo/redo (preserving `Ctrl+Z` / `Ctrl+Y` and exact budget sync).
- **Verification:** Unit tests verifying undo/redo atomicity, failed/no-op command rejection, and validator catching malformed networks while passing valid T/4-way/highway networks.

### Task 3: Versioned JSON Map Schema v1 (`src/maps/schema.js`)
- **REQ-IDs:** `MAP-01`
- **Files:**
  - Create `src/maps/schema.js` — `MAP_SCHEMA_VERSION = 1`, `serializeMap(roadNetwork, metadata)`, `validateMapData(json)`, `deserializeMap(json, roadNetwork)`.
  - Ensure schema stores strictly logical JSON (no Three.js `Vector3`, meshes, or materials) and preserves stable road IDs, types, curve modes, control points, and optional junction overrides slot for M3.
- **Verification:** Unit tests for round-trip fidelity (roads, IDs, types, junctions, exact budget), rejection of wrong/corrupted schema payloads, and clean JSON stringify/parse.

### Task 4: Targeted `TrafficManager` Rebuild & Browser Verification
- **REQ-IDs:** `TRF-00`
- **Files:**
  - Update `src/traffic/TrafficManager.js` — on `rebuild()`, diff active vehicles against the rebuilt `LaneManager`:
    - Retain vehicles whose current lane/connector IDs remain valid and whose road geometry was untouched (re-binding updated segment references).
    - Replan vehicles whose upcoming junction/connector changed when a valid path still exists from their current `(laneId, laneIndex)`.
    - Cleanly despawn (releasing junction locks) only vehicles whose current road/span was deleted.
- **Verification:**
  1. Headless test: place two isolated roads (`A`, `B`), run traffic, add/delete road `C` near `B` → verify vehicles on `A` retain their exact IDs and positions across the rebuild!
  2. Run full `npm test` (update `package.json` `test` script to include `tests/core-schema.test.js`) and `npm run build`.
  3. **Browser verification (mandatory):** Open `http://localhost:5173/`, verify 4-way signalized turns, T-junction yielding, lane-specific highway connector transitions, deleting a connected road while traffic runs, zero console errors, and record evidence in `DEVELOPMENT_PROGRESS.md`.

## Acceptance Gates (Before Marking M1 Complete)
- [ ] All 4 tasks implemented cleanly with zero regressions on existing 30 tests.
- [ ] New `tests/core-schema.test.js` + targeted rebuild test passing via `npm test`.
- [ ] `npm run build` exits 0 with zero errors.
- [ ] Live browser check confirms smooth Task 03.1 multi-lane turns, reservations, and targeted rebuild while traffic is running.
- [ ] `DEVELOPMENT_PROGRESS.md` and `.planning/STATE.md` updated with exact `Code | Test | Browser | Git` statuses.
- [ ] Atomic commit created locally; **push only after explicit user approval**.

## Risks & Rollback Notes
- **Risk:** Changing `TrafficManager` rebuild from clear-all to selective retention could leave stale connector references. *Mitigation:* Explicitly validate every vehicle's `route[segmentIndex..end]` segment IDs against `laneManager.segmentMap` and release/prune any invalid reservation immediately.
- **One-way doors:** `MAP_SCHEMA_VERSION = 1` defines the baseline save contract; keep all fields optional-extensible so M2/M3/M6 add properties without breaking v1 payloads.

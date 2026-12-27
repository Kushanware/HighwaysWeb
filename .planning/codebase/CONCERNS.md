# Concerns & Technical Debt

## Traffic Engine Reliability Issues (Source-Verified)
1. **Non-deterministic randomness & variable `dt`:** `TrafficManager`, `TrafficSpawner`, `JunctionController`, and `VehicleController` call `Math.random()` and consume raw clamped `clock.getDelta()`. Replays are non-deterministic (`M1 Phase 1.1`).
2. **Full vehicle wipe on any road edit:** `TrafficManager.rebuild()` calls `clearVehicles()` and re-seeds on every add/delete/undo/redo, dropping unaffected vehicles mid-trip (`M1 Phase 1.4`).
3. **T-junction starvation timeout can override live occupancy:** In `JunctionController.canEnterJunction()`, after `waitTime >= 4.5s`, a stem vehicle is permitted to enter even if `st.occupants.size > 0` (relying solely on connector conflict checks instead of verifying clear exit space) (`M3`/`M9`).
4. **Short road spans silently omitted from routing:** `LaneManager.build()` skips spans with `length < 2.2`, which can turn closely spaced double intersections into abrupt dead ends with no warning (`M1`/`M4`).
5. **Pre-entry reservation gap at high speed:** `VehicleController` reserves a junction connector at `remaining <= 2.6m`. Fast highway traffic approaching a signalized/yield junction may still brake abruptly when two conflicting vehicles cross `2.6m` within the same tick (`M9`).
6. **Multi-hop U-turn / short loop fallback:** In `RoutePlanner.planTrip()`, when all outgoing connectors lead to visited roads, it falls back to all connectors — allowing repetitive short loops on sparse grids (`M9`).
7. **Static roadside traffic-light props:** `EnvironmentAssets.js` creates `prop.trafficLight` meshes with shared static red/amber/green materials; they do not mirror `JunctionController` signal phases (`M3 Phase 3.1`).
8. **No `VehicleController` emergency-overlap recovery:** `CollisionSystem` checks IDM braking but does not report/record overlap metrics during high-density stress tests (`M9`).

## Road & Environment Concerns
9. **Hardcoded 3-type symmetric road catalog:** `src/road/constants.js` cannot yet represent 10 data-driven presets, one-way roads, or asymmetric cross-sections like `3+2` (`M2`).
10. **Extreme sharp highway polyline V-bends:** Overlapping inner lane markings can appear on acute straight-segment corners (`M4 Phase 4.1`).
11. **Minor scenery proximity overlap:** A pine tree near a foreground warehouse and a fence grazing a kiosk post were seen in Task 02 screenshots because `EnvironmentAssets.populate()` only enforces `buildings` vs `buildings`, not `trees/fences` vs `buildings` (`M4 Phase 4.1`).
12. **Flat XZ ground only:** No elevation levels, grade transitions, bridges, tunnels, cuttings, or terrain deformation yet (`M6`).

## Architectural & Process Risks
13. **Growing `src/main.js` (514 lines):** Scene setup, HUD events, raycasting, preview, and loop live in one file; extract `src/ui/` and `src/core/` incrementally before adding M3 editors.
14. **No versioned save/load schema:** `RoadNetwork.snapshot()` is an untyped in-memory array (`M1 Phase 1.3`, `M10`).
15. **No CI workflow:** Tests and builds are run locally only (`M13`).
16. **Browser verification gap on Task 03.1:** `6b1c2e7` passed 30/30 tests + build, but still lacks a dedicated interactive browser check of multi-lane connector turns and reservations (`M1 Phase 1.4`).

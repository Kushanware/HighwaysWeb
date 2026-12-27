# Highways Web — Master Roadmap

Derived from `MASTER_FEATURE_SPEC.md`, repository audit at commit `9696b32`, and `30/30` passing baseline tests.  
Every phase is small, independently testable, and gated by `npm test`, `npm run build`, and (for UI/rendering/input) browser verification.

---

## Dependency Flow

```
M0 (Discovery & Planning) [COMPLETE]
 └─► M1 (Foundation: core clock, RNG, commands, schema v1, validator)
      ├─► M2 (Road Catalogue & Independent-Lane Editor)
      │    ├─► M3 (Visual Signals, Traffic-Light Editor, Lane Connections, Priorities)
      │    │    ├─► M4 (Roundabouts & Junction Geometry Polish)
      │    │    └─► M5 (Ramps, Slip Roads & Interchanges) ◄── M6
      │    └─► M6 (Seven-Level Vertical Infrastructure, Bridges, Tunnels, Cut/Fill)
      │         └─► M7 (Railways & Level Crossings)
      ├─► M8 (Obstacles, Roadworks & Dynamic Closures) ◄── M2, M3
      ├─► M9 (Traffic Realism, O/D Demand, Replay Determinism & Profiling) ◄── M3, M4
      └─► M10 (Map Boundaries, Destinations, Save/Load, Scenario Objectives) ◄── M1, M9
           └─► M11 (Original Campaign, Sandbox & Map Editor)
                └─► M12 (Overlays, Inspectors, Polish & Optional Audio)
                     └─► M13 (CI, Release Hardening & Final Acceptance)
```

---

## Milestones & Phases

### M0 — Repository Discovery & Project Planning `[COMPLETE]`
- **Phase 0.1:** Repo/Git audit, source & test inventory, conflict report, `.planning/` bootstrap, synchronized `DEVELOPMENT_PROGRESS.md`.
- *Exit gate:* `.planning/{PROJECT,REQUIREMENTS,ROADMAP,STATE,INGEST-CONFLICTS}.md` created; zero gameplay edits; `30/30` tests & build verified.

### Phase 1: M1 — Reliable Simulation & Map Foundation `[IMPLEMENTED — UNIT TESTED / PARTIAL BROWSER]`
*Dependencies:* M0
- **Phase 1.1 — Deterministic Core (`src/core/`):** Seeded PRNG (`rng.js`), fixed-timestep simulation clock (`clock.js` with `1x`/`2x`/`4x`, pause, step), and pure-JS event emitter.
- **Phase 1.2 — Transactional Commands & Topology Validator:** Command/history stack (`commands.js`) replacing ad-hoc snapshots, plus `src/road/validator.js` enforcing road/lane/junction invariants.
- **Phase 1.3 — Versioned Map Schema v1 (`src/maps/schema.js`):** Pure JSON serialize/deserialize/validate for roads, spans, lanes, junctions, and settings (no Three.js objects); wire into undo/redo baseline.
- **Phase 1.4 — Targeted Traffic Rebuild & Task 03.1 Browser Check:** Upgrade `TrafficManager.rebuild()` to retain unaffected vehicles when roads change; perform dedicated browser verification of Task 03.1 lane turns & reservations.
- *Acceptance Criteria:* Determinism unit test passes with seeded RNG; schema round-trip preserves exact network & budget; topology validator catches bad IDs; browser confirms smooth 4-way/T-junction turning.

### Phase 2: M2 — Road Catalogue & Advanced Road Editor `[IMPLEMENTED — UNIT TESTED / BROWSER PENDING]`
*Dependencies:* M1
- **Phase 2.1 — Data-Driven Road Catalogue:** Replace hardcoded 3-type `constants.js` specs with extensible catalogue supporting 10 presets (keep existing `highway`, `avenue`, `street`; mark unverified reference names TBD).
- **Phase 2.2 — Independent Directional Lanes:** Per-direction lane arrays (two-way, one-way fwd/rev, asymmetric e.g. `3+2`), unifying geometry & markings from the same lane definition.
- **Phase 2.3 — Non-Destructive Road Editing:** Add/remove lanes, widen, upgrade/downgrade class, flip direction while keeping stable logical road IDs.
- **Phase 2.4 — Editor Precision Tools:** Split road, join/merge road, parallel-road tool, grid/angle/parallel snapping guides.

### Phase 3: M3 — Lane Connection Editor & Priority Controls *(Task 04 Core)*
*Dependencies:* M1, M2
- **Phase 3.1 — Live Visual Traffic-Light Sync:** Sync roadside `prop.trafficLight` red/amber/green bulbs directly to `JunctionController` states; browser-verify across full signal cycle.
- **Phase 3.2 — Junction Priority Controls:** Editable mode per junction (`signalized`, `priority-road`, `yield`, `stop`, `uncontrolled`) persisted in map schema.
- **Phase 3.3 — Traffic-Light Plan Editor UI:** Compact modular `src/ui/` panel for editing phase groups and green/amber/all-red durations with reset to default.
- **Phase 3.4 — Interactive Lane-Connection Editor:** Select incoming lane, preview/toggle legal outgoing movements, display invalid-movement warnings, feed overrides into `LaneManager` & `RoutePlanner`.

### Phase 4: M4 — Advanced At-Grade Junctions & Roundabouts
*Dependencies:* M3
- **Phase 4.1 — Junction & Scenery Polish:** Fix extreme sharp highway polyline V-bend inner markings; clear trees/fences around buildings & kiosks.
- **Phase 4.2 — Roundabout Geometry & Templates:** Small, normal, and large roundabout templates with circulatory ring mesh, center island, curb fillets, and road-arm snapping.
- **Phase 4.3 — Roundabout Routing & Yielding:** Circulatory lane connectors, entry yield priority, conflict zones, multi-lane exit selection, queueing & regression tests.

### Phase 5: M5 — Ramps, Slip Roads & Interchanges
*Dependencies:* M2, M3, M6 (for grade-separated variants)
- **Phase 5.1 — Channelized Slip Roads & Merge/Diverge:** On/off ramps, acceleration/deceleration tapers, lane drops/adds, merge priority rules.
- **Phase 5.2 — Interchange Starter Templates:** Editable diamond, trumpet, and partial cloverleaf templates built from logical roads/ramps (no rigid locked prefabs).

### Phase 6: M6 — Seven-Level Vertical Infrastructure
*Dependencies:* M1, M2
- **Phase 6.1 — Height-Level Data Model:** Seven discrete integer levels, grade constraints, elevation-aware intersection filter (no false at-grade crossing junctions!).
- **Phase 6.2 — Bridges, Viaducts & Automatic Placement:** Bridge decks, piers/supports, automatic span detection over water/roads/rail with manual override.
- **Phase 6.3 — Cuttings, Tunnels & Terrain Deformation:** Cut/fill slopes, retaining walls, tunnel portals, interior shading, clearance validation.
- **Phase 6.4 — Elevation-Aware Traffic:** Smooth 3D Y/pitch motion on slopes, vertical pathfinding, browser check on grade-separated overpass.

### Phase 7: M7 — Railways & Level Crossings
*Dependencies:* M6
- **Phase 7.1 — Rail Network Layer:** Separate track segments, rail junctions, train spawning/schedules (`src/infrastructure/rail/`).
- **Phase 7.2 — Level Crossings & Barriers:** Road/rail intersection detection, animated barriers, warning lights, traffic stopping, spillback checks, bridge/underpass option.

### Phase 8: M8 — Obstacles, Roadworks & Closures
*Dependencies:* M1, M2, M3
- **Phase 8.1 — Static Obstacle Validation:** Unified placement rules (water, buildings, rocks, protected zones, steep slopes) with clear error tooltips.
- **Phase 8.2 — Dynamic Closures & Incidents:** Toggleable lane/road closures, work zones, breakdowns feeding into route replanning & lane changes.

### Phase 9: M9 — Traffic Realism, Determinism & Performance
*Dependencies:* M3, M4
- **Phase 9.1 — O/D Demand & Spillback Hardening:** Origin-destination demand matrix, blocked-box avoidance, dynamic route replanning around congestion/closures.
- **Phase 9.2 — Deterministic Replay & Stress Profiling:** Identical-seed replay test suite; stress test 90–150 active vehicles on target laptop specs.

### Phase 10: M10 — Maps, Destinations & Scenario Objectives
*Dependencies:* M1, M9
- **Phase 10.1 — Map Boundaries, Exits & Destinations:** External road source/sink nodes, destination throughput thresholds, demand wiring.
- **Phase 10.2 — Save/Load/Import/Export:** LocalStorage autosave, JSON download/upload, corruption recovery, schema migration tests.
- **Phase 10.3 — Objectives & End-of-Scenario Report:** Win/fail/rating evaluation, bottleneck summary, replay/retry flow.

### Phase 11: M11 — Campaign, Sandbox & Map Editor
*Dependencies:* M10
- **Phase 11.1 — Original Campaign Framework:** 5–8 original progressive engineering puzzles (no copied proprietary maps) with unlocks.
- **Phase 11.2 — Sandbox & Map/Scenario Editor:** Configurable bounds/budget/demand, placeable destinations/obstacles/rail/starting roads, versioned map export.

### Phase 12: M12 — Analysis Tools, UI & Polish
*Dependencies:* M3, M10
- **Phase 12.1 — Route & Lane Debug Overlays:** Selected-vehicle route highlight, junction conflict-zone & reservation debug overlay.
- **Phase 12.2 — Traffic Heatmaps & Inspectors:** Congestion/density/delay/throughput overlays, vehicle inspector, live FPS/step-time/draw-call panel.
- **Phase 12.3 — UX, Accessibility & Optional Audio:** Tooltips, guided hints, keyboard focus polish, optional lightweight sound effects.

### Phase 13: M13 — Release Hardening
*Dependencies:* M11, M12
- **Phase 13.1 — CI & Acceptance Testing:** GitHub Actions running `npm test` + `npm run build`, save-migration tests, cross-browser checks, asset license audit.
- **Phase 13.2 — Final Docs & Release Prep:** Clean user guide, changelog, performance sign-off, production release tag.

---

## Recommended First Implementation Phase
Start with **Phase 1.1 (`src/core/` — Seeded PRNG + Fixed-Timestep Simulation Clock)**, followed immediately by **Phase 1.2–1.4** to complete **M1**, OR if you prefer visible junction progress right after M1.1, pair M1 cleanly before starting M3 (`Task 04`: live traffic lights, priority controls, signal editor, lane-connection editor). Starting with M1 prevents having to refactor `TrafficManager`, `RoadNetwork`, and serialization twice once editors and roundabouts land.

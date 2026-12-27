# Highways Web — Requirements Catalogue

Evidence tags:
- `[REF]` **Reference-confirmed** (public Steam description / official announcement)
- `[IMP]` **Project implementation** (implemented & verified in this repo)
- `[EXT]` **Project extension** (proposed addition beyond confirmed reference scope)

Status tags: `[DONE]` verified in baseline `9696b32`, `[PARTIAL]` implemented with known gaps, `[TODO]` planned.

---

## M1 — Reliable Simulation & Map Foundation
- **CORE-01** `[IMP][TODO]` Seeded deterministic PRNG (`src/core/rng.js`) replacing `Math.random()` across traffic, spawning, and scenery.
- **CORE-02** `[REF][TODO]` Fixed-timestep simulation clock (`src/core/clock.js`) with pause, resume, speed multiplier (`1x`/`2x`/`4x`), and optional single-step mode.
- **CORE-03** `[IMP][TODO]` Transactional command/history manager (`src/core/commands.js`) wrapping add/delete/edit/undo/redo as atomic logical operations.
- **MAP-01** `[IMP][TODO]` Versioned JSON map schema v1 (`src/maps/schema.js`) storing stable logical IDs for roads, spans, lanes, junctions, connectors, and settings (no Three.js objects).
- **CORE-04** `[IMP][TODO]` Topology validator (`src/road/validator.js`) checking graph invariants (valid IDs, no orphan refs, no duplicate arms, flush mouths, valid elevation level refs).
- **TRF-00** `[IMP][TODO]` Incremental `TrafficManager` rebuild retaining unaffected vehicles and cleanly replanning/removing only impacted ones on road edit.

## M2 — Road Catalogue & Advanced Road Editor
- **RD-01** `[IMP][DONE]` Straight, polyline, and curved road placement with preview and endpoint/mid-road snapping (`2.8` units).
- **RD-02** `[IMP][PARTIAL]` Whole-road selection, deletion, undo/redo, clear, and exact budget calculation (upgrade to transactional command pattern in M1).
- **RD-03** `[REF][TODO]` Data-driven road catalogue supporting up to 10 road presets (preserving existing `highway`, `avenue`, `street`; remaining 7 preset names/specs TBD from reference verification).
- **RD-04** `[REF][TODO]` Independent per-direction lane counts (two-way, one-way forward/reverse, asymmetric cross-sections like 3+2) derived from a single lane definition.
- **RD-05** `[REF][TODO]` Road widening, lane add/remove, class upgrade/downgrade, and direction conversion without destroying logical road IDs.
- **RD-06** `[REF][TODO]` Split road, join/merge road, parallel-road placement, grid/angle/parallel snapping guides.
- **RD-07** `[EXT][TODO]` Dedicated turn-lane and lane-use restrictions (straight-only, left-only, right-only, merge-only, exit-only; bus/emergency later).

## M3 — Lane Connection Editor & Priority Controls
- **JNC-01** `[IMP][DONE]` T-junction, four-way, and multi-way detection, Bezier curb fillet meshes, stop lines, crosswalks, and lane-specific Bezier connectors.
- **JNC-02** `[IMP][DONE]` Precomputed movement conflict sets and reservation/lock management in `JunctionController`.
- **JNC-03** `[REF][TODO]` Live visual synchronization of roadside traffic-light bulbs (`red`/`amber`/`green`) with `JunctionController`.
- **JNC-04** `[REF][TODO]` Interactive traffic-lights editor (phase groups, green/amber/all-red durations, reset/default plan).
- **JNC-05** `[REF][TODO]` Interactive lane-connection editor (select incoming lane, toggle legal outgoing movements, arrow overlay, invalid-movement warnings).
- **JNC-06** `[REF][TODO]` Editable junction priority controls (priority road, give-way/yield, stop, signal-controlled, uncontrolled).

## M4 — Advanced At-Grade Junctions & Roundabouts
- **RND-01** `[REF][TODO]` Small, normal, and large roundabout templates with configurable diameter and lane count.
- **RND-02** `[REF][TODO]` Entry/exit snapping, circulatory asphalt mesh, center island, curb markings, and correct circulatory direction.
- **RND-03** `[REF][TODO]` Roundabout lane-to-ring and ring-to-exit connectors, entry yield priority, circulating conflict zones, and routing.
- **JNC-07** `[IMP][TODO]` Sharp highway polyline V-bend geometry & inner-marking cleanup plus visual polish for trees/fences near buildings.

## M5 — Ramps, Slip Roads & Interchanges
- **INT-01** `[REF][TODO]` Channelized slip roads and turning bypasses.
- **INT-02** `[REF][TODO]` On-ramps, off-ramps, merge acceleration and diverge deceleration zones, lane drops/adds.
- **INT-03** `[EXT][TODO]` Editable interchange starter templates (diamond, trumpet, partial cloverleaf) built from standard logical roads/ramps.

## M6 — Seven-Level Vertical Infrastructure
- **ELV-01** `[REF][TODO]` Seven discrete height levels (exact reference labels TBD; document project mapping clearly).
- **ELV-02** `[REF][TODO]` Smooth grade transitions with maximum grade enforcement.
- **ELV-03** `[REF][TODO]` Grade-separated crossing invariant: crossing roads at different levels never form at-grade junctions unless linked by a ramp.
- **ELV-04** `[REF][TODO]` Automatic bridge placement over water, roads, and rail plus manual override.
- **ELV-05** `[REF][TODO]` Bridge decks, piers/supports, viaducts, cuttings, retaining walls, tunnel portals, and cut/fill side slopes.
- **ELV-06** `[REF][TODO]` Elevation-aware clearance validation, pathfinding, and vehicle 3D Y/pitch motion.

## M7 — Railways & Level Crossings
- **RL-01** `[REF][TODO]` Separate railway track network and track junctions (`src/infrastructure/rail/`).
- **RL-02** `[REF][TODO]` Level-crossing detection/placement, animated barriers, warning lights, and approach warnings.
- **RL-03** `[REF][TODO]` Deterministic train spawning/schedules, road traffic stopping while crossing occupied/approaching, collision prevention.
- **RL-04** `[REF][TODO]` Grade-separated bridge/underpass alternative over railway tracks.

## M8 — Obstacles, Roadworks & Closures
- **OBS-01** `[IMP][PARTIAL]` Lake exclusion (`isInsideLake`) and dynamic road-corridor clearing (extend to full solid obstacle placement validation with clear error feedback).
- **OBS-02** `[EXT][TODO]` Dynamic lane closures, road closures, work zones, and temporary barriers affecting routing and lane changes.
- **OBS-03** `[EXT][TODO]` Breakdown/incident obstructions with safe clearance and restoration.

## M9 — Traffic Realism, Determinism & Performance
- **TRF-01** `[IMP][DONE]` Six vehicle categories (`car`, `suv`, `van`, `delivery`, `bus`, `truck`) with distinct physical profiles and procedural 3D models.
- **TRF-02** `[IMP][PARTIAL]` IDM car-following, braking, steering, lane changing, and broad-phase spatial checks (harden spillback, blocked-box prevention, and deterministic replay).
- **TRF-03** `[REF][TODO]` Origin-destination demand matrix tied to external exits and destination buildings.
- **TRF-04** `[IMP][TODO]` Deterministic replay test suite (same seed + same map + same steps = identical final vehicle state).
- **PERF-01** `[IMP][PARTIAL]` Target-laptop performance budget (instancing, shared materials, quality presets; add live frame/sim profiling overlay and vehicle-count stress test).

## M10 — Maps, Destinations & Scenario Objectives
- **MAP-02** `[REF][TODO]` Finite map boundaries with external road entrances/exits acting as traffic sources/sinks.
- **MAP-03** `[REF][TODO]` Destination buildings/zones with throughput targets, thresholds, and O/D demand.
- **MAP-04** `[REF][TODO]` Scenario objective evaluation (vehicles served, throughput, congestion/delay limit, budget, time window), win/fail/rating report.
- **MAP-05** `[IMP][TODO]` Versioned JSON save/load, autosave, corruption recovery, schema migration, and import/export validation.

## M11 — Campaign, Sandbox & Map Editor
- **CMP-01** `[REF][TODO]` Original multi-mission campaign framework with progressive mechanic unlocks (no copied reference maps).
- **CMP-02** `[IMP][TODO]` Configurable sandbox mode (bounds, terrain, budget, demand, obstacles).
- **CMP-03** `[EXT][TODO]` Interactive map/scenario editor (place destinations, exits, obstacles, railways, starting roads, objectives, metadata).

## M12 — Analysis Tools, UI & Polish
- **UI-01** `[IMP][DONE]` Clean pill HUD, `WASD`/`Q`/`E`/`Shift` camera, `Low`/`Medium`/`High` presets, inline SVG favicon.
- **UI-02** `[REF][TODO]` Route view highlighting a selected vehicle's full path, next turn, and destination.
- **UI-03** `[IMP][TODO]` Congestion/density heatmap, queue/delay overlay, capacity/throughput overlay, junction conflict debug overlay.
- **UI-04** `[IMP][TODO]` Vehicle inspector and live performance stats panel (FPS, sim step ms, active vehicles, draw calls).
- **UI-05** `[EXT][TODO]` Tooltips, validation messages, tutorials, accessibility polish, and optional lightweight audio.

## M13 — Release Hardening
- **REL-01** `[IMP][TODO]` GitHub Actions CI workflow running `npm test` and `npm run build` on pushes/PRs.
- **REL-02** `[IMP][TODO]` Save-schema migration tests, error boundaries, browser compatibility matrix, asset license audit, final acceptance test suite.

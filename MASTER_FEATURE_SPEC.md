# Highways Web — Master Feature Specification

**Project:** Highways Web  
**Repository:** https://github.com/Kushanware/HighwaysWeb  
**Default branch:** `main`  
**Current baseline commit:** `9696b3254de2980683fe40553b889028dc81c864` (verify against live Git before planning)  
**Current prototype label:** 0.3  
**Engine:** Three.js + Vite + JavaScript  
**Primary target:** Windows desktop browser; WebGL2-capable hardware  
**Development constraint:** Intel i5 11th gen, RTX 3050 4 GB, 8 GB RAM  

---

## 1. Product vision

Build an independent browser-based road-network engineering and traffic-management simulation. The player should be able to design a road network, configure its lanes and junctions, build grade-separated infrastructure, connect destinations, run deterministic traffic, identify congestion, and improve the network to meet scenario objectives.

This is an independently implemented project inspired by the publicly documented feature category of Highways & Co. It must not copy or redistribute proprietary source code, decompiled implementation, models, textures, audio, or other commercial assets. Recreate concepts and observable behaviours using original code and procedurally generated or clearly licensed resources.

The core gameplay loop is:

1. Inspect the map, roads, obstacles, destinations and traffic demand.
2. Design or modify the road network.
3. Configure road directions, lane counts, lane movements, priorities and controls.
4. Build bridges, tunnels, ramps, rail crossings or other infrastructure where needed.
5. Run the simulation.
6. Inspect routes, queues, throughput and bottlenecks.
7. Improve the network and re-run the simulation.
8. Complete scenario targets or continue in sandbox mode.

## 2. Evidence and feature classification

Maintain three evidence classes in all planning documents:

- **Reference-confirmed:** stated on the official Steam pages or directly observed in supplied gameplay footage.
- **Project implementation:** independently implemented and verified in this repository.
- **Project extension:** additional features proposed for Highways Web that are not claimed to exist in the reference game.

The official public feature list currently documents ten road types, independently configured lane counts per direction, seven height levels including cuttings/tunnels/viaducts, signals, give-way junctions, roundabouts, channelized slip roads, lane connections and priority controls, road widening and class/direction conversion without rebuilding, railways and level crossings, a handcrafted campaign, and deterministic traffic simulation. It also describes vehicles with routes and individual driving behaviour, merging, lane changes, queues, destination traffic thresholds and network evaluation.

A November 2026 official announcement additionally describes a traffic-lights editor, automatic bridges, two-way roads built using one-way roads, route view and snapping guides. Verify exact interaction details through the installed demo/video before treating them as fully specified.

Do not invent exact names or properties for the ten road presets, seven elevation levels, campaign maps or hidden controls. Record unknown details and investigate them from the supplied demo, screenshots or recordings.

## 3. Existing implementation baseline — audit required

The following is the currently reported repository baseline. GSD must verify each item against source code, tests and browser behaviour before marking it complete.

### Task 01 — road foundation
- Modular road geometry under `src/road/`.
- Straight, polyline and curved road construction.
- Highway, avenue and street prototypes.
- Endpoint and mid-road snapping.
- T-junction, four-way and multi-way detection and mesh generation.
- Road markings, stop lines and crosswalks.
- Whole logical-road selection/deletion, undo/redo, clear and budget calculation.

### Task 02 — graphics and camera
- Three.js environment and procedural textures.
- Procedural vehicle categories: car, SUV, van, delivery vehicle, bus and truck.
- Procedural vegetation, buildings and roadside props.
- GLTF/GLB loading architecture with procedural fallback; external models are not bundled by default.
- Low/Medium/High graphics presets.
- WASD movement, Q/E vertical movement, Shift speed boost and mouse camera controls.

### Task 03 / 03.1 — connected traffic
- Directed lane segments and lane-specific junction connectors.
- Route planning over connected lanes.
- IDM-style car following and vehicle-specific dynamics.
- Lane changing, steering, collision checks and spawning/demand.
- Junction signal-cycle and movement reservation logic.
- Whole-road deletion and network rebuild integration.

### Known or reported limitations to re-check
- Live visual traffic-light bulbs may not be synchronised with logical signal phases.
- No complete interactive traffic-light plan editor.
- No complete lane-connection editor UI.
- Roundabouts are not yet implemented as fully routable junctions.
- No configurable road presets/independent lane count editor equivalent to target scope.
- No full seven-level vertical road/terrain system.
- No complete bridges, tunnels, cuttings, viaducts or automatic bridge placement.
- No railway network and level-crossing operation.
- No obstacle editor/road closure system.
- No map/scenario editor, destinations/objectives/campaign framework or production save/load.
- No comprehensive route/congestion/throughput overlays.

## 4. Functional requirements catalogue

### 4.1 Road construction and road properties

**Core tools**
- Select/inspect, draw straight road, draw polyline road, draw curve road, delete whole logical road, upgrade/edit road, split road, join/merge road, parallel-road tool, and construction preview.
- Endpoint snapping, mid-road snapping, grid/snapping guides, snapping priorities, angle/parallel guides, and safe handling of overlapping snap targets.
- Undo/redo as transactional editing operations. A deletion must remove the whole logical road, not a render-mesh fragment.

**Road catalogue**
- Create a data-driven catalogue capable of representing ten road presets. Exact reference names and properties remain to be confirmed from demo evidence.
- Each road preset defines width, shoulders, surface, marking style, speed limit, cost, allowed elevation use, and default lane layout.
- Road type must not hard-code lane topology into rendering code.

**Direction and lanes**
- Configure lane counts independently for each direction.
- Support two-way, one-way forward, one-way reverse and asymmetric cross-sections such as 3+2.
- Support lane width, lane index, direction, speed/capacity metadata, lane restrictions and allowed movement metadata.
- Lane markings and road surface geometry must be derived from the same lane definition.
- Add/remove lanes and widen roads without destroying the road's logical identity.
- Convert road type/direction and upgrade/downgrade roads without rebuilding the road from scratch; preserve connected junctions where feasible and report changes that require user resolution.
- Support dedicated turn lanes and lane-use restrictions: straight-only, left-only, right-only, merge-only, exit-only, bus/emergency restrictions as future extensions.

**Road graph invariants**
- Stable logical IDs for roads, spans, lanes, junctions and connectors.
- Rendering mesh fragmentation must never define logical road identity.
- Roads at different elevations may visually cross but must not create at-grade junctions unless explicitly connected by a ramp.
- Every lane has a directed graph representation with valid start/end nodes and allowed outgoing movements.

### 4.2 Junctions and lane connections

- T-junctions, four-way and multi-arm junctions.
- At-grade intersections with correct surface geometry, curbs, stop lines, pedestrian markings and lane guidance.
- Explicit lane-to-lane movement connections with turn type, movement geometry, source/target lane and conflict set.
- Interactive lane-connection editor: select an incoming lane and enable/disable legal outgoing movements; show preview arrows and invalid movements.
- Priority control: priority road, give way/yield, stop, signal-controlled, uncontrolled rules.
- Junction movement conflict matrix and reservation/occupancy manager.
- Ensure vehicles already inside a junction clear it safely; prevent conflicting movements, starvation and deadlock.
- Handle lane-count mismatches and changing road widths gracefully.
- Support channelized turn islands and slip roads.

### 4.3 Roundabouts

- Small, normal and large roundabout templates; configurable diameter and lane count where applicable.
- Entry/exit road snapping and geometry with correct circulatory direction.
- Entry yield rules, circulating priority, lane assignment and exit selection.
- Lane-to-roundabout and roundabout-to-road connectors.
- Multi-lane spiral/turning paths only when topology supports them.
- Roundabout vehicle routing, collision conflict zones, queueing and throughput tests.
- Undo/redo, deletion, save/load and map compatibility.

### 4.4 Highway interchanges, ramps and slip roads

- On-ramps, off-ramps, entry/exit slip roads, merge and diverge segments.
- Channelized slip roads and turning bypasses.
- Grade-separated crossings with no false at-grade junction.
- Interchange templates as starting points, not rigid prefabs: diamond, trumpet, partial cloverleaf and other feasible layouts.
- Smooth curvature, lane continuity, merge acceleration/deceleration zones, lane drops/adds, realistic merge priority and safe routing.
- Validate geometry and clearance so roads, barriers and supports do not overlap incorrectly.

### 4.5 Vertical construction and terrain

- Seven discrete height levels as documented by the reference. Confirm exact level labels/meaning from demo evidence before finalising UX.
- Proposed internal representation may use seven ordered integer layers around a surface reference, but the mapping must be documented as a project design choice until verified.
- Smooth grade transitions and maximum grade constraints.
- Cuttings, tunnels, viaducts and bridges.
- Automatic bridge generation for supported road/water/rail/road-crossing scenarios, with manual control where automation is ambiguous.
- Bridge decks, piers/supports, retaining walls, tunnel portals, tunnel interiors/lighting and cut/fill side slopes.
- Terrain deformation with cut/fill, embankments, excavation and shoreline/obstacle rules.
- Vertical clearance and structural clearance checks.
- Elevation-aware pathfinding and traffic movement.
- Crossing roads at different levels must not generate intersection meshes or connector movements.

### 4.6 Railways and level crossings

- Railway track segments and railway junctions as a separate network layer.
- Level-crossing placement and road/rail intersection validation.
- Train schedules or deterministic train spawn/route definitions.
- Crossing barriers, warning lights and approach warnings.
- Road traffic stops while a train occupies or is approaching a protected crossing.
- Bridge/underpass alternative where a level crossing is not appropriate.
- Train/road collision prevention and queue spillback checks.

### 4.7 Obstacles, restrictions and incidents

Distinguish visual scenery from gameplay obstacles.

**Static map obstacles**
- Water, buildings, rock formations, protected areas, steep terrain and existing infrastructure.
- Construction placement validation and clear error explanation.

**Roadside safety objects**
- Guardrails, barriers, bollards, fences, signs, cones and road furniture.
- These affect collision/clearance only when designated as solid gameplay objects.

**Dynamic road restrictions (project extensions unless confirmed otherwise)**
- Lane closure, road closure, construction zone, temporary barrier, blocked lane, incident/breakdown and emergency obstruction.
- Restriction zones must affect route planning, spawning, lane changes and traffic simulation.
- Provide safe removal/restoration and clear state display.

### 4.8 Traffic simulation and vehicle behaviour

- Deterministic, fixed-timestep simulation with seeded random number generation and stable update ordering.
- Origin/destination trips and route choice across the connected lane graph.
- Individual vehicle parameters for car, SUV, van, delivery, bus and truck; add emergency/service vehicles only as later extensions.
- Acceleration, braking, speed limits, car following, safe gap, steering, turn speed, lane changing, overtaking, merging, diverging, queueing and route replanning.
- Junction signals, priorities, movement reservations, roundabout rules, railway crossing stops and lane restrictions integrated with vehicle decisions.
- Vehicle spawning based on destination demand and network capacity; safe spawn checks.
- Trip completion at destinations or map exits; no unexplained mid-route disappearance.
- Congestion formation and dissipation; queue spillback and blocked-intersection avoidance.
- Pause, resume, reset, simulation speed controls and optional step-by-step mode.
- Physics is a purpose-built traffic model. Do not add a heavyweight rigid-body engine unless a measured requirement justifies it.

### 4.9 Map boundaries, destinations and gameplay end conditions

- Finite map boundary and clearly defined external road entrances/exits.
- Map exits act as origins/destinations for external traffic demand.
- Destination buildings/areas with configurable demand, required throughput and importance.
- Origin-destination demand matrix or equivalent deterministic demand model.
- Scenario objectives: required traffic served, throughput thresholds, time windows, congestion limits, budget constraints and infrastructure constraints.
- Win/success state when all required objectives are met.
- Failure/timeout state where scenario rules require it; distinguish hard failure from optional performance rating.
- End-of-scenario report: targets met, vehicles served, trips completed, average delay/speed, maximum queue, bottlenecks and score/rating.
- Map must not end merely because all visible roads are connected; ending is controlled by scenario objectives and time/demand rules.

### 4.10 Campaign, sandbox and map editor

- Campaign framework with a sequence of original challenge maps and progressive mechanics introduction.
- Do not copy proprietary maps, names, layouts or assets. Create original scenarios informed by general traffic-engineering puzzle patterns.
- Sandbox mode with adjustable map bounds, terrain, budget, traffic demand and obstacles.
- Map/scenario editor: place destinations, external connections, obstacles, railways, terrain and starting roads; configure objectives and unlocks.
- Map metadata, preview image, difficulty, rules and version.
- Save, load, autosave, recovery and version migration.
- Shareable map files using a documented versioned JSON schema; optional import/export validation.

### 4.11 Analysis, debugging and overlays

- Route view: highlight a selected vehicle's full route, next turn and destination.
- Lane connection overlay and invalid-movement overlay.
- Traffic density and congestion heatmap.
- Vehicle queue and delay display.
- Road/lane capacity and throughput overlay.
- Junction conflict zones and reservation debug overlay.
- Destination throughput progress.
- Vehicle inspector with category, speed, route, current lane, next movement and waiting state.
- Performance panel: active vehicle count, simulation steps, update time, render FPS and draw calls where available.
- Clear separation between player-facing HUD and developer/debug overlays.

### 4.12 UI, accessibility, graphics and audio

- Context-sensitive construction toolbar and property inspector.
- Keyboard and mouse shortcuts with visible hints.
- Road/lane/junction properties panel.
- Tooltips and actionable validation errors.
- Clear placement preview, snapping guides and invalid-placement feedback.
- Graphics settings: Low/Medium/High, sensible defaults for the target laptop, texture and shadow limits.
- Camera navigation: WASD, Q/E, Shift, orbit, zoom, pan; optional focus selected object and reset view.
- Procedural original assets first; only integrate external assets with a verified compatible licence and attribution.
- Optional ambient/interaction audio can be a later polish phase, not a dependency for core simulation.

### 4.13 Project infrastructure and quality

- Versioned data models and schema migrations.
- Transactional command system for construction/editing/undo/redo.
- Save/load validation and corruption recovery.
- Unit tests for pure geometry, graph, physics and simulation functions.
- Integration tests for construction → topology rebuild → routing → simulation → deletion/undo.
- Browser end-to-end checks for critical flows.
- Performance budgets for target hardware.
- No hidden reliance on proprietary resources from the reference game.
- CI workflow to run tests and production build on pushes/pull requests.

## 5. Architecture principles

The current JavaScript/Three.js project should evolve incrementally. Do not rewrite the existing application wholesale.

Separate at least these domains:

- `road/`: geometry, logical road entities, profiles, lane cross-sections and road editing.
- `network/` or an equivalent domain layer: graph nodes, directed lanes, connectors, topology validation and route graph.
- `junctions/`: intersection geometry, roundabouts, conflict zones, priority and movement definitions.
- `infrastructure/`: bridges, tunnels, viaducts, cuttings, railways and crossings.
- `terrain/`: terrain mesh, cut/fill and obstacle placement.
- `traffic/`: demand, route planning, signals, reservations, simulation orchestration and metrics.
- `physics/`: car-following, steering, collision and vehicle dynamics.
- `vehicles/`: vehicle agents and visual models.
- `maps/`: map schema, serialization, destinations and scenario rules.
- `campaign/`: progression and objectives.
- `ui/`: tools, inspectors, overlays and debug panels.
- `assets/`: procedural generators, asset manager, registry and licensed assets.
- `core/`: clock, deterministic random source, commands/history, events and configuration.

Keep rendering separate from authoritative simulation data. The simulation graph and map data must be testable in Node without WebGL. Render meshes should be projections of domain data, not the source of truth.

## 6. Data-model invariants

1. A user-drawn road has one stable logical road ID regardless of render mesh count.
2. Every road has a versioned cross-section with independently directed lanes.
3. Every lane has a stable ID, direction, width, speed/capacity properties and graph endpoints.
4. Every junction connector declares source lane, target lane, movement type, geometry, conflict set and priority constraints.
5. A grade-separated crossing is not a junction unless a ramp physically connects the levels.
6. Bridges/tunnels/railways have explicit vertical clearance and occupancy rules.
7. Traffic routes reference valid lane/connector IDs, not raw render objects.
8. Removing or editing a road invalidates only dependent topology, then safely replans/removes affected vehicles.
9. Undo/redo restores the logical map state and recomputes derived geometry/topology deterministically.
10. Save files are versioned and contain logical data, not transient Three.js objects.

## 7. Recommended GSD milestone and phase roadmap

GSD must refine this roadmap after inspecting the actual repository. Keep phases small and independently testable; do not try to implement every feature in one giant phase.

### M0 — repository discovery and project planning
- Inspect current Git state, commit history, all source modules, tests, `README.md`, `DEVELOPMENT_PROGRESS.md`, and any existing `.planning/` directory.
- Verify actual GSD commands with `/gsd-help`.
- Produce codebase map, architecture notes, verified feature inventory, risks and dependency graph.
- Create/update `.planning/` artifacts and keep `DEVELOPMENT_PROGRESS.md` consistent.
- Do not change gameplay code in M0.

### M1 — reliable simulation and map foundation
- Domain entities and IDs, typed/versioned map schema, fixed-step deterministic clock, seeded RNG, transactional editing commands, topology validation and serialization groundwork.
- Regression tests for current Task 01–03.1 behaviour.

### M2 — road catalogue and advanced road editor
- Data-driven road presets, independent per-direction lanes, asymmetric cross-sections, one-way conversion, road upgrade/widening, turn-lane metadata, road editing without logical ID replacement.

### M3 — lane connection editor and priority controls
- Interactive lane-to-lane movement editing, movement validation, priority rules, visual route/lane overlays and traffic integration.

### M4 — advanced at-grade junctions and roundabouts
- Robust T/four-way/multi-way geometry, roundabout geometry and routing, entry yielding, multi-lane roundabout rules, conflict zones and regression tests.

### M5 — ramps, slip roads and interchanges
- Merge/diverge lane topology, slip roads, ramp geometry, interchange templates and traffic behaviour.

### M6 — seven-level vertical infrastructure
- Height-level model, grades, bridges, automatic bridge placement, viaducts, cuttings, tunnels, portals, clearance and terrain cut/fill.

### M7 — railway and level crossings
- Railway network, train routes/timing, crossing barriers/signals, traffic stopping, grade-separated alternatives.

### M8 — obstacles, roadworks and closures
- Static obstacle placement validation, solid barriers, lane/road closures, work zones and routing/simulation response.

### M9 — traffic realism, determinism and performance
- Origin/destination trips, demand/capacity, route selection/replanning, queue spillback, lane changes, collision handling, deterministic replay, simulation speed controls and performance budget.

### M10 — maps, destinations and scenario objectives
- Map boundaries/exits, destination demand, thresholds, map schema, save/load/import/export, objective evaluation, success/failure and end report.

### M11 — campaign and sandbox/map editor
- Original challenge maps, campaign progression, unlocks, sandbox configuration and user-authored scenarios.

### M12 — analysis tools and UX polish
- Route/congestion/capacity overlays, debug tools, inspectors, tutorials/tooltips, visual polish, accessibility and final regression/performance work.

### M13 — release hardening
- CI, build/release pipeline, save migration, browser compatibility, error handling, documentation, legal/asset audit and final acceptance tests.

## 8. Required verification gates for every GSD phase

A phase cannot be marked complete merely because code was generated.

Each phase must include:

1. A written scope and explicit acceptance criteria.
2. A plan with bounded tasks and identified dependencies.
3. Unit tests for domain logic.
4. Integration tests for changed cross-module flows.
5. `npm test` and `npm run build` results.
6. Browser verification when UI, rendering or input behaviour changed.
7. Screenshot/video evidence where appropriate.
8. Regression checks for road creation, whole-road deletion, undo/redo, traffic and save/load.
9. Known issues and unverified items recorded honestly.
10. An atomic commit only after the phase passes its gates; pushing requires explicit user approval unless the user has explicitly authorised automatic pushes.

Use the following status vocabulary in `DEVELOPMENT_PROGRESS.md`:
- Not Started
- In Progress
- Implemented
- Unit Tested
- Browser Verified
- Pushed

Keep separate columns for code, test, browser and Git status. Do not call a phase complete if any required gate is still open.

## 9. Non-goals and safety boundaries

- Do not copy commercial source code, decompiled code, proprietary assets, maps or proprietary data from Highways & Co.
- Do not claim exact feature parity based solely on marketing copy or a single screenshot.
- Do not replace working systems without an explicit migration plan and regression suite.
- Do not add a large third-party physics engine without profiling and a documented reason.
- Do not bundle large unlicensed model collections.
- Do not implement campaign/map content by copying the reference game's proprietary scenarios.

## 10. Immediate next action

Do not start Task 04 implementation directly from this document.

First use GSD to:
1. Discover the installed GSD version and exact Antigravity command syntax.
2. Audit the existing repository and verify the current baseline.
3. Initialise or update GSD project state under `.planning/` without overwriting existing code or history.
4. Generate a dependency-aware, phased roadmap from this specification.
5. Identify the next smallest phase and its acceptance criteria.
6. Report the planned phases, risks, assumptions and any unknown reference-game details before implementation.

The GSD planning files are the detailed execution source of truth. `MASTER_FEATURE_SPEC.md` is the complete scope reference. `DEVELOPMENT_PROGRESS.md` is the concise, factual project status mirror.

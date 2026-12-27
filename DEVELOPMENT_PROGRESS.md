# Highways Web — Development Progress

Repository: `Kushanware/HighwaysWeb`  
Branch: `main`  
Baseline commit: `7a5f3f7` (Phase 1 pushed on `main`)  
Version: `0.3.0` (Prototype 0.3)  
Detailed planning source of truth: `.planning/ROADMAP.md` · Scope reference: `MASTER_FEATURE_SPEC.md`

Status vocabulary (per `MASTER_FEATURE_SPEC.md` Section 8):  
`Not Started` | `In Progress` | `Implemented` | `Unit Tested` | `Browser Verified` | `Pushed`

## Phase Status Matrix

| Task / Phase | Scope | Code | Test | Browser | Git |
| --- | --- | --- | --- | --- | --- |
| Initial Setup (`e59abc7`) | Merge Prototype 0.1 + 0.2, `.gitignore`, build check | Implemented | Unit Tested (build) | Not Started | Pushed |
| Task 01 (`4cd684e`) | Modular road geometry, snapping, junctions, markings | Implemented | Unit Tested (9/9) | Browser Verified | Pushed |
| Task 01 Fix (`b54638b`) | Stud deletion, curved width, disposal, `tests/road.test.js` | Implemented | Unit Tested (12/12) | Not Started | Pushed |
| Task 02 (`7b8beb2`) | Asset pipeline, 6 vehicles, environment, WASD camera, presets | Implemented | Unit Tested (18/18) | Browser Verified | Pushed |
| Task 03 (`ad9c98a`) | Connected traffic simulation, IDM physics, controllers | Implemented | Unit Tested (28/28) | Browser Verified (load smoke) | Pushed |
| Task 03.1 (`6b1c2e7`) | Lane-specific connectors, conflict reservations, routing guards | Implemented | Unit Tested (30/30) | Not Started | Pushed |
| M0 — GSD Planning (`b8edbe6`) | Repo audit, `.planning/` bootstrap, 7-file codebase map, roadmap | Implemented | Unit Tested (30/30 baseline) | N/A | Pushed |
| M1 / Phase 1 — Foundation (`7a5f3f7`) | Core RNG, fixed-step clock, commands, schema v1, validator, targeted rebuild | Implemented | Unit Tested (38/38) | Partial (HUD/Save/Load; canvas manual check pending) | Pushed |
| Phase 1.1 — QA Bug Fixes | Save/Load revision verification, junction mouth end-cap removal, curve validation, zoom-aware snapping, Phase 2 editor gap doc | Implemented | Unit Tested (42/42) | Browser Verified (junction, curve preview, snap, queuing) | Pushed |
| M2 — Road Catalogue & Editor | 10-preset catalog, independent lanes, widening, split/join | Not Started | Not Started | Not Started | Not Started |
| M3 — Signals & Lane Connections | Live bulbs, priorities, signal editor, lane-connection editor | Not Started | Not Started | Not Started | Not Started |
| M4 — Junctions & Roundabouts | V-bend/scenery polish, roundabout templates & routing | Not Started | Not Started | Not Started | Not Started |
| M5 — Ramps & Interchanges | Slip roads, merge/diverge, interchange starter templates | Not Started | Not Started | Not Started | Not Started |
| M6 — 7-Level Vertical Infra | Levels, grades, auto bridges, viaducts, tunnels, cut/fill | Not Started | Not Started | Not Started | Not Started |
| M7 — Railways & Crossings | Rail layer, trains, barriers, signals, crossing stops | Not Started | Not Started | Not Started | Not Started |
| M8 — Obstacles & Closures | Solid obstacle checks, roadworks, closures, incidents | Not Started | Not Started | Not Started | Not Started |
| M9 — Traffic Realism & Perf | O/D demand, spillback, deterministic replay, profiling | Not Started | Not Started | Not Started | Not Started |
| M10 — Maps & Objectives | Boundaries, exits, destinations, save/load, win/fail report | Not Started | Not Started | Not Started | Not Started |
| M11 — Campaign & Editor | Original puzzles, sandbox mode, map/scenario editor | Not Started | Not Started | Not Started | Not Started |
| M12 — Overlays & Polish | Route view, heatmaps, inspectors, tooltips, optional audio | Not Started | Not Started | Not Started | Not Started |
| M13 — Release Hardening | CI workflow, migrations, browser matrix, license audit | Not Started | Not Started | Not Started | Not Started |

## Verified State (Local QA fixes on top of pushed HEAD `7a5f3f7`)
- `npm test`: **42/42 passing** (`tests/road.test.js`: 15, `tests/assets-camera.test.js`: 6, `tests/traffic-physics.test.js`: 12, `tests/core-schema.test.js`: 9).
- `npm run build`: **Succeeded** (`2.00s`, 43 modules, `dist/assets/index-DVzheZw0.js`).
- Local fixes added for Save/Load revision verification, junction-mouth end-cap/pole clearance, minimum turn-radius curve validation, and zoom-aware deterministic snapping (awaiting manual browser verification and commit approval).

## Priority 5 — Road Editing Usability Gaps (Documented for Phase 2)
Current selection (`src/main.js` Select mode) only reports `type`, `points.length`, `length`, and connected junction count in the status pill. Missing for Phase 2:
- Highlighted whole-road visual selection outline & property inspector panel.
- Editing existing control points / curvature in place while keeping the same logical road ID.
- Changing road type, adding/removing directional lanes, widening/upgrading, and flipping one-way direction without deleting/rebuilding.
- Split, join/merge, and parallel-road tools integrated cleanly with `CommandHistory` undo/redo.

## Known Open Items & Risks
- Task 03.1 (`6b1c2e7`) has full automated test coverage (30/30) and clean build, but still needs dedicated interactive browser verification of multi-lane junction turns and conflict reservations (scheduled in M1 Phase 1.4).
- Signal phases are logical in `JunctionController`; roadside traffic-light props are static until M3 Phase 3.1.
- Traffic uses `Math.random()`, variable frame `dt`, and clears all vehicles on road edits — tracked in `.planning/INGEST-CONFLICTS.md` for M1.
- Reference-game exact names/specs for the 10 road presets, 7 elevation level labels, and official campaign maps remain TBD pending demo/footage verification.
- Minor scenery polish remains (a few trees/fences sit close to buildings; extreme sharp highway polyline V-bends can overlap inner markings) — tracked in M4 Phase 4.1.

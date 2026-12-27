# Phase 2 Summary — M2: Road Catalogue & Advanced Road Editor

- **Date:** 2026-12-27
- **Plans completed:** `02-01` through `02-05`
- **Status:** Implemented · Unit Tested (`56/56`) · Build Passing (`1.41s`) · Browser Verification Pending (Chrome remote debugging unavailable; manual check requested)
- **Git status:** Local uncommitted working tree (on top of pushed baseline `27c26ab`)

## Delivered Changes

### 02-01 — Data-Driven 10-Preset Road Catalogue
- Created `src/road/catalogue.js` (pure JS, zero Three.js logic) with 3 `baseline` presets (`highway`, `avenue`, `street`) and 7 original `project-extension` presets (`expressway`, `arterial`, `boulevard`, `collector`, `local-oneway`, `service-lane`, `rural-road`).
- Derived `src/road/constants.js` (`ROAD_TYPES`, `buildRoadSpec`, `getRoadSpec`) and `src/physics/VehicleProperties.js` (`ROAD_SPEED_LIMITS`, `getRoadSpeedLimit`) dynamically from the catalogue.
- Extended `src/maps/schema.js` (`schemaVersion: 1` preserved) to validate all 10 presets and optional `forwardLanes`, `reverseLanes`, and `laneWidth` overrides while keeping legacy v1 saves backward compatible.

### 02-02 — Independent Directional Lane Cross-Sections
- Created `src/road/crossSection.js` (`buildCrossSection`, `clampLaneCount`, `MAX_LANES_PER_DIRECTION = 5`) supporting two-way symmetric (`1+1`, `2+2`, `3+3`), asymmetric (`3+2`, `2+1`), and one-way (`2+0`, `0+2`, `1+0`) configurations from a single source of truth.
- Wired `crossSection` into:
  - `src/road/geometry.js` (road widths & category-aware `validateRoadCurve`)
  - `src/road/markings.js` (shifted `centerDividerOffset` on asymmetric roads, omitted center markings on one-way roads, multi-lane dashed `laneDividerOffsets`, incoming-only stop lines matching asymmetric carriageway widths)
  - `src/road/intersections.js` (custom widths/overrides in bounds, hits, and junction arms)
  - `src/road/validator.js` (preset existence & `forwardLanes + reverseLanes >= 1`)
  - `src/traffic/LaneManager.js` (emits `+1`/`-1` segments only where lanes exist; general N→M `computeLaneMovementPairs`)
  - `src/road/network.js` (category asphalt texture fallback across all 10 presets; directional `getVehicleRoutes()`)

### 02-03 — Non-Destructive Road Editing API
- Added `updateRoadProperties(roadId, patch)`, `updateRoadPoints(roadId, nextPoints, curveMode)`, and `flipRoadDirection(roadId)` to `RoadNetwork`, preserving stable logical `road.id`, recomputing `crossSection`/`cost`, and rebuilding affected junctions/studs incrementally.
- Hardened `TrafficManager.rebuild()` to clamp retained vehicle `laneIndex`, `targetLaneIndex`, and `lateralOffset` when a road's lane count changes.

### 02-04 — Road Property Inspector & Selection Highlight
- Created `src/ui/RoadInspector.js`: compact right-side pill showing `road.id`, direction badge (`Two-way` / `Asym F+R` / `One-way →/←`), length, cost, total width, preset selector (all 10 presets), forward/reverse lane steppers (`0–5`), **Flip**, **Split**, **Join**, **Parallel**, and **Delete**.
- Updated `index.html`, `src/style.css`, and `src/main.js` to populate `#roadType` dynamically from `listRoadPresets()`, draw a lightweight cyan 3D selection border along the selected road's outer edges, and route every inspector edit through `CommandHistory`.

### 02-05 — Precision Editing Tools & Angle Guides
- Created `src/road/editingTools.js`: `splitRoadAtDistance()`, `canJoinRoads()`, `joinRoads()`, and `createParallelRoadPoints()` (with `validateRoadCurve` guard).
- Added `snapAngleGuide()` (`15°` steps, `4°` tolerance) to `src/road/intersections.js` and integrated it into `src/main.js` pointer preview when no road snap is active.

## Verification Results
- `npm test`: **56/56 passing** (`385.5 ms`) across 8 test files (`tests/road.test.js`, `tests/assets-camera.test.js`, `tests/traffic-physics.test.js`, `tests/core-schema.test.js`, `tests/road-catalogue.test.js`, `tests/cross-section.test.js`, `tests/road-editing.test.js`, `tests/road-editing-tools.test.js`).
- `npm run build`: **Succeeded** (`1.41s`, 47 modules, `dist/assets/index-AQztY_k-.js`, `765.63 kB`).
- **Browser check:** Could not connect (`Chrome` remote debugging not enabled / `DevToolsActivePort` missing). Manual verification of the `#roadType` 10-preset dropdown, `#roadInspector` interactions, selection highlight, and visual layout on `http://localhost:5173/` is pending.
- **Note:** Vite build prints the existing bundle-size advisory (`> 500 kB`); code-splitting is deferred to M12/M13 polish.

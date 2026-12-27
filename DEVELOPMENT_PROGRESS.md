# Highways Web — Development Progress

Repository: `Kushanware/HighwaysWeb`  
Branch: `main`  
Version: `0.3.0` (Prototype 0.3)

## Completed Milestones

### Initial Setup & Prototype Merge (`e59abc7`)
- Merged Prototype 0.1 and Graphics Prototype 0.2 into a clean Vite + Three.js project.
- Added `.gitignore`, instanced initial trees, and verified production build.

### Task 01 — Road Geometry, Snapping, Junctions & Markings (`4cd684e`)
- Modular road engine under `src/road/`:
  - `constants.js`, `geometry.js`, `intersections.js`, `junctionMesh.js`, `markings.js`, `network.js`
- Smooth straight, polyline (`road`), and spline (`curve`) roads with grounded embankment skirts.
- Endpoint snapping (priority bonus) and mid-road centerline snapping (`2.8` world units) with pulsing indicator.
- Automatic XZ intersection detection, clustering, and real triangulated junction decks with quadratic Bezier curb fillets.
- Flat quad-ribbon road markings, highway double-yellow centerlines & lane dividers, stop lines, zebra crosswalks, and instanced reflective studs.
- Incremental rebuilds, select/delete, undo/redo, clear, and live budget tracking.

### Task 01 Stabilization (`b54638b`)
- Fixed leftover instanced road studs when deleting isolated/final roads.
- Fixed curved road inner-side width pinching using curvature-radius limits.
- Added `recalcSpent()` (exact budget accuracy), duplicate/invalid point guards, numeric clearance lookup, and `RoadNetwork.dispose()`.
- Added initial automated test suite (`tests/road.test.js`, 12 tests).

### Task 02 — 3D Asset Pipeline, Environment, Vehicles & Camera (`7b8beb2`)
- Integration-ready GLTF/GLB asset architecture under `src/assets/` (`AssetRegistry.js`, `ModelLoader.js`, `AssetManager.js`, `ProceduralTextures.js`, `VehicleAssets.js`, `EnvironmentAssets.js`).
- Verified CC0 sources documented in `assets/ASSET_CREDITS.md` and `assets/asset-manifest.json`; unbundled GLBs stay disabled by default so zero 404s occur.
- Stylized procedural fallbacks: 6 vehicle categories (`car`, `suv`, `van`, `delivery`, `bus`, `truck`), instanced vegetation (oak, pine, bush, grass, rock), 5 building archetypes, roadside props, lake-safe placement, and dynamic road clearance.
- `WASD` + `Q`/`E` + `Shift` camera navigation (`src/camera/CameraController.js`) integrated with `OrbitControls`.
- `Low` / `Medium` (default) / `High` graphics presets (`src/config/graphics.js`).
- Inline SVG favicon (removed `/favicon.ico` 404).
- Added `tests/assets-camera.test.js` (6 tests).

### Task 03 — Connected Traffic Simulation & Physics (`ad9c98a`)
- Added modular simulation architecture:
  - `src/traffic/`: `TrafficManager.js`, `TrafficSpawner.js`, `RoutePlanner.js`, `LaneManager.js`, `JunctionController.js`, `TrafficDemand.js`
  - `src/physics/`: `VehicleDynamics.js`, `CarFollowing.js`, `SteeringSystem.js`, `CollisionSystem.js`, `LaneChanging.js`, `VehicleProperties.js`
  - `src/vehicles/`: `VehicleController.js`, `VehicleFactory.js`
- Connected multi-hop routing across Bezier junction connectors, IDM car-following, signal cycles, T-junction yielding, steering, lane changes, and demand-based spawning.
- Replaced old span-wrapping vehicle loop in `src/main.js`.
- Added `tests/traffic-physics.test.js`.

### Task 03.1 — Traffic Simulation Hardening (`6b1c2e7`)
- Upgraded `LaneManager.js` to generate true lane-specific Bezier connectors matching exact `fromLaneIndex` / `toLaneIndex` offsets with turn classification and realistic lane-movement rules (`2→2`, `2→1`, `1→2`, U-turns rejected).
- Precomputed per-junction movement `conflicts` lists and added reservation/lock management in `JunctionController.js` (compatible movements proceed simultaneously; crossing/merging movements yield safely; starvation timeout prevents deadlocks).
- Added per-segment and per-junction broad-phase spatial indexing in `CollisionSystem.js`.
- Hardened `LaneChanging.js` to stay locked in turn lanes within `14m` of junctions and reject changes that break upcoming lane connectivity.
- Updated `RoutePlanner.js` and `TrafficSpawner.js` to track `(laneId, laneIndex)` pairs across every hop.
- Updated `VehicleController.js` and `TrafficManager.js` for pre-entry reservation, automatic lock release on exit/removal, and seamless `toLaneIndex` transitions.
- Expanded `tests/traffic-physics.test.js` to bring total test count to **30/30 passing**.

## Verification Baseline
- `npm test`: **30/30 passing** (`tests/road.test.js`, `tests/assets-camera.test.js`, `tests/traffic-physics.test.js`).
- `npm run build`: **Succeeded** cleanly with Vite into `dist/`.

## Known Limitations
- Signal phases are logical inside `JunctionController`; roadside traffic-light props are not yet animated to display live red/amber/green colors.
- No interactive UI yet for editing traffic-light timing, junction priorities, or lane connections.
- Minor scenery placement polish remains (isolated trees/fences near buildings; extreme sharp highway polyline V-bends can overlap inner markings).
- No terrain deformation, bridges, tunnels, railway crossings, roundabouts, or save/load files yet.

## Planned Next: Task 04
- Live visual traffic-light signal colors synced to `JunctionController`.
- Interactive traffic-light timing and phase editing UI.
- Editable junction priorities (yield / stop / signalized / priority road).
- Editable lane-connection controls leveraging `LaneManager`'s lane-specific connector model.
- Roundabout junction geometry and routing support.

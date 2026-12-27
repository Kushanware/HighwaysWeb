# Architecture

## Layer Overview
`Highways Web` uses a modular ES-module architecture orchestrated from `src/main.js` (514 lines):

```text
src/main.js (scene, renderer, lighting, HUD events, animation loop)
 ├── src/config/graphics.js       (Low / Medium / High quality presets)
 ├── src/camera/CameraController  (WASD + Q/E + Shift paired with OrbitControls)
 ├── src/assets/                  (AssetManager, Registry, ModelLoader, ProceduralTextures, Vehicles, Environment)
 ├── src/road/                    (constants, geometry, intersections, junctionMesh, markings, network)
 ├── src/traffic/                 (TrafficManager, LaneManager, RoutePlanner, JunctionController, Demand, Spawner)
 ├── src/physics/                 (VehicleProperties, CarFollowing/IDM, Dynamics, Steering, Collision, LaneChanging)
 └── src/vehicles/                (VehicleController, TrafficVehicleFactory)
```

## Key Data Flows
1. **Road Construction:** `pointerdown` → `snapPointToRoad()` (`2.8` units) → `buildRoadCurve()` → `RoadNetwork.addRoad()` → `detectRoadIntersections()` → analytical curb setbacks → trimmed span deck/skirts + triangulated junction polygons + Bezier fillets + flat quad markings + instanced studs.
2. **Environment Sync:** On every road edit (`add`/`delete`/`undo`/`redo`/`clear`), `EnvironmentManager.updateRoadClearance()` hides instanced vegetation/buildings overlapping road corridors and regenerates roadside props.
3. **Traffic Simulation:** `TrafficManager.rebuild()` invokes `LaneManager.build(roads, junctions)` to construct directed lane segments and lane-specific Bezier junction connectors with precomputed conflict lists, then rebuilds `JunctionController` states. Each frame, `TrafficManager.update(dt)` updates signals, paces spawning via `TrafficDemand`, builds a per-segment/per-junction broad-phase spatial index, and ticks each `VehicleController` (lane change → desired speed → IDM acceleration → conflict reservation → dynamics → steering → mesh transform).

## Architectural Separation Status
- Pure JS / Node-testable without WebGL: `src/road/*`, `src/physics/*`, `src/traffic/*`, `src/assets/AssetRegistry.js`, `src/camera/CameraController.js` pure helpers, `src/config/graphics.js`.
- Coupled to DOM/WebGL: `src/main.js`, `src/assets/ProceduralTextures.js`, `src/assets/ModelLoader.js`, `src/assets/EnvironmentAssets.js`, `src/assets/VehicleAssets.js`.

# Existing Codebase Context

Verified module counts (`src/` + `tests/` = 33 files, ~6,600 lines):
- `src/main.js` (514 lines), `src/style.css` (34 lines), `index.html` (57 lines)
- `src/road/` (6 files): `constants.js`, `geometry.js`, `intersections.js`, `junctionMesh.js`, `markings.js`, `network.js`
- `src/assets/` (6 files): `AssetManager.js`, `AssetRegistry.js`, `EnvironmentAssets.js`, `ModelLoader.js`, `ProceduralTextures.js`, `VehicleAssets.js`
- `src/camera/CameraController.js`, `src/config/graphics.js`
- `src/physics/` (6 files): `CarFollowing.js`, `CollisionSystem.js`, `LaneChanging.js`, `SteeringSystem.js`, `VehicleDynamics.js`, `VehicleProperties.js`
- `src/traffic/` (6 files): `JunctionController.js`, `LaneManager.js`, `RoutePlanner.js`, `TrafficDemand.js`, `TrafficManager.js`, `TrafficSpawner.js`
- `src/vehicles/` (2 files): `VehicleController.js`, `VehicleFactory.js`
- `tests/` (3 files, 30 tests passing): `road.test.js` (12), `assets-camera.test.js` (6), `traffic-physics.test.js` (12)

Missing target domains (not yet created):
- `src/core/` (fixed-step clock, seeded RNG, command/transaction system, event bus)
- `src/maps/` (versioned JSON schema, serialization, destinations, boundaries, objectives)
- `src/infrastructure/` (bridges, tunnels, viaducts, cuttings, railways, crossings)
- `src/terrain/` (cut/fill deformation, elevation levels, obstacle layer)
- `src/campaign/` (progression, unlocks, original scenario maps)
- `src/ui/` (modular inspectors, editors, overlays, debug panels extracted from `src/main.js`)

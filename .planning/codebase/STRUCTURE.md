# Structure

```text
HighwaysWeb/
├── index.html                  # HUD layout, inline SVG favicon, WASD legend, quality selector
├── package.json                # v0.3.0 scripts: dev, build, preview, test
├── README.md                   # Setup, scripts, current progress & limitations
├── DEVELOPMENT_PROGRESS.md     # Phased status matrix (Code/Test/Browser/Git)
├── MASTER_FEATURE_SPEC.md      # Complete target specification (M0-M13)
├── assets/
│   ├── ASSET_CREDITS.md        # License credits & CC0 candidate registry
│   └── asset-manifest.json     # Machine-readable asset manifest
├── public/assets/              # Drop-in directories (vehicles, buildings, vegetation, roads, props, textures, environment)
├── src/
│   ├── main.js                 # Scene setup, input, HUD wiring, animation loop (514 lines)
│   ├── style.css               # Pill HUD styling (34 lines)
│   ├── assets/                 # AssetManager, AssetRegistry, ModelLoader, ProceduralTextures, VehicleAssets, EnvironmentAssets
│   ├── camera/                 # CameraController.js
│   ├── config/                 # graphics.js
│   ├── physics/                # CarFollowing, CollisionSystem, LaneChanging, SteeringSystem, VehicleDynamics, VehicleProperties
│   ├── road/                   # constants, geometry, intersections, junctionMesh, markings, network
│   ├── traffic/                # JunctionController, LaneManager, RoutePlanner, TrafficDemand, TrafficManager, TrafficSpawner
│   └── vehicles/               # VehicleController, VehicleFactory
└── tests/
    ├── road.test.js            # 12 tests (geometry, snapping, junctions, delete, undo/redo)
    ├── assets-camera.test.js   # 6 tests (registry, vehicles, WASD math, presets, lake/road exclusion)
    └── traffic-physics.test.js # 12 tests (IDM, dynamics, steering, lane connectors, conflicts, routing, sim)
```

# Conventions

- **Modules & Syntax:** Plain ES modules with named exports for pure functions and class exports for stateful managers; no TypeScript, bundler plugins, or linters.
- **Coordinate System:** Right-handed Three.js Y-up (`X`, `Z` ground plane, `Y` elevation). Road decks sit at `ROAD_TOP_Y = 0.17`; skirts dip to `-0.02`; markings sit at `0.19` / `0.196` with `polygonOffset`.
- **Right-Hand Traffic:** Positive travel tangent `(tx, tz)` uses right-hand lateral normal `(-tz, tx)`. Reverse lanes swap tangent sign cleanly inside `LaneManager`.
- **Resource Safety:** Shared geometries/materials flagged with `userData.sharedGeometry` / `userData.sharedMaterial`; dynamic road/junction/stud buffers disposed explicitly on removal/rebuild.
- **Asset Safety:** Procedural fallbacks always available; external `.glb` entries stay `enabled: false` until local CC0 files exist.
- **Naming:** PascalCase for manager/factory classes and their filenames; camelCase for helper modules and pure functions; kebab/dot notation for logical asset IDs (`vehicle.car`, `prop.trafficLight`).
- **Commits:** Conventional commits (`feat:`, `fix:`, `docs:`).

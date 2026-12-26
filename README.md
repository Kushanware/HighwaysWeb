# Highways Web — Prototype 0.2

An independent browser prototype for experimenting with road-building gameplay, built with Three.js and Vite. It does not contain or redistribute any commercial game's source code or proprietary assets.

## Requirements
- Node.js 20.19+ or 22.12+
- Internet connection for the initial `npm install`

## Run on Windows
1. Open this folder (`HighwaysWeb`) in Antigravity or VS Code.
2. Open the integrated terminal (PowerShell).
3. Run:

```powershell
npm install
npm run dev
```

4. Open the local address Vite prints, usually `http://localhost:5173`.

## Scripts
- `npm run dev` — start the Vite dev server
- `npm run build` — build production bundle into `dist/`
- `npm run preview` — preview the production bundle
- `npm test` — run automated road geometry, snapping, intersection, and lifecycle tests (`tests/road.test.js`)

## Implemented features
- **3D environment**: procedural mottled terrain texture, dry field and scrub patches, warm daylight with `ACESFilmicToneMapping` and `FogExp2`, soft shadows, 620 instanced low-poly trees, wooden fence fragments, and a bezier lake with shoreline.
- **Road construction**: highway (`5.8` units, 2 lanes each way), avenue (`4.2` units, 1 lane each way), and street (`3.2` units, 1 lane each way) road types supporting straight, polyline (`road` tool), and centripetal spline (`curve` tool) modes.
- **Road geometry engine (`src/road/geometry.js`)**: arc-length sampling with curvature refinement, curvature-aware miter-clamped left/right edge calculation, grounded embankment skirts, and flush junction-mouth trimming.
- **Snapping & intersection detection (`src/road/intersections.js`)**: endpoint snapping (priority bonus) and mid-road centerline snapping within `2.8` world units with a visual pulsing indicator; XZ segment crossing detection, endpoint-to-road contact checks, self-intersection checks, and width-scaled hit clustering.
- **Junctions & markings (`src/road/junctionMesh.js`, `src/road/markings.js`)**: triangulated junction decks with quadratic Bezier curb fillets, flat quad-ribbon edge/center/lane markings, reflective instanced edge studs, fillet border lines, stop lines, and pedestrian zebra crosswalks where space permits.
- **Editing & traffic demo (`src/road/network.js`, `src/main.js`)**: incremental rebuild of affected roads/junctions, select, delete, undo/redo (`Ctrl+Z` / `Ctrl+Y`), clear, live budget tracking, and right-hand lane-following vehicle animation.

## Known limitations
- Traffic vehicles currently travel and wrap along individual road spans rather than routing through connected junctions (`RoadNetwork.getConnectedGraph()` exposes node/edge topology for a future routing pass).
- Procedural trees and fences are not yet cleared around the lake shoreline or beneath newly built roads.
- No terrain deformation, bridges, railway crossings, roundabouts, save/load files, or custom favicon yet.

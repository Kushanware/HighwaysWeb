# Highways Web — Prototype 0.3

An independent browser prototype for experimenting with road-building and traffic simulation, built with Three.js and Vite. It does not contain or redistribute any commercial game's source code or proprietary assets.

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
- `npm test` — run automated road, asset/camera, and traffic/physics tests (`tests/*.test.js`)

## Development Progress
- **Task 01 (Complete):** Modular road geometry engine (`src/road/`), endpoint & mid-road snapping, XZ intersection detection, T-junction / four-way / multi-way triangulated junction meshes with Bezier curb fillets, flat quad-ribbon markings, stop lines, zebra crosswalks, select/delete, undo/redo, clear, and budget tracking.
- **Task 02 (Complete):** Reusable GLTF/GLB asset pipeline (`src/assets/`) with procedural fallbacks (zero 404s by default), 6 stylized vehicle categories (`car`, `suv`, `van`, `delivery`, `bus`, `truck`), instanced vegetation (oak, pine, bush, grass, rock), 5 building archetypes, roadside props, lake-safe placement, procedural PBR terrain/asphalt/shoulder/water textures, `WASD`+`Q`/`E`+`Shift` camera navigation (`src/camera/CameraController.js`), and `Low`/`Medium`/`High` graphics presets (`src/config/graphics.js`).
- **Task 03 & 03.1 (Complete):** Connected traffic simulation (`src/traffic/`), vehicle physics (`src/physics/`), and vehicle controllers (`src/vehicles/`) featuring:
  - Lane-specific Bezier junction connectors matching exact incoming/outgoing lane offsets (`fromLaneIndex` / `toLaneIndex`) and turn-type movement rules
  - Precomputed junction movement conflict lists and reservation/lock management (compatible non-crossing movements run together; crossing/merging movements yield safely with starvation protection)
  - Four-way/multi-way signal cycling (`green` → `amber` → `all-red`), T-junction through-road priority with stem yielding, and free-flow connectors
  - IDM car-following, virtual stop-line braking, broad-phase per-segment collision checking, rate-limited steering with subtle pitch/roll tilt, and lane-change connectivity guards (no changing lanes into wrong turn lanes or inside junctions)
  - Lane-legal BFS & multi-hop connected route planning (`RoutePlanner`) and clear-gap spawning (`TrafficSpawner` + `TrafficDemand`)

## Known limitations
- Signal phases are currently logical inside `JunctionController`; roadside traffic-light props are not yet animated to mirror live signal colors.
- No interactive traffic-light or lane-connection editor UI yet.
- Minor scenery polish items remain (a few trees/fences can sit close to buildings; extreme sharp highway polyline V-bends can produce overlapping inner markings).
- No terrain deformation, bridges, tunnels, railway crossings, roundabouts, or save/load files yet.

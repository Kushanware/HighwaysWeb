# Highways Web — Prototype 0.2

An independent browser prototype for experimenting with road-building gameplay. It does not contain or redistribute Highways & Co. proprietary source code or assets.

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

## Current features
- Procedural mottled terrain texture with dry field and scrub patches
- Warm daylight, `FogExp2`, `ACESFilmicToneMapping`, and soft shadow setup
- Instanced low-poly tree clusters (620 trees) with varied foliage colors and wooden fence fragments
- Shaped bezier lake with shoreline layer and glossy physical water material
- Straight/polyline and curve road placement with live rubber-band preview and vertex dots
- Highway, avenue, and street road widths with edge lines, dashed lane markings, and reflective edge studs
- Budget estimate, select/delete, undo/redo, clear, and moving vehicle demonstration

## Known limitations
This is an early stylized prototype, not a port of the commercial game. Roads are simple ribbons and the traffic demo follows road centerlines independently. There are no true junction meshes, lane routing, terrain deformation, bridges, railway crossings, or save files yet.

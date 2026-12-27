# Testing

## Runner & Command
- `npm test` executes `node --test tests/road.test.js tests/assets-camera.test.js tests/traffic-physics.test.js`
- Latest verified baseline: **30/30 passing** (`~219 ms`)
- Production build check: `npm run build` (**passing**, `2.07s`, 37 modules)

## Current Coverage (30 tests)
- **`tests/road.test.js` (12):** control-point sanitization, curved road width preservation, polyline geometry, `segmentIntersectXZ`, endpoint/mid-road snapping, isolated road deletion stud cleanup, partial stud update on delete, T/4-way/multi-way junctions & dissolution, undo/redo snapshots & exact budget, empty-geometry disposal, overlapping trim span merging, sharp curved highway routes.
- **`tests/assets-camera.test.js` (6):** registry categories & disabled defaults, 6 vehicle categories, `computeCameraMoveVector` (WASD/Q/E/Shift/diagonal normalization), `shouldIgnoreCameraKey`, graphics presets, `isInsideLake` & `isNearAnyRoad`.
- **`tests/traffic-physics.test.js` (12):** vehicle properties & speed limits, IDM car-following & barrier stop, dynamics clamping/pitch/roll, steering wrap/rate-limit/lateral step, lane-specific Bezier connectors & conflict pairs, turn direction & lane-movement rules, conflict reservation lock/release, 4-way signal cycling (`green`/`amber`/`all-red`), demand scaling, leader & spawn checks, lane-change turn-lane lockout, end-to-end 4-way `TrafficManager` run & deletion cleanup.

## Gaps Not Yet Automated
- Deterministic seeded-replay test (blocked by `Math.random()` usage until M1).
- Versioned map schema round-trip & migration tests (M1/M10).
- Queue spillback / blocked-intersection deadlock stress tests (M9).
- Automated Playwright/browser E2E regression tests (currently manual browser verification).

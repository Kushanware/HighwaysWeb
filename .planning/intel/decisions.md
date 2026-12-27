# Locked Decisions (from MASTER_FEATURE_SPEC.md & Existing Codebase)

1. **Independent clean-room implementation:** Do not copy proprietary code, decompiled implementation, assets, maps, or data from Highways & Co.
2. **Incremental evolution, no wholesale rewrite:** Preserve existing `src/road/`, `src/assets/`, `src/camera/`, `src/config/`, `src/physics/`, `src/traffic/`, and `src/vehicles/` modules and all 30 passing tests.
3. **Simulation decoupled from rendering:** Logical road/lane/junction/map data must remain pure JS testable in Node without WebGL; Three.js meshes are projections only.
4. **Purpose-built traffic physics:** Use the existing IDM/steering/collision model rather than adding a heavyweight rigid-body engine unless profiling justifies it.
5. **Logical IDs & invariants:** One user-drawn road = one stable logical road ID; grade-separated crossings must never create at-grade junctions without a connecting ramp; save files hold versioned logical data only.
6. **Evidence taxonomy:** Classify all features as `Reference-confirmed`, `Project implementation`, or `Project extension`. Never invent unverified reference-game names/numbers.
7. **Procedural/CC0 assets first:** Keep external GLBs disabled by default until verified CC0 files are supplied under `public/assets/`.
8. **Strict verification gates:** Separate `Code`, `Test`, `Browser`, and `Git` statuses in `DEVELOPMENT_PROGRESS.md`. Never push or publish without explicit user approval.

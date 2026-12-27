# Integrations

- **External Runtime APIs:** None. App runs 100% client-side in the browser.
- **3D Asset Pipeline:** `src/assets/ModelLoader.js` integrates `GLTFLoader` and `THREE.TextureLoader` for optional drop-in `.glb`/`.gltf` files under `public/assets/`.
  - All 20 entries in `src/assets/AssetRegistry.js` default to `enabled: false`, rendering procedural fallback geometry with zero 404 network requests.
  - Documented CC0 1.0 candidate sources: Kenney, Quaternius, Poly Haven, ambientCG (`assets/ASSET_CREDITS.md`, `assets/asset-manifest.json`).
- **Source Control:** Git + GitHub (`Kushanware/HighwaysWeb`, branch `main`).
- **CI/CD:** Not yet configured (planned in M13).
- **Persistence / Save API:** Not yet implemented; undo/redo uses in-memory `RoadNetwork.snapshot()` arrays (versioned JSON save/load planned in M1/M10).
- **Analytics / Audio / Telemetry:** None.

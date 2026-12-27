# Technical & Hardware Constraints

- **Development hardware:** Intel i5 11th gen, NVIDIA RTX 3050 4 GB VRAM, 8 GB DDR4 RAM, Windows 11.
- **Target runtime:** Windows desktop browser with WebGL2 support.
- **Stack:** JavaScript (ES modules), Three.js `^0.180.0`, Vite `^7.1.12`, Node `node:test` runner.
- **Performance rules:** Instanced repeated geometry, shared materials/geometries, capped texture/shadow resolutions (`Low`/`Medium`/`High` presets, default `Medium`), avoid per-frame allocations, broad-phase spatial checks.
- **Legal/IP:** CC0 1.0 or clearly licensed assets only; original scenarios/maps only; zero copied proprietary content.
- **Process:** Small independently testable phases; keep `.planning/` and `DEVELOPMENT_PROGRESS.md` synchronized; browser verification for UI/visual/interactive changes; no pushes without explicit user approval.

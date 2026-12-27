# Highways Web — 3D Asset Credits

This project uses an integration-ready GLTF/GLB asset pipeline (`src/assets/`) paired with original stylized procedural fallback models created specifically for **Highways Web**.

No proprietary assets, models, textures, sounds, or code from *Highways & Co.* or any commercial game are included.

## Current Runtime Assets

All runtime assets currently render using **original procedural fallback geometry and procedural canvas textures** so the app ships with zero missing files, zero 404 requests, and low memory usage.

| Category | Asset IDs | Runtime Source | Licence |
| --- | --- | --- | --- |
| Vehicles | `vehicle.car`, `vehicle.suv`, `vehicle.van`, `vehicle.delivery`, `vehicle.bus`, `vehicle.truck` | Procedural (`src/assets/VehicleAssets.js`) | Project license (Original) |
| Vegetation | `vegetation.oak`, `vegetation.pine`, `vegetation.bush`, `vegetation.grass`, `vegetation.rock` | Procedural (`src/assets/EnvironmentAssets.js`) | Project license (Original) |
| Buildings | `building.house`, `building.commercial`, `building.industrial`, `building.warehouse`, `building.roadside` | Procedural (`src/assets/EnvironmentAssets.js`) | Project license (Original) |
| Roadside Props | `prop.streetlight`, `prop.sign`, `prop.barrier`, `prop.guardrail`, `prop.utilityPole`, `prop.fence`, `prop.trafficLight` | Procedural (`src/assets/EnvironmentAssets.js`) | Project license (Original) |
| Textures | Terrain, asphalt (color/bump/roughness), shoulder, water ripples | Procedural canvas (`src/assets/ProceduralTextures.js`) | Project license (Original) |

## Verified Compatible CC0 Sources (Ready for Optional Drop-In)

When dropping external `.glb`/`.gltf` files into `public/assets/`, place them at the paths listed in `src/assets/AssetRegistry.js` and flip `enabled: true` on the entry. The following legitimate CC0 1.0 Public Domain sources are recommended:

| Pack / Library | Source URL | Creator | Licence | Category |
| --- | --- | --- | --- | --- |
| Kenney Car Kit | https://kenney.nl/assets/car-kit | Kenney | CC0 1.0 Universal (Public Domain) | Vehicles |
| Kenney City Kit (Suburban) | https://kenney.nl/assets/city-kit-suburban | Kenney | CC0 1.0 Universal (Public Domain) | Buildings / Props |
| Kenney Nature Kit | https://kenney.nl/assets/nature-kit | Kenney | CC0 1.0 Universal (Public Domain) | Vegetation |
| Quaternius Ultimate Nature Pack | https://quaternius.com | Quaternius | CC0 1.0 Universal (Public Domain) | Vegetation / Rocks |
| Quaternius Modular / City Packs | https://quaternius.com | Quaternius | CC0 1.0 Universal (Public Domain) | Buildings / Props |
| Poly Haven PBR Textures | https://polyhaven.com/textures | Poly Haven | CC0 1.0 Universal (Public Domain) | Roads / Terrain Textures |
| ambientCG Materials | https://ambientcg.com | Lennart Demes (ambientCG) | CC0 1.0 Universal (Public Domain) | Roads / Terrain Textures |

> **Important:** Before distributing any downloaded third-party model or texture inside this repository, record its exact file name, pack version, download URL, creator, and licence here and in `assets/asset-manifest.json`.

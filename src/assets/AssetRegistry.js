/**
 * Centralized registry of 3D assets and optional textures.
 *
 * By default `enabled` is `false` so the app uses its built-in procedural fallback
 * models with zero failed network requests (404s). Drop a verified CC0 `.glb`/`.gltf`
 * file into `public/assets/...` at the matching `path`, update `assets/ASSET_CREDITS.md`,
 * and flip `enabled: true` to switch to the external model with zero changes to app logic.
 */
export const ASSET_REGISTRY = Object.freeze({
  // Vehicles
  'vehicle.car': {
    id: 'vehicle.car',
    category: 'vehicles',
    path: '/assets/vehicles/car.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://kenney.nl/assets/car-kit',
    defaultScale: 1,
    enabled: false,
  },
  'vehicle.suv': {
    id: 'vehicle.suv',
    category: 'vehicles',
    path: '/assets/vehicles/suv.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://kenney.nl/assets/car-kit',
    defaultScale: 1,
    enabled: false,
  },
  'vehicle.van': {
    id: 'vehicle.van',
    category: 'vehicles',
    path: '/assets/vehicles/van.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://kenney.nl/assets/car-kit',
    defaultScale: 1,
    enabled: false,
  },
  'vehicle.delivery': {
    id: 'vehicle.delivery',
    category: 'vehicles',
    path: '/assets/vehicles/delivery.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://kenney.nl/assets/car-kit',
    defaultScale: 1,
    enabled: false,
  },
  'vehicle.bus': {
    id: 'vehicle.bus',
    category: 'vehicles',
    path: '/assets/vehicles/bus.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://kenney.nl/assets/car-kit',
    defaultScale: 1,
    enabled: false,
  },
  'vehicle.truck': {
    id: 'vehicle.truck',
    category: 'vehicles',
    path: '/assets/vehicles/truck.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://kenney.nl/assets/car-kit',
    defaultScale: 1,
    enabled: false,
  },

  // Vegetation
  'vegetation.oak': {
    id: 'vegetation.oak',
    category: 'vegetation',
    path: '/assets/vegetation/oak.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://kenney.nl/assets/nature-kit',
    defaultScale: 1,
    enabled: false,
  },
  'vegetation.pine': {
    id: 'vegetation.pine',
    category: 'vegetation',
    path: '/assets/vegetation/pine.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://quaternius.com',
    defaultScale: 1,
    enabled: false,
  },
  'vegetation.bush': {
    id: 'vegetation.bush',
    category: 'vegetation',
    path: '/assets/vegetation/bush.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://kenney.nl/assets/nature-kit',
    defaultScale: 1,
    enabled: false,
  },
  'vegetation.rock': {
    id: 'vegetation.rock',
    category: 'vegetation',
    path: '/assets/vegetation/rock.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://quaternius.com',
    defaultScale: 1,
    enabled: false,
  },

  // Buildings
  'building.house': {
    id: 'building.house',
    category: 'buildings',
    path: '/assets/buildings/house.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://kenney.nl/assets/city-kit-suburban',
    defaultScale: 1,
    enabled: false,
  },
  'building.commercial': {
    id: 'building.commercial',
    category: 'buildings',
    path: '/assets/buildings/commercial.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://quaternius.com',
    defaultScale: 1,
    enabled: false,
  },
  'building.industrial': {
    id: 'building.industrial',
    category: 'buildings',
    path: '/assets/buildings/industrial.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://quaternius.com',
    defaultScale: 1,
    enabled: false,
  },
  'building.warehouse': {
    id: 'building.warehouse',
    category: 'buildings',
    path: '/assets/buildings/warehouse.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://quaternius.com',
    defaultScale: 1,
    enabled: false,
  },
  'building.roadside': {
    id: 'building.roadside',
    category: 'buildings',
    path: '/assets/buildings/roadside.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://kenney.nl/assets/city-kit-suburban',
    defaultScale: 1,
    enabled: false,
  },

  // Roadside Props (trafficLight is visual-only; no signal logic)
  'prop.streetlight': {
    id: 'prop.streetlight',
    category: 'props',
    path: '/assets/props/streetlight.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://kenney.nl/assets/city-kit-suburban',
    defaultScale: 1,
    enabled: false,
  },
  'prop.sign': {
    id: 'prop.sign',
    category: 'props',
    path: '/assets/props/sign.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://kenney.nl/assets/city-kit-suburban',
    defaultScale: 1,
    enabled: false,
  },
  'prop.barrier': {
    id: 'prop.barrier',
    category: 'props',
    path: '/assets/props/barrier.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://quaternius.com',
    defaultScale: 1,
    enabled: false,
  },
  'prop.utilityPole': {
    id: 'prop.utilityPole',
    category: 'props',
    path: '/assets/props/utility_pole.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://quaternius.com',
    defaultScale: 1,
    enabled: false,
  },
  'prop.trafficLight': {
    id: 'prop.trafficLight',
    category: 'props',
    path: '/assets/props/traffic_light.glb',
    format: 'glb',
    license: 'CC0-1.0 (optional drop-in)',
    source: 'https://kenney.nl/assets/city-kit-suburban',
    defaultScale: 1,
    enabled: false,
  },
});

export function getAssetEntry(id) {
  return ASSET_REGISTRY[id] || null;
}

export function listAssetsByCategory(category) {
  return Object.values(ASSET_REGISTRY).filter((entry) => entry.category === category);
}

export function getRegistryStats() {
  const entries = Object.values(ASSET_REGISTRY);
  const byCategory = {};
  let enabledCount = 0;
  for (const e of entries) {
    byCategory[e.category] = (byCategory[e.category] || 0) + 1;
    if (e.enabled) enabledCount += 1;
  }
  return { total: entries.length, enabled: enabledCount, byCategory };
}

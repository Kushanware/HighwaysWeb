export const GRAPHICS_PRESETS = Object.freeze({
  low: {
    id: 'low',
    label: 'Low',
    maxPixelRatio: 1.0,
    shadows: false,
    shadowMapSize: 512,
    terrainTexSize: 256,
    asphaltTexSize: 128,
    anisotropy: 1,
    treeScale: 0.55,
    bushScale: 0.45,
    fogDensity: 0.0056,
    waterClearcoat: 0.0,
    waterAnimated: false,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    maxPixelRatio: 1.5,
    shadows: true,
    shadowMapSize: 1024,
    terrainTexSize: 512,
    asphaltTexSize: 256,
    anisotropy: 4,
    treeScale: 0.82,
    bushScale: 0.78,
    fogDensity: 0.005,
    waterClearcoat: 0.65,
    waterAnimated: true,
  },
  high: {
    id: 'high',
    label: 'High',
    maxPixelRatio: 2.0,
    shadows: true,
    shadowMapSize: 2048,
    terrainTexSize: 1024,
    asphaltTexSize: 256,
    anisotropy: 8,
    treeScale: 1.0,
    bushScale: 1.0,
    fogDensity: 0.0044,
    waterClearcoat: 0.8,
    waterAnimated: true,
  },
});

export const DEFAULT_QUALITY = 'medium';

export function getGraphicsPreset(id) {
  return GRAPHICS_PRESETS[id] || GRAPHICS_PRESETS[DEFAULT_QUALITY];
}

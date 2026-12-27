import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ASSET_REGISTRY,
  getAssetEntry,
  getRegistryStats,
  listAssetsByCategory,
} from '../src/assets/AssetRegistry.js';
import { VEHICLE_CATEGORIES, pickVehicleCategory } from '../src/assets/VehicleAssets.js';
import { isInsideLake, isNearAnyRoad } from '../src/assets/EnvironmentAssets.js';
import { computeCameraMoveVector, shouldIgnoreCameraKey } from '../src/camera/CameraController.js';
import { DEFAULT_QUALITY, GRAPHICS_PRESETS, getGraphicsPreset } from '../src/config/graphics.js';

test('AssetRegistry contains all required categories and disables unbundled GLBs by default', () => {
  const stats = getRegistryStats();
  assert.ok(stats.total >= 20);
  assert.equal(stats.enabled, 0, 'unbundled optional GLBs should be disabled by default to prevent 404s');
  assert.equal(listAssetsByCategory('vehicles').length, 6);
  assert.ok(listAssetsByCategory('buildings').length >= 5);
  assert.ok(listAssetsByCategory('vegetation').length >= 4);
  assert.ok(listAssetsByCategory('props').length >= 5);

  const car = getAssetEntry('vehicle.car');
  assert.ok(car && car.path.startsWith('/assets/vehicles/'));
  assert.equal(getAssetEntry('does.not.exist'), null);

  for (const entry of Object.values(ASSET_REGISTRY)) {
    assert.ok(entry.id && entry.path && entry.category && entry.license && entry.source);
  }
});

test('VEHICLE_CATEGORIES covers all 6 required vehicle types with valid proportions', () => {
  const required = ['car', 'suv', 'van', 'delivery', 'bus', 'truck'];
  for (const id of required) {
    const spec = VEHICLE_CATEGORIES[id];
    assert.ok(spec, `missing category ${id}`);
    assert.ok(spec.length > spec.width && spec.width > 0);
    assert.ok(spec.wheelRadius > 0 && spec.colors.length > 0);
    assert.ok(getAssetEntry(spec.assetId), `registry missing ${spec.assetId}`);
  }
  const picked = pickVehicleCategory(() => 0.5);
  assert.ok(picked && VEHICLE_CATEGORIES[picked.id]);
});

test('computeCameraMoveVector handles WASD, Q/E, diagonal normalization, and Shift boost', () => {
  const fwd = { x: 0, z: -1 };
  const right = { x: 1, z: 0 };
  const opts = { baseSpeed: 20, verticalSpeed: 10, boostMultiplier: 2 };

  const idle = computeCameraMoveVector(new Set(), fwd, right, opts);
  assert.deepEqual(idle, { x: 0, y: 0, z: 0 });

  const forward = computeCameraMoveVector(new Set(['KeyW']), fwd, right, opts);
  assert.deepEqual(forward, { x: 0, y: 0, z: -20 });

  const leftDown = computeCameraMoveVector(new Set(['KeyA', 'KeyQ']), fwd, right, opts);
  assert.deepEqual(leftDown, { x: -20, y: -10, z: 0 });

  const diag = computeCameraMoveVector(new Set(['KeyW', 'KeyD']), fwd, right, opts);
  assert.ok(Math.abs(Math.hypot(diag.x, diag.z) - 20) < 1e-6, 'diagonal speed should stay normalized');

  const boosted = computeCameraMoveVector(new Set(['KeyW', 'KeyE', 'ShiftLeft']), fwd, right, opts);
  assert.deepEqual(boosted, { x: 0, y: 20, z: -40 });
});

test('shouldIgnoreCameraKey ignores form inputs, contentEditable, and Ctrl/Cmd/Alt shortcuts', () => {
  assert.equal(shouldIgnoreCameraKey({ target: { tagName: 'INPUT' } }), true);
  assert.equal(shouldIgnoreCameraKey({ target: { tagName: 'SELECT' } }), true);
  assert.equal(shouldIgnoreCameraKey({ target: { tagName: 'TEXTAREA' } }), true);
  assert.equal(shouldIgnoreCameraKey({ target: { tagName: 'DIV', isContentEditable: true } }), true);
  assert.equal(shouldIgnoreCameraKey({ ctrlKey: true, target: { tagName: 'BODY' } }), true);
  assert.equal(shouldIgnoreCameraKey({ metaKey: true, target: { tagName: 'BODY' } }), true);
  assert.equal(shouldIgnoreCameraKey({ altKey: true, target: { tagName: 'BODY' } }), true);
  assert.equal(shouldIgnoreCameraKey({ target: { tagName: 'BODY' } }), false);
});

test('graphics presets define Low, Medium, High with Medium as default', () => {
  assert.equal(DEFAULT_QUALITY, 'medium');
  assert.ok(GRAPHICS_PRESETS.low && GRAPHICS_PRESETS.medium && GRAPHICS_PRESETS.high);
  assert.equal(GRAPHICS_PRESETS.low.shadows, false);
  assert.equal(GRAPHICS_PRESETS.high.shadows, true);
  assert.equal(getGraphicsPreset('unknown').id, 'medium');
});

test('isInsideLake and isNearAnyRoad accurately exclude water and road corridors', () => {
  assert.equal(isInsideLake(26, 24, 0), true, 'lake center must be detected as water');
  assert.equal(isInsideLake(-25, -25, 2), false, 'far land must not be detected as water');

  const roads = [
    {
      type: 'highway',
      samples: [
        { x: -20, z: 0 },
        { x: 20, z: 0 },
      ],
    },
  ];
  assert.equal(isNearAnyRoad(0, 1.5, roads, 0), true);
  assert.equal(isNearAnyRoad(0, 8, roads, 0), false);
});

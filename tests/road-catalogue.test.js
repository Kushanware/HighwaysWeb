import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  ROAD_PRESETS,
  computeRoadCost,
  getRoadPreset,
  hasRoadPreset,
  listRoadPresets,
  validateRoadPreset,
} from '../src/road/catalogue.js';
import { getRoadSpec } from '../src/road/constants.js';
import { getRoadSpeedLimit } from '../src/physics/VehicleProperties.js';
import { RoadNetwork } from '../src/road/network.js';
import { deserializeMap, serializeMap, validateMapData } from '../src/maps/schema.js';

test('catalogue exposes 10 valid unique presets preserving baseline types', () => {
  const presets = listRoadPresets();
  assert.equal(presets.length, 10);

  const ids = new Set(presets.map((p) => p.id));
  assert.equal(ids.size, 10);

  for (const base of ['highway', 'avenue', 'street']) {
    assert.equal(hasRoadPreset(base), true);
    assert.equal(getRoadPreset(base).originTag, 'baseline');
  }

  const extensions = presets.filter((p) => p.originTag === 'project-extension');
  assert.equal(extensions.length, 7);

  for (const preset of presets) {
    assert.equal(validateRoadPreset(preset), true, `Preset ${preset.id} must be valid`);
    assert.equal(getRoadSpeedLimit(preset.id), preset.speedLimit);
  }
});

test('baseline highway, avenue, and street specs keep exact widths and cost math', () => {
  const hw = getRoadSpec('highway');
  assert.equal(hw.width, 5.8);
  assert.deepEqual(hw.crossSection.forwardOffsets, [0.78, 2.02]);
  assert.deepEqual(hw.crossSection.reverseOffsets, [0.78, 2.02]);
  assert.equal(hw.crossSection.centerDividerOffset, 0);

  const av = getRoadSpec('avenue');
  assert.equal(av.width, 4.2);
  assert.equal(av.speedLimit, 8.2);

  const st = getRoadSpec('street');
  assert.equal(st.width, 3.2);
  assert.equal(st.speedLimit, 5.8);

  const hwCost = computeRoadCost(ROAD_PRESETS.highway, 20);
  assert.ok(Math.abs(hwCost - 60) < 1e-6);
  const widenedCost = computeRoadCost(ROAD_PRESETS.highway, 20, 3, 3);
  assert.ok(Math.abs(widenedCost - 90) < 1e-6);
});

test('schema v1 supports all 10 presets and remains backward compatible with legacy saves', () => {
  const legacyPayload = {
    schemaVersion: 1,
    metadata: { name: 'Legacy', revision: 2 },
    roads: [
      { id: 'road_1', type: 'highway', curveMode: 'curve', points: [{ x: -10, z: 0 }, { x: 10, z: 0 }] },
    ],
  };
  const legacyCheck = validateMapData(legacyPayload);
  assert.equal(legacyCheck.valid, true);
  assert.equal(legacyCheck.normalized.roads[0].forwardLanes, 2);
  assert.equal(legacyCheck.normalized.roads[0].reverseLanes, 2);

  const net = new RoadNetwork(new THREE.Group());
  net.addRoad([new THREE.Vector3(-12, 0, 0), new THREE.Vector3(12, 0, 0)], 'expressway', 'road');
  net.addRoad([new THREE.Vector3(0, 0, -10), new THREE.Vector3(0, 0, 10)], 'collector', 'road', null, {
    forwardLanes: 3,
    reverseLanes: 2,
  });

  const saved = serializeMap(net, { name: 'Catalogue Test', revision: 3 });
  assert.equal(saved.roads.length, 2);
  assert.equal(saved.roads[0].type, 'expressway');
  assert.equal(saved.roads[1].forwardLanes, 3);
  assert.equal(saved.roads[1].reverseLanes, 2);

  const restoredNet = new RoadNetwork(new THREE.Group());
  const res = deserializeMap(JSON.stringify(saved), restoredNet);
  assert.equal(res.ok, true);
  const r2 = restoredNet.getRoadList().find((r) => r.type === 'collector');
  assert.equal(r2.forwardLanes, 3);
  assert.equal(r2.reverseLanes, 2);
  net.dispose();
  restoredNet.dispose();
});

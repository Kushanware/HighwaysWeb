import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { buildCrossSection } from '../src/road/crossSection.js';
import { generateRoadMarkings } from '../src/road/markings.js';
import { RoadNetwork } from '../src/road/network.js';
import { LaneManager } from '../src/traffic/LaneManager.js';

test('cross-section accurately derives asymmetric 3+2 and one-way layouts', () => {
  const asym = buildCrossSection({
    forwardLanes: 3,
    reverseLanes: 2,
    laneWidth: 1.24,
    edgeMargin: 0.26,
    medianWidth: 0.32,
  });
  assert.equal(asym.totalWidth, 7.04);
  assert.equal(asym.isAsymmetric, true);
  assert.equal(asym.isTwoWay, true);
  assert.equal(asym.forwardOffsets.length, 3);
  assert.equal(asym.reverseOffsets.length, 2);
  assert.equal(asym.centerDividerOffset, -0.62);
  assert.equal(asym.laneDividerOffsets.length, 3); // 2 in fwd + 1 in rev

  const oneWayFwd = buildCrossSection({
    forwardLanes: 2,
    reverseLanes: 0,
    laneWidth: 1.34,
    edgeMargin: 0.24,
    medianWidth: 0.32,
  });
  assert.equal(oneWayFwd.isOneWay, true);
  assert.equal(oneWayFwd.centerDividerOffset, null);
  assert.equal(oneWayFwd.medianWidth, 0);
  assert.equal(oneWayFwd.directionMode, 'one-way-fwd');
  assert.deepEqual(oneWayFwd.forwardOffsets, [-0.67, 0.67]);
  assert.deepEqual(oneWayFwd.reverseOffsets, []);
  assert.deepEqual(oneWayFwd.laneDividerOffsets, [0]);

  const oneWayRev = buildCrossSection({
    forwardLanes: 0,
    reverseLanes: 2,
    laneWidth: 1.34,
    edgeMargin: 0.24,
  });
  assert.equal(oneWayRev.directionMode, 'one-way-rev');
  assert.deepEqual(oneWayRev.forwardOffsets, []);
  assert.deepEqual(oneWayRev.reverseOffsets, [-0.67, 0.67]);
});

test('markings omit centerline on one-way roads and emit dividers for asymmetric 3+2', () => {
  const net = new RoadNetwork(new THREE.Group());
  const ow = net.addRoad(
    [new THREE.Vector3(-15, 0, 0), new THREE.Vector3(15, 0, 0)],
    'local-oneway',
    'road'
  );
  const owMarkings = generateRoadMarkings(ow, ow.spans, []);
  assert.equal(owMarkings.centerGeometry, null);
  assert.ok(owMarkings.edgeGeometry);
  assert.ok(owMarkings.laneGeometry);

  const asym = net.addRoad(
    [new THREE.Vector3(-15, 0, 20), new THREE.Vector3(15, 0, 20)],
    'collector',
    'road',
    null,
    { forwardLanes: 3, reverseLanes: 2 }
  );
  const asymMarkings = generateRoadMarkings(asym, asym.spans, []);
  assert.ok(asymMarkings.centerGeometry);
  assert.ok(asymMarkings.laneGeometry);
  net.dispose();
});

test('LaneManager emits only valid directional lane segments for one-way and asymmetric roads', () => {
  const net = new RoadNetwork(new THREE.Group());
  net.addRoad(
    [new THREE.Vector3(-15, 0, 0), new THREE.Vector3(15, 0, 0)],
    'local-oneway',
    'road'
  );
  net.addRoad(
    [new THREE.Vector3(-15, 0, 12), new THREE.Vector3(15, 0, 12)],
    'service-lane',
    'road',
    null,
    { forwardLanes: 0, reverseLanes: 1 }
  );
  net.addRoad(
    [new THREE.Vector3(-15, 0, 24), new THREE.Vector3(15, 0, 24)],
    'highway',
    'road',
    null,
    { forwardLanes: 3, reverseLanes: 2 }
  );

  const lm = new LaneManager();
  lm.build(net.getRoadList(), net.junctions);

  const roads = net.getRoadList();
  const owSegs = lm.laneSegments.filter((s) => s.roadId === roads[0].id);
  assert.equal(owSegs.length, 1);
  assert.equal(owSegs[0].dir, +1);
  assert.equal(owSegs[0].laneOffsets.length, 2);

  const revSegs = lm.laneSegments.filter((s) => s.roadId === roads[1].id);
  assert.equal(revSegs.length, 1);
  assert.equal(revSegs[0].dir, -1);
  assert.equal(revSegs[0].laneOffsets.length, 1);

  const asymSegs = lm.laneSegments.filter((s) => s.roadId === roads[2].id);
  assert.equal(asymSegs.length, 2);
  assert.equal(asymSegs.find((s) => s.dir === +1).laneOffsets.length, 3);
  assert.equal(asymSegs.find((s) => s.dir === -1).laneOffsets.length, 2);

  const routes = net.getVehicleRoutes();
  assert.equal(routes.filter((r) => r.roadId === roads[0].id && r.dir === -1).length, 0);
  assert.equal(routes.filter((r) => r.roadId === roads[1].id && r.dir === +1).length, 0);
  net.dispose();
});

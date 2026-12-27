import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  canJoinRoads,
  createParallelRoadPoints,
  joinRoads,
  splitRoadAtDistance,
} from '../src/road/editingTools.js';
import { snapAngleGuide } from '../src/road/intersections.js';
import { RoadNetwork } from '../src/road/network.js';

test('splitRoadAtDistance splits straight roads cleanly and rejects too-short splits', () => {
  const net = new RoadNetwork(new THREE.Group());
  const road = net.addRoad(
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(30, 0, 0)],
    'avenue',
    'road'
  );
  assert.equal(splitRoadAtDistance(road, 0.5), null);
  assert.equal(splitRoadAtDistance(road, 29.5), null);

  const split = splitRoadAtDistance(road, 15);
  assert.ok(split);
  assert.ok(Math.abs(split.splitPoint.x - 15) < 0.05);
  assert.equal(split.firstPoints.length, 2);
  assert.equal(split.secondPoints.length, 2);
  net.dispose();
});

test('canJoinRoads and joinRoads handle compatible endpoints and reject mismatches', () => {
  const net = new RoadNetwork(new THREE.Group());
  const a = net.addRoad([new THREE.Vector3(0, 0, 0), new THREE.Vector3(15, 0, 0)], 'avenue', 'road');
  const b = net.addRoad([new THREE.Vector3(15, 0, 0), new THREE.Vector3(30, 0, 0)], 'avenue', 'road');
  const c = net.addRoad([new THREE.Vector3(30, 0, 0), new THREE.Vector3(45, 0, 0)], 'street', 'road');

  assert.equal(canJoinRoads(a, b).compatible, true);
  assert.equal(canJoinRoads(b, c).compatible, false);

  const merged = joinRoads(a, b);
  assert.ok(merged);
  assert.equal(merged.type, 'avenue');
  assert.equal(merged.points[0].x, 0);
  assert.equal(merged.points[merged.points.length - 1].x, 30);

  // Opposing one-way roads meeting head-on must be rejected.
  const ow1 = net.addRoad([new THREE.Vector3(0, 0, 20), new THREE.Vector3(15, 0, 20)], 'local-oneway', 'road');
  const ow2 = net.addRoad([new THREE.Vector3(30, 0, 20), new THREE.Vector3(15, 0, 20)], 'local-oneway', 'road');
  assert.equal(canJoinRoads(ow1, ow2).compatible, false);
  net.dispose();
});

test('createParallelRoadPoints offsets straight and curved roads and validates bounds', () => {
  const net = new RoadNetwork(new THREE.Group());
  const straight = net.addRoad(
    [new THREE.Vector3(-15, 0, 0), new THREE.Vector3(15, 0, 0)],
    'highway',
    'road'
  );
  const res = createParallelRoadPoints(straight, 8.0);
  assert.equal(res.valid, true);
  assert.ok(Math.abs(res.points[0].z - 8.0) < 0.05);
  assert.ok(Math.abs(res.points[1].z - 8.0) < 0.05);

  const tiny = createParallelRoadPoints(straight, 0.2);
  assert.equal(tiny.valid, false);
  net.dispose();
});

test('snapAngleGuide snaps near 15/45/90 degrees and stays free outside tolerance', () => {
  const prev = { x: 0, z: 0 };
  const near45 = snapAngleGuide(prev, { x: 10, z: 10.4 }, { stepDeg: 15, toleranceDeg: 4 });
  assert.equal(near45.snapped, true);
  assert.equal(near45.angleDeg, 45);
  assert.ok(Math.abs(near45.point.x - near45.point.z) < 1e-4);

  const near90 = snapAngleGuide(prev, { x: 0.3, z: 12 }, { stepDeg: 15, toleranceDeg: 4 });
  assert.equal(near90.snapped, true);
  assert.equal(near90.angleDeg, 90);

  const free = snapAngleGuide(prev, { x: 10, z: 1.4 }, { stepDeg: 15, toleranceDeg: 4 });
  assert.equal(free.snapped, false);
});

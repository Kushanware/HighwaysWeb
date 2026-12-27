import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { CommandHistory, createSnapshotCommand } from '../src/core/commands.js';
import { deserializeMap, serializeMap } from '../src/maps/schema.js';
import { RoadNetwork } from '../src/road/network.js';
import { TrafficManager } from '../src/traffic/TrafficManager.js';

test('non-destructive road property edits preserve logical id, update cost and width, and reject 0+0', () => {
  const net = new RoadNetwork(new THREE.Group());
  const road = net.addRoad(
    [new THREE.Vector3(-15, 0, 0), new THREE.Vector3(15, 0, 0)],
    'street',
    'road'
  );
  const originalId = road.id;
  const streetCost = net.spent;

  assert.equal(net.updateRoadProperties(originalId, { forwardLanes: 0, reverseLanes: 0 }), false);
  assert.equal(net.updateRoadProperties('missing_id', { type: 'highway' }), false);
  assert.equal(net.updateRoadProperties(originalId, { type: 'street' }), false); // no-op

  assert.equal(net.updateRoadProperties(originalId, { type: 'highway' }), true);
  assert.equal(net.roads.size, 1);
  assert.equal(net.getRoad(originalId).type, 'highway');
  assert.equal(net.getRoad(originalId).forwardLanes, 2);
  assert.ok(net.spent > streetCost);

  assert.equal(net.updateRoadProperties(originalId, { forwardLanes: 3, reverseLanes: 2 }), true);
  assert.equal(net.getRoad(originalId).crossSection.isAsymmetric, true);
  assert.equal(net.getRoad(originalId).crossSection.totalWidth, 7.04);
  net.dispose();
});

test('flipRoadDirection swaps asymmetric/one-way lanes and preserves id', () => {
  const net = new RoadNetwork(new THREE.Group());
  const ow = net.addRoad(
    [new THREE.Vector3(-10, 0, 0), new THREE.Vector3(10, 0, 0)],
    'local-oneway',
    'road'
  );
  assert.equal(ow.forwardLanes, 2);
  assert.equal(ow.reverseLanes, 0);

  assert.equal(net.flipRoadDirection(ow.id), true);
  assert.equal(net.getRoad(ow.id).forwardLanes, 0);
  assert.equal(net.getRoad(ow.id).reverseLanes, 2);
  assert.equal(net.getRoad(ow.id).crossSection.directionMode, 'one-way-rev');
  net.dispose();
});

test('updateRoadPoints rejects sharp bends without modifying road state', () => {
  const net = new RoadNetwork(new THREE.Group());
  const hw = net.addRoad(
    [new THREE.Vector3(-20, 0, 0), new THREE.Vector3(20, 0, 0)],
    'highway',
    'road'
  );
  const beforeLen = hw.length;

  const rejected = net.updateRoadPoints(
    hw.id,
    [new THREE.Vector3(0, 0, 0), new THREE.Vector3(15, 0, 0), new THREE.Vector3(2, 0, 2)],
    'road'
  );
  assert.equal(rejected, false);
  assert.equal(hw.length, beforeLen);

  const accepted = net.updateRoadPoints(
    hw.id,
    [new THREE.Vector3(-25, 0, 0), new THREE.Vector3(25, 0, 0)],
    'road'
  );
  assert.equal(accepted, true);
  assert.ok(Math.abs(hw.length - 50) < 0.05);
  net.dispose();
});

test('CommandHistory undo/redo restores edited lanes, preset, cost, and keeps traffic consistent', () => {
  const net = new RoadNetwork(new THREE.Group());
  const traffic = new TrafficManager({
    vehicleGroup: new THREE.Group(),
    assetManager: null,
    roadNetwork: net,
    seed: 99,
  });
  const history = new CommandHistory();

  const capture = () => serializeMap(net, { seed: 99 });
  const apply = (snap) => {
    deserializeMap(snap, net);
    traffic.rebuild();
  };

  const r1 = net.addRoad([new THREE.Vector3(-20, 0, 0), new THREE.Vector3(20, 0, 0)], 'street', 'road');
  net.addRoad([new THREE.Vector3(-20, 0, 25), new THREE.Vector3(20, 0, 25)], 'avenue', 'road');
  traffic.start();
  traffic.rebuild();

  const costBefore = net.spent;
  const cmd = createSnapshotCommand(
    `edit:${r1.id}`,
    capture,
    apply,
    () => networkEdit()
  );
  function networkEdit() {
    return net.updateRoadProperties(r1.id, { type: 'expressway', forwardLanes: 3, reverseLanes: 2 });
  }

  assert.equal(history.execute(cmd), true);
  traffic.rebuild();
  assert.equal(net.getRoad(r1.id).type, 'expressway');
  assert.ok(net.spent > costBefore);

  assert.equal(history.undo(), true);
  assert.equal(net.getRoad(r1.id).type, 'street');
  assert.equal(net.getRoad(r1.id).forwardLanes, 1);
  assert.ok(Math.abs(net.spent - costBefore) < 0.01);

  assert.equal(history.redo(), true);
  assert.equal(net.getRoad(r1.id).type, 'expressway');
  assert.equal(net.getRoad(r1.id).forwardLanes, 3);
  assert.equal(net.getRoad(r1.id).reverseLanes, 2);
  net.dispose();
});

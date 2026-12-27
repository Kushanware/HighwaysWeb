import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SimulationClock } from '../src/core/clock.js';
import { CommandHistory, createSnapshotCommand } from '../src/core/commands.js';
import { EventBus } from '../src/core/events.js';
import { SeededRNG } from '../src/core/rng.js';
import { deserializeMap, MAP_SCHEMA_VERSION, serializeMap, validateMapData } from '../src/maps/schema.js';
import { RoadNetwork } from '../src/road/network.js';
import { validateNetwork } from '../src/road/validator.js';
import { LaneManager } from '../src/traffic/LaneManager.js';
import { TrafficManager } from '../src/traffic/TrafficManager.js';

test('SeededRNG produces repeatable deterministic sequences and supports reset/state', () => {
  const a = new SeededRNG(42);
  const b = new SeededRNG(42);
  const seqA = [a.next(), a.next(), a.range(10, 20), a.int(1, 6), a.pick(['x', 'y', 'z'])];
  const seqB = [b.next(), b.next(), b.range(10, 20), b.int(1, 6), b.pick(['x', 'y', 'z'])];
  assert.deepEqual(seqA, seqB);

  const saved = a.getState();
  const nextVal = a.next();
  a.setState(saved);
  assert.equal(a.next(), nextVal);

  a.reset(42);
  assert.equal(a.next(), seqA[0]);
});

test('SimulationClock executes fixed timesteps, clamps spikes, supports pause/speed/stepOnce', () => {
  const clock = new SimulationClock({ fixedDt: 1 / 60, maxFrameDt: 0.05, maxStepsPerFrame: 4 });
  let ticks = 0;
  assert.equal(clock.advance(1 / 30, () => { ticks++; }), 2);
  assert.equal(ticks, 2);
  assert.equal(clock.tickCount, 2);

  clock.setPaused(true);
  assert.equal(clock.advance(0.1, () => { ticks++; }), 0);
  assert.equal(clock.stepOnce(() => { ticks++; }), 1);
  assert.equal(ticks, 3);

  clock.setPaused(false);
  clock.setSpeedMultiplier(2);
  const steps = clock.advance(0.05, () => { ticks++; });
  assert.equal(steps, 4, 'capped at maxStepsPerFrame against spiral-of-death');
});

test('EventBus subscribes, emits, unsubscribes, and clears cleanly', () => {
  const bus = new EventBus();
  let count = 0;
  const off = bus.on('ping', (v) => { count += v; });
  bus.emit('ping', 3);
  assert.equal(count, 3);
  off();
  bus.emit('ping', 5);
  assert.equal(count, 3);
  bus.on('ping', () => { count += 1; });
  bus.clear();
  bus.emit('ping', 1);
  assert.equal(count, 3);
});

test('CommandHistory executes atomic transactions, ignores no-ops, and undo/redos accurately', () => {
  const history = new CommandHistory({ maxDepth: 10 });
  let value = 0;
  const makeAddCmd = (n) =>
    createSnapshotCommand(
      `add-${n}`,
      () => value,
      (snap) => { value = snap; },
      () => {
        if (n <= 0) return false;
        value += n;
        return true;
      }
    );

  assert.equal(history.execute(makeAddCmd(5)), true);
  assert.equal(value, 5);
  assert.equal(history.undo(), true);
  assert.equal(value, 0);

  // Failed/no-op command must NOT wipe redo stack!
  assert.equal(history.execute(makeAddCmd(0)), false);
  assert.equal(history.canRedo(), true);
  assert.equal(history.redo(), true);
  assert.equal(value, 5);
});

test('validateNetwork passes valid networks and catches duplicate IDs, bad points, and orphan arms', () => {
  const net = new RoadNetwork(new THREE.Group());
  net.addRoad([{ x: -20, z: 0 }, { x: 20, z: 0 }], 'avenue', 'road');
  net.addRoad([{ x: 0, z: -20 }, { x: 0, z: 20 }], 'street', 'road');

  const lm = new LaneManager();
  lm.build(net.getRoadList(), net.junctions);
  const ok = validateNetwork(net.getRoadList(), net.junctions, lm);
  assert.equal(ok.valid, true);
  assert.equal(ok.errors.length, 0);

  const bad = validateNetwork(
    [
      { id: 'r1', points: [{ x: 0, z: 0 }], length: 10, spans: [] },
      { id: 'r1', points: [{ x: 0, z: 0 }, { x: NaN, z: 0 }], length: -1, spans: [] },
    ],
    [{ id: 'j1', arms: [{ id: 'a1', roadId: 'missing', mouthDist: 0 }] }]
  );
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 4);
  net.dispose();
});

test('Map schema v1 serializes pure JSON and round-trips exact roads, junctions, and budget', () => {
  const net = new RoadNetwork(new THREE.Group());
  net.addRoad([{ x: -25, z: 0 }, { x: 25, z: 0 }], 'highway', 'road');
  net.addRoad([{ x: 0, z: -20 }, { x: 0, z: 20 }], 'street', 'road');
  const expectedSpent = net.spent;
  const expectedJunctions = net.junctions.length;

  const serialized = serializeMap(net, { name: 'Test Interchange', seed: 9001 });
  assert.equal(serialized.schemaVersion, MAP_SCHEMA_VERSION);
  assert.equal(serialized.metadata.seed, 9001);

  const jsonStr = JSON.stringify(serialized);
  const target = new RoadNetwork(new THREE.Group());
  const loaded = deserializeMap(jsonStr, target);
  assert.equal(loaded.ok, true);
  assert.equal(target.roads.size, 2);
  assert.equal(target.junctions.length, expectedJunctions);
  assert.ok(Math.abs(target.spent - expectedSpent) < 1e-2);

  // Corrupted/unsupported payloads must be rejected cleanly.
  assert.equal(validateMapData({ schemaVersion: 99, roads: [] }).valid, false);
  assert.equal(deserializeMap('{not json', target).ok, false);
  net.dispose();
  target.dispose();
});

test('Repeated Save/Load persists latest Map B revision instead of stale Map A', () => {
  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  const key = 'highwaysWeb.savedMap.v1';

  // Save Map A (1 street).
  const net = new RoadNetwork(new THREE.Group());
  net.addRoad([{ x: -10, z: 0 }, { x: 10, z: 0 }], 'street', 'road');
  const mapA = serializeMap(net, { name: 'Map A', revision: 1, seed: 100 });
  mockStorage.setItem(key, JSON.stringify(mapA));

  // Modify into Map B (add highway crossing -> 4-way junction) and save revision 2.
  net.addRoad([{ x: 0, z: -15 }, { x: 0, z: 15 }], 'highway', 'road');
  const expectedRoads = net.roads.size;
  const expectedJunctions = net.junctions.length;
  const expectedSpent = net.spent;
  const mapB = serializeMap(net, { name: 'Map B', revision: 2, seed: 100 });
  mockStorage.setItem(key, JSON.stringify(mapB));

  // Simulate full browser reload into a brand-new RoadNetwork.
  const reloaded = new RoadNetwork(new THREE.Group());
  const loaded = deserializeMap(mockStorage.getItem(key), reloaded);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.data.metadata.revision, 2);
  assert.equal(loaded.data.metadata.name, 'Map B');
  assert.equal(reloaded.roads.size, expectedRoads);
  assert.equal(reloaded.junctions.length, expectedJunctions);
  assert.ok(Math.abs(reloaded.spent - expectedSpent) < 1e-2);
  net.dispose();
  reloaded.dispose();
});

test('TrafficManager runs deterministically with the same seed and fixed steps', () => {
  const runSim = (seed) => {
    const net = new RoadNetwork(new THREE.Group());
    net.addRoad([{ x: -30, z: 0 }, { x: 30, z: 0 }], 'highway', 'road');
    net.addRoad([{ x: 0, z: -25 }, { x: 0, z: 25 }], 'avenue', 'road');
    const tm = new TrafficManager({
      vehicleGroup: new THREE.Group(),
      assetManager: null,
      roadNetwork: net,
      seed,
    });
    tm.start();
    for (let i = 0; i < 120; i++) {
      tm.update(1 / 60);
    }
    const snapshot = tm.vehicles.map((v) => ({
      id: v.id,
      cat: v.category,
      x: Number(v.x.toFixed(6)),
      z: Number(v.z.toFixed(6)),
      speed: Number(v.speed.toFixed(6)),
    }));
    net.dispose();
    return snapshot;
  };

  const run1 = runSim(777);
  const run2 = runSim(777);
  assert.ok(run1.length > 0);
  assert.deepEqual(run1, run2, 'identical seed + fixed dt must produce identical simulation state');
});

test('TrafficManager.rebuild retains unaffected vehicles when an unrelated road is added/deleted', () => {
  const net = new RoadNetwork(new THREE.Group());
  const roadA = net.addRoad([{ x: -30, z: -20 }, { x: 30, z: -20 }], 'highway', 'road');
  net.addRoad([{ x: -30, z: 20 }, { x: 30, z: 20 }], 'avenue', 'road');

  const tm = new TrafficManager({
    vehicleGroup: new THREE.Group(),
    assetManager: null,
    roadNetwork: net,
    seed: 2026,
  });
  tm.start();
  tm.update(1 / 60);

  const vehiclesOnA = tm.vehicles
    .filter((v) => v.getCurrentSegment()?.roadId === roadA.id)
    .map((v) => ({ id: v.id, x: v.x, z: v.z }));
  assert.ok(vehiclesOnA.length > 0, 'expected vehicles running on isolated road A');

  // Add unrelated road C intersecting ONLY road B.
  const roadC = net.addRoad([{ x: 0, z: 10 }, { x: 0, z: 32 }], 'street', 'road');
  const addStats = tm.rebuild();
  assert.ok(addStats.retained >= vehiclesOnA.length, 'unaffected vehicles on road A must be retained');

  for (const prev of vehiclesOnA) {
    const found = tm.vehicles.find((v) => v.id === prev.id);
    assert.ok(found, `vehicle ${prev.id} on road A should survive unrelated road edit`);
    assert.equal(found.x, prev.x);
    assert.equal(found.z, prev.z);
  }

  // Delete road C -> vehicles on road A must still survive.
  net.removeRoad(roadC.id);
  const delStats = tm.rebuild();
  assert.ok(delStats.retained >= vehiclesOnA.length);
  for (const prev of vehiclesOnA) {
    assert.ok(tm.vehicles.some((v) => v.id === prev.id));
  }
  net.dispose();
});

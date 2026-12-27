import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { computeBarrierAcceleration, computeIDMAcceleration } from '../src/physics/CarFollowing.js';
import { CollisionSystem } from '../src/physics/CollisionSystem.js';
import { evaluateLaneChange } from '../src/physics/LaneChanging.js';
import { computeSteeringYaw, stepLateralOffset, wrapAngleDelta } from '../src/physics/SteeringSystem.js';
import { integrateVehicleDynamics } from '../src/physics/VehicleDynamics.js';
import { getRoadSpeedLimit, getVehicleProperties, VEHICLE_PHYSICS_PROFILES } from '../src/physics/VehicleProperties.js';
import { RoadNetwork } from '../src/road/network.js';
import { JunctionController } from '../src/traffic/JunctionController.js';
import { LaneManager } from '../src/traffic/LaneManager.js';
import { RoutePlanner } from '../src/traffic/RoutePlanner.js';
import { TrafficDemand } from '../src/traffic/TrafficDemand.js';
import { TrafficManager } from '../src/traffic/TrafficManager.js';

test('VehicleProperties covers all 6 categories and road speed limits', () => {
  for (const id of ['car', 'suv', 'van', 'delivery', 'bus', 'truck']) {
    const p = getVehicleProperties(id);
    assert.equal(p.id, id);
    assert.ok(p.maxSpeed > 0 && p.maxAccel > 0 && p.comfortableDecel > 0);
    assert.ok(p.length > p.width);
  }
  assert.ok(getRoadSpeedLimit('highway') > getRoadSpeedLimit('avenue'));
  assert.ok(getRoadSpeedLimit('avenue') > getRoadSpeedLimit('street'));
});

test('IDM car-following accelerates on open road and brakes for close leaders/barriers', () => {
  const props = VEHICLE_PHYSICS_PROFILES.car;
  const freeAccel = computeIDMAcceleration({
    speed: 0,
    desiredSpeed: 10,
    maxAccel: props.maxAccel,
    comfortableDecel: props.comfortableDecel,
    maxBrake: props.maxBrake,
    minGap: props.minGap,
    timeHeadway: props.timeHeadway,
  });
  assert.ok(freeAccel > 0.5);

  const brakeAccel = computeIDMAcceleration({
    speed: 9,
    desiredSpeed: 10,
    maxAccel: props.maxAccel,
    comfortableDecel: props.comfortableDecel,
    maxBrake: props.maxBrake,
    minGap: props.minGap,
    timeHeadway: props.timeHeadway,
    leaderGap: 1.0,
    leaderSpeed: 0,
  });
  assert.ok(brakeAccel < -2.0);

  const barrier = computeBarrierAcceleration(8, 10, props, 0.8);
  assert.ok(barrier < -2.0);
});

test('VehicleDynamics clamps speed, prevents reverse, and computes pitch/roll', () => {
  const st = { speed: 1, accel: 0, pitch: 0, roll: 0 };
  const step = integrateVehicleDynamics(st, 4, 0.1, 10, 0.5);
  assert.ok(step > 0 && st.speed > 1 && st.speed <= 10);

  const st2 = { speed: 0.2, accel: 0, pitch: 0, roll: 0 };
  integrateVehicleDynamics(st2, -10, 0.1, 10, 0);
  assert.equal(st2.speed, 0);
});

test('SteeringSystem wraps angle deltas, rate-limits yaw, and steps lateral offset', () => {
  assert.ok(Math.abs(wrapAngleDelta(Math.PI * 1.9) + Math.PI * 0.1) < 1e-6);

  const steer = computeSteeringYaw(0, 10, 0, 0, 0, 2.0, 0.1, 5);
  assert.ok(Math.abs(steer.yaw - 0.2) < 1e-6, 'yaw step should be clamped to maxSteerRate * dt');

  const lat = stepLateralOffset(0.78, 2.02, 2.0, 0.1);
  assert.ok(lat > 0.78 && lat < 2.02);
  assert.equal(stepLateralOffset(1.95, 2.02, 2.0, 0.1), 2.02);
});

test('LaneManager & RoutePlanner build connected lanes and Bezier junction routes', () => {
  const net = new RoadNetwork(new THREE.Group());
  net.addRoad([{ x: -25, z: 0 }, { x: 25, z: 0 }], 'highway', 'road');
  net.addRoad([{ x: 0, z: -25 }, { x: 0, z: 25 }], 'avenue', 'road');

  const lm = new LaneManager();
  lm.build(net.getRoadList(), net.junctions);
  assert.equal(lm.laneSegments.length, 8, '4 arms * 2 directions = 8 lane segments');
  assert.equal(lm.connectors.length, 12, '4 incoming arms * 3 exits = 12 connectors');

  const planner = new RoutePlanner(lm);
  const start = lm.entryLanes[0];
  const trip = planner.planTrip(start, { maxHops: 2, rng: () => 0.5 });
  assert.ok(trip.length >= 3, 'trip should traverse lane -> connector -> lane');
  assert.equal(trip[1].kind, 'connector');

  // Verify BFS path finds a route across the junction.
  const goal = lm.laneSegments.find((l) => l.roadId !== start.roadId && l.startJunctionId);
  const path = planner.findPath(start.id, goal.id);
  assert.ok(path.length >= 3);
  net.dispose();
});

test('JunctionController cycles 4-way signals through green -> amber -> all-red -> next phase', () => {
  const net = new RoadNetwork(new THREE.Group());
  net.addRoad([{ x: -25, z: 0 }, { x: 25, z: 0 }], 'avenue', 'road');
  net.addRoad([{ x: 0, z: -25 }, { x: 0, z: 25 }], 'avenue', 'road');

  const jc = new JunctionController();
  jc.rebuild(net.junctions);
  const j = net.junctions[0];
  assert.equal(jc.getControlledCount(), 1);

  const arm0 = j.arms[0].id;
  const sigStart = jc.getArmSignal(j.id, arm0);
  assert.equal(sigStart, 'green');

  // Advance past green -> amber.
  jc.update(jc.greenDuration + 0.1);
  assert.equal(jc.getArmSignal(j.id, arm0), 'amber');

  // Advance past amber -> all-red.
  jc.update(jc.amberDuration + 0.1);
  assert.equal(jc.getArmSignal(j.id, arm0), 'red');

  // Advance past all-red -> next phase (arm0 stays red while crossing pair goes green).
  jc.update(jc.allRedDuration + 0.1);
  assert.equal(jc.getArmSignal(j.id, arm0), 'red');
  net.dispose();
});

test('TrafficDemand scales target vehicles by road length, type, and density', () => {
  const demand = new TrafficDemand('normal');
  const hw = [{ type: 'highway', length: 50 }];
  const st = [{ type: 'street', length: 50 }];
  assert.ok(demand.getTargetVehicleCount(hw) > demand.getTargetVehicleCount(st));

  const normalCount = demand.getTargetVehicleCount(hw);
  demand.setDensity('high');
  assert.ok(demand.getTargetVehicleCount(hw) > normalCount);
  demand.setDensity('low');
  assert.ok(demand.getTargetVehicleCount(hw) < normalCount);
});

test('CollisionSystem detects same-lane leader and checks spawn clearance', () => {
  const cs = new CollisionSystem();
  const seg = { id: 'r1:s0:fwd', kind: 'lane', length: 30, laneOffsets: [1.0] };
  const makeV = (id, s) => ({
    id,
    finished: false,
    s,
    lateralOffset: 1.0,
    props: { length: 1.6, width: 0.8 },
    getCurrentSegment: () => seg,
  });

  const follower = makeV(1, 5);
  const leader = makeV(2, 10);
  const found = cs.findLeaderOnSegment(follower, [follower, leader]);
  assert.ok(found && found.vehicle === leader);
  assert.ok(Math.abs(found.gap - 3.4) < 1e-6);

  assert.equal(cs.isSpawnClear(seg, 10.5, 1.0, 1.6, [leader]), false);
  assert.equal(cs.isSpawnClear(seg, 25.0, 1.0, 1.6, [leader]), true);
});

test('evaluateLaneChange picks open adjacent lane when slowed down on highway', () => {
  const seg = { id: 'hw:s0:fwd', kind: 'lane', length: 40, speedLimit: 12, laneOffsets: [0.78, 2.02] };
  const v = {
    laneIndex: 0,
    targetLaneIndex: 0,
    laneChangeCooldown: 0,
    s: 15,
    speed: 6,
    lateralOffset: 0.78,
    props: { maxSpeed: 12, minGap: 1.35, length: 1.55 },
    finished: false,
    getCurrentSegment: () => seg,
  };
  const target = evaluateLaneChange(v, seg, [v]);
  assert.equal(target, 1);
});

test('TrafficManager runs connected 4-way simulation smoothly and clears cleanly on road delete', () => {
  const root = new THREE.Group();
  const net = new RoadNetwork(root);
  const r1 = net.addRoad([{ x: -30, z: 0 }, { x: 30, z: 0 }], 'highway', 'road');
  const r2 = net.addRoad([{ x: 0, z: -25 }, { x: 0, z: 25 }], 'avenue', 'road');

  const tm = new TrafficManager({ vehicleGroup: new THREE.Group(), assetManager: null, roadNetwork: net });
  assert.equal(tm.start(), true);
  assert.ok(tm.getStats().activeVehicles > 0);
  assert.equal(tm.getStats().junctionsControlled, 1);

  for (let frame = 0; frame < 180; frame++) {
    tm.update(1 / 30);
  }
  for (const v of tm.vehicles) {
    assert.ok(Number.isFinite(v.x) && Number.isFinite(v.z) && Number.isFinite(v.yaw));
  }

  tm.pause();
  const pausedCount = tm.vehicles.length;
  tm.start();
  assert.equal(tm.vehicles.length, pausedCount, 'resume after pause keeps active vehicles');

  net.removeRoad(r2.id);
  tm.rebuild();
  assert.equal(tm.getStats().junctionsControlled, 0);

  net.removeRoad(r1.id);
  tm.rebuild();
  assert.equal(tm.running, false);
  assert.equal(tm.getStats().activeVehicles, 0);
  net.dispose();
});

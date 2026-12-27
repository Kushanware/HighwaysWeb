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
import {
  LaneManager,
  classifyTurnDirection,
  computeLaneMovementPairs,
} from '../src/traffic/LaneManager.js';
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

test('LaneManager builds lane-specific Bezier connectors matching exact lane offsets and conflicts', () => {
  const net = new RoadNetwork(new THREE.Group());
  net.addRoad([{ x: -25, z: 0 }, { x: 25, z: 0 }], 'highway', 'road');
  net.addRoad([{ x: 0, z: -25 }, { x: 0, z: 25 }], 'highway', 'road');

  const lm = new LaneManager();
  lm.build(net.getRoadList(), net.junctions);
  assert.equal(lm.laneSegments.length, 8, '4 arms * 2 directions = 8 lane segments');

  // Every connector must start & end flush with its specific fromLaneIndex / toLaneIndex offset.
  for (const conn of lm.connectors) {
    const inLane = lm.getSegment(conn.fromLaneId);
    const outLane = lm.getSegment(conn.toLaneId);
    const expectedStart = inLane.evaluate(inLane.length, inLane.laneOffsets[conn.fromLaneIndex]);
    const expectedEnd = outLane.evaluate(0, outLane.laneOffsets[conn.toLaneIndex]);
    const pStart = conn.evaluate(0);
    const pEnd = conn.evaluate(conn.length);
    assert.ok(Math.hypot(pStart.x - expectedStart.x, pStart.z - expectedStart.z) < 0.05);
    assert.ok(Math.hypot(pEnd.x - expectedEnd.x, pEnd.z - expectedEnd.z) < 0.05);
    assert.equal(conn.fromOffset, inLane.laneOffsets[conn.fromLaneIndex]);
    assert.equal(conn.toOffset, outLane.laneOffsets[conn.toLaneIndex]);
  }

  // Confirm lane 1 on highway has its own dedicated connectors (not only lane 0).
  const hwIn = lm.laneSegments.find((l) => l.roadType === 'highway' && l.endJunctionId);
  const lane1Conns = lm.getOutgoingConnectors(hwIn.id, 1);
  assert.ok(lane1Conns.length >= 1, 'highway lane 1 should have dedicated connectors');
  assert.ok(lane1Conns.every((c) => c.fromLaneIndex === 1));

  // Verify opposite straight connectors exist and crossing straight connectors conflict.
  const straights = lm.connectors.filter((c) => c.turnType === 'straight' && c.fromLaneIndex === 0);
  const crossingPair = straights.find((a) =>
    straights.some((b) => b.id !== a.id && a.conflicts.includes(b.id))
  );
  assert.ok(crossingPair, 'crossing straight connectors must register conflicts');

  const planner = new RoutePlanner(lm);
  const start = lm.entryLanes[0];
  const trip = planner.planTrip(start, 0, { maxHops: 2, rng: () => 0.5 });
  assert.ok(trip.length >= 3, 'trip should traverse lane -> connector -> lane');
  assert.equal(trip[1].kind, 'connector');

  const goal = lm.laneSegments.find((l) => l.roadId !== start.roadId && l.startJunctionId);
  const path = planner.findPath(start.id, goal.id, 0);
  assert.ok(path.length >= 3);
  net.dispose();
});

test('classifyTurnDirection and computeLaneMovementPairs produce realistic lane mappings', () => {
  assert.equal(classifyTurnDirection({ x: 1, z: 0 }, { x: 1, z: 0 }), 'straight');
  assert.equal(classifyTurnDirection({ x: 1, z: 0 }, { x: 0, z: 1 }), 'right');
  assert.equal(classifyTurnDirection({ x: 1, z: 0 }, { x: 0, z: -1 }), 'left');
  assert.equal(classifyTurnDirection({ x: 1, z: 0 }, { x: -1, z: 0 }), 'u-turn');

  assert.deepEqual(computeLaneMovementPairs(2, 2, 'straight'), [[0, 0], [1, 1]]);
  assert.deepEqual(computeLaneMovementPairs(2, 2, 'right'), [[1, 1]]);
  assert.deepEqual(computeLaneMovementPairs(2, 2, 'left'), [[0, 0]]);
  assert.deepEqual(computeLaneMovementPairs(2, 1, 'left'), [[0, 0]]);
  assert.deepEqual(computeLaneMovementPairs(1, 2, 'right'), [[0, 1]]);
  assert.deepEqual(computeLaneMovementPairs(2, 2, 'u-turn'), []);
});

test('JunctionController enforces movement conflict reservations and releases cleanly', () => {
  const net = new RoadNetwork(new THREE.Group());
  net.addRoad([{ x: -25, z: 0 }, { x: 25, z: 0 }], 'avenue', 'road');
  net.addRoad([{ x: 0, z: -25 }, { x: 0, z: 25 }], 'avenue', 'road');

  const lm = new LaneManager();
  lm.build(net.getRoadList(), net.junctions);
  const jc = new JunctionController();
  jc.rebuild(net.junctions);

  const j = net.junctions[0];
  const connA = lm.getJunctionConnectors(j.id).find((c) => c.conflicts.length > 0);
  const connB = lm.getSegment(connA.conflicts[0]);
  assert.ok(connA && connB);

  // Force green check on reservation conflict independent of signal phase.
  const st = jc.states.get(j.id);
  st.isSignalized = false;

  assert.equal(jc.reserve(j.id, connA, 101), true);
  assert.equal(jc.getActiveReservationCount(j.id), 1);
  assert.equal(jc.canEnterJunction(j.id, connB.inArmKey, { id: 202, speed: 5, waitTime: 0 }, 1.5, connB), false);

  // Vehicle already holding the lock keeps priority to finish clearing.
  assert.equal(jc.canEnterJunction(j.id, connA.inArmKey, { id: 101, speed: 5, waitTime: 0 }, 0.5, connA), true);

  // Releasing frees the conflicting movement immediately.
  jc.release(j.id, 101);
  assert.equal(jc.getActiveReservationCount(j.id), 0);
  assert.equal(jc.canEnterJunction(j.id, connB.inArmKey, { id: 202, speed: 5, waitTime: 0 }, 1.5, connB), true);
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

test('evaluateLaneChange picks open adjacent lane and locks out near junction turns', () => {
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
    getNextSegment: () => null,
  };
  assert.equal(evaluateLaneChange(v, seg, [v]), 1);

  // Near a planned junction turn, lane changing away from the turn lane must be blocked.
  const turnConn = { kind: 'connector', fromLaneIndex: 0, toLaneId: 'other:s0:fwd' };
  const vNearTurn = { ...v, s: 30, getNextSegment: () => turnConn };
  assert.equal(evaluateLaneChange(vNearTurn, seg, [vNearTurn]), null);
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

import { ROAD_TOP_Y } from '../road/constants.js';
import { computeBarrierAcceleration, computeIDMAcceleration } from '../physics/CarFollowing.js';
import { evaluateLaneChange } from '../physics/LaneChanging.js';
import { computeSteeringYaw, stepLateralOffset } from '../physics/SteeringSystem.js';
import { integrateVehicleDynamics } from '../physics/VehicleDynamics.js';

/**
 * Runtime controller for a single simulated vehicle agent.
 * Coordinates lane-specific junction transitions, IDM car-following, movement
 * conflict reservations, smooth steering, safe lane changes, and 3D pose sync.
 */
export class VehicleController {
  constructor({ id, category, props, mesh, route, laneIndex = 0, startS = 0, initialSpeed = 0, rng = Math.random }) {
    this.id = id;
    this.category = category;
    this.props = props;
    this.mesh = mesh;

    this.route = route;
    this.segmentIndex = 0;
    this.s = startS;

    const firstSeg = this.getCurrentSegment();
    const clampedLane = firstSeg ? Math.min(laneIndex, firstSeg.laneOffsets.length - 1) : 0;
    this.laneIndex = clampedLane;
    this.targetLaneIndex = clampedLane;
    this.lateralOffset = firstSeg ? firstSeg.laneOffsets[clampedLane] : 0;

    this.speed = initialSpeed;
    this.accel = 0;
    this.pitch = 0;
    this.roll = 0;

    this.x = 0;
    this.z = 0;
    this.yaw = 0;
    this.state = 'driving'; // 'driving' | 'waiting' | 'turning' | 'stopped'
    this.waitTime = 0;
    this.laneChangeCooldown = 1.5 + rng() * 2.0;
    this.finished = false;
    this.distanceTraveled = 0;

    this._syncPoseInstant();
  }

  getCurrentSegment() {
    return this.route[this.segmentIndex] || null;
  }

  getNextSegment() {
    return this.route[this.segmentIndex + 1] || null;
  }

  _evaluatePoseAt(seg, s, lateralOffset) {
    if (!seg) return null;
    if (seg.kind === 'connector') {
      return seg.evaluate(s, 0);
    }
    return seg.evaluate(s, lateralOffset);
  }

  _syncPoseInstant() {
    const seg = this.getCurrentSegment();
    if (!seg) return;
    const pose = this._evaluatePoseAt(seg, this.s, this.lateralOffset);
    if (!pose) return;
    this.x = pose.x;
    this.z = pose.z;
    this.yaw = Math.atan2(pose.tx, pose.tz);
    if (this.mesh) {
      this.mesh.position.set(this.x, ROAD_TOP_Y, this.z);
      this.mesh.rotation.set(0, this.yaw, 0);
    }
  }

  update(dt, context) {
    if (this.finished) return;
    const seg = this.getCurrentSegment();
    if (!seg) {
      this.finished = true;
      return;
    }

    const { allVehicles, collisionSystem, junctionController, spatialIndex, laneManager } = context;

    if (this.laneChangeCooldown > 0) {
      this.laneChangeCooldown = Math.max(0, this.laneChangeCooldown - dt);
    }

    const nextSeg = this.getNextSegment();
    const remaining = Math.max(0, seg.length - this.s);

    // 1. Safe, route-aware lane changes (strictly forbidden inside junctions).
    if (seg.kind === 'lane') {
      const nextLane = evaluateLaneChange(this, seg, allVehicles, { spatialIndex, laneManager });
      if (nextLane !== null) {
        this.targetLaneIndex = nextLane;
        this.laneChangeCooldown = this.props.laneChangeCooldown;
        // Re-bind the upcoming junction connector to match the new lane if available.
        if (nextSeg && nextSeg.kind === 'connector' && laneManager) {
          const alt = laneManager
            .getOutgoingConnectors(seg.id, nextLane)
            .find((c) => c.toLaneId === nextSeg.toLaneId);
          if (alt) {
            this.route[this.segmentIndex + 1] = alt;
          }
        }
      }
      const targetOffset = seg.laneOffsets[Math.min(this.targetLaneIndex, seg.laneOffsets.length - 1)];
      this.lateralOffset = stepLateralOffset(
        this.lateralOffset,
        targetOffset,
        this.props.laneChangeSpeed,
        dt
      );
      if (Math.abs(this.lateralOffset - targetOffset) < 0.02) {
        this.laneIndex = this.targetLaneIndex;
      }
    }

    // 2. Desired speed respects vehicle category, road limit, and upcoming turns.
    const activeNext = this.getNextSegment();
    const isTurning = seg.kind === 'connector';
    let desiredSpeed = Math.min(this.props.maxSpeed, seg.speedLimit);
    if (isTurning) {
      desiredSpeed = Math.min(desiredSpeed, this.props.maxSpeed * this.props.turnSpeedFactor);
    }
    if (!isTurning && activeNext && activeNext.kind === 'connector' && remaining < 7.5) {
      const turnCap = Math.min(activeNext.speedLimit, this.props.maxSpeed * this.props.turnSpeedFactor + 1.2);
      const blend = Math.max(0, Math.min(1, remaining / 7.5));
      desiredSpeed = Math.min(desiredSpeed, turnCap + (desiredSpeed - turnCap) * blend);
    }

    // 3. IDM longitudinal car-following against leader, next segment, & junction conflict.
    let bestAccel = computeIDMAcceleration({
      speed: this.speed,
      desiredSpeed,
      maxAccel: this.props.maxAccel,
      comfortableDecel: this.props.comfortableDecel,
      maxBrake: this.props.maxBrake,
      minGap: this.props.minGap,
      timeHeadway: this.props.timeHeadway,
    });

    const sameLeader = collisionSystem.findLeaderOnSegment(this, allVehicles, spatialIndex);
    if (sameLeader) {
      const a = computeIDMAcceleration({
        speed: this.speed,
        desiredSpeed,
        maxAccel: this.props.maxAccel,
        comfortableDecel: this.props.comfortableDecel,
        maxBrake: this.props.maxBrake,
        minGap: this.props.minGap,
        timeHeadway: this.props.timeHeadway,
        leaderGap: sameLeader.gap,
        leaderSpeed: sameLeader.vehicle.speed,
      });
      if (a < bestAccel) bestAccel = a;
    }

    const nextLeader = collisionSystem.findLeaderOnNextSegment(this, allVehicles, spatialIndex);
    if (nextLeader) {
      const a = computeIDMAcceleration({
        speed: this.speed,
        desiredSpeed,
        maxAccel: this.props.maxAccel,
        comfortableDecel: this.props.comfortableDecel,
        maxBrake: this.props.maxBrake,
        minGap: this.props.minGap,
        timeHeadway: this.props.timeHeadway,
        leaderGap: nextLeader.gap,
        leaderSpeed: nextLeader.vehicle.speed,
      });
      if (a < bestAccel) bestAccel = a;
    }

    const junctionConflict = collisionSystem.findJunctionConflictAhead(this, allVehicles, spatialIndex);
    if (junctionConflict) {
      const a = computeIDMAcceleration({
        speed: this.speed,
        desiredSpeed,
        maxAccel: this.props.maxAccel,
        comfortableDecel: this.props.comfortableDecel,
        maxBrake: this.props.maxBrake,
        minGap: this.props.minGap,
        timeHeadway: this.props.timeHeadway,
        leaderGap: junctionConflict.gap,
        leaderSpeed: junctionConflict.vehicle.speed,
      });
      if (a < bestAccel) bestAccel = a;
    }

    // 4. Signal & conflict-reservation gate before entering a junction connector.
    let blockedBySignal = false;
    if (seg.kind === 'lane' && activeNext && activeNext.kind === 'connector' && junctionController && remaining > 0.6) {
      const canEnter = junctionController.canEnterJunction(
        activeNext.junctionId,
        activeNext.inArmKey,
        this,
        remaining,
        activeNext
      );
      if (!canEnter) {
        const stopGap = Math.max(0.05, remaining - this.props.length * 0.55 - 0.65);
        const barrierAccel = computeBarrierAcceleration(this.speed, desiredSpeed, this.props, stopGap);
        if (barrierAccel < bestAccel) bestAccel = barrierAccel;
        blockedBySignal = true;
      } else if (remaining <= 2.6) {
        // Reserve movement shortly before entering so crossing vehicles yield safely.
        junctionController.reserve(activeNext.junctionId, activeNext, this.id);
      }
    }

    // 5. Integrate longitudinal velocity and advance arc-length distance.
    const step = integrateVehicleDynamics(this, bestAccel, dt, Math.max(desiredSpeed, this.speed));
    this.s += step;
    this.distanceTraveled += step;

    if (this.speed < 0.15) {
      this.state = blockedBySignal ? 'waiting' : 'stopped';
      this.waitTime += dt;
    } else if (isTurning) {
      this.state = 'turning';
      this.waitTime = 0;
    } else {
      this.state = 'driving';
      this.waitTime = 0;
    }

    // 6. Transition cleanly onto subsequent lane / connector segments.
    while (this.s >= this.getCurrentSegment().length) {
      const cur = this.getCurrentSegment();
      const overflow = this.s - cur.length;

      if (cur.kind === 'connector' && junctionController) {
        junctionController.release(cur.junctionId, this.id);
      }

      if (this.segmentIndex + 1 >= this.route.length) {
        this.finished = true;
        return;
      }

      this.segmentIndex += 1;
      this.s = overflow;

      const entered = this.getCurrentSegment();
      if (entered.kind === 'connector' && junctionController) {
        junctionController.notifyEnter(entered.junctionId, this.id, entered);
        // Preserve exact lane offset on entry.
        this.laneIndex = entered.fromLaneIndex ?? this.laneIndex;
        this.targetLaneIndex = this.laneIndex;
      } else if (entered.kind === 'lane') {
        // Snap seamlessly to exact receiving lane index from the connector (zero jump!).
        const mappedIdx = cur.kind === 'connector' && cur.toLaneIndex !== undefined
          ? cur.toLaneIndex
          : this.laneIndex;
        const maxIdx = entered.laneOffsets.length - 1;
        this.laneIndex = Math.max(0, Math.min(mappedIdx, maxIdx));
        this.targetLaneIndex = this.laneIndex;
        this.lateralOffset = entered.laneOffsets[this.laneIndex];
      }
    }

    // 7. Smooth lookahead steering and 3D transform sync.
    const activeSeg = this.getCurrentSegment();
    const pose = this._evaluatePoseAt(activeSeg, this.s, this.lateralOffset);
    if (!pose) return;

    const lookAheadDist = Math.max(1.2, Math.min(3.0, this.speed * 0.25 + 1.0));
    const aheadS = Math.min(activeSeg.length, this.s + lookAheadDist);
    let targetPose = this._evaluatePoseAt(activeSeg, aheadS, this.lateralOffset);
    if (aheadS >= activeSeg.length && this.getNextSegment()) {
      const nxt = this.getNextSegment();
      const remAhead = this.s + lookAheadDist - activeSeg.length;
      targetPose = this._evaluatePoseAt(
        nxt,
        Math.min(nxt.length, Math.max(0.2, remAhead)),
        this.lateralOffset
      );
    }

    const steer = computeSteeringYaw(
      this.yaw,
      targetPose ? targetPose.x : pose.x + pose.tx,
      targetPose ? targetPose.z : pose.z + pose.tz,
      pose.x,
      pose.z,
      this.props.maxSteerRate,
      dt,
      this.speed
    );

    this.x = pose.x;
    this.z = pose.z;
    this.yaw = steer.yaw;

    if (this.mesh) {
      this.mesh.position.set(this.x, ROAD_TOP_Y, this.z);
      this.mesh.rotation.order = 'YXZ';
      this.mesh.rotation.y = this.yaw;
      this.mesh.rotation.x = this.pitch;
      this.mesh.rotation.z = this.roll;
    }
  }
}

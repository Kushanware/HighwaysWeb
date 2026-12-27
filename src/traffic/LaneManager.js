import { evaluateSampleAtDistance } from '../road/geometry.js';
import { getRoadSpec } from '../road/constants.js';
import { segmentIntersectXZ } from '../road/intersections.js';
import { getRoadSpeedLimit } from '../physics/VehicleProperties.js';

const MIN_CONFLICT_CLEARANCE = 1.35;

function quadBezier(p0, cp, p2, t) {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * cp.x + t * t * p2.x,
    z: mt * mt * p0.z + 2 * mt * t * cp.z + t * t * p2.z,
  };
}

/**
 * Classify turn direction between incoming arm heading (into junction) and
 * outgoing arm heading (leaving junction) in XZ coordinates.
 * Right-hand rule in XZ: cross(dIn, dOut) = dIn.x*dOut.z - dIn.z*dOut.x.
 * Positive cross means turning toward the driver's right (+Z from +X).
 */
export function classifyTurnDirection(inDir, outDir) {
  const dot = inDir.x * outDir.x + inDir.z * outDir.z;
  const cross = inDir.x * outDir.z - inDir.z * outDir.x;
  if (dot > 0.55) return 'straight';
  if (dot < -0.75) return 'u-turn';
  return cross >= 0 ? 'right' : 'left';
}

/**
 * Determine legal, realistic lane-to-lane index pairs between an incoming lane
 * and an outgoing lane for a given turn type.
 * Returns array of `[fromLaneIndex, toLaneIndex]` pairs.
 */
export function computeLaneMovementPairs(inCount, outCount, turnType) {
  if (turnType === 'u-turn') return [];
  if (inCount < 1 || outCount < 1) return [];
  if (inCount === 1 && outCount === 1) return [[0, 0]];

  if (inCount === outCount) {
    if (turnType === 'right') return [[inCount - 1, outCount - 1]];
    if (turnType === 'left') return [[0, 0]];
    const pairs = [];
    for (let i = 0; i < inCount; i++) pairs.push([i, i]);
    return pairs;
  }

  if (turnType === 'right') return [[inCount - 1, outCount - 1]];
  if (turnType === 'left') return [[0, 0]];

  // General N->M straight/diagonal fallback: map monotonically without crossing lanes unnecessarily.
  const pairs = [];
  const count = Math.max(inCount, outCount);
  for (let i = 0; i < count; i++) {
    const fi = Math.min(inCount - 1, Math.floor((i * inCount) / count));
    const ti = Math.min(outCount - 1, Math.floor((i * outCount) / count));
    if (!pairs.some((p) => p[0] === fi && p[1] === ti)) {
      pairs.push([fi, ti]);
    }
  }
  return pairs;
}

function makeConnectorSegment({
  id,
  junctionId,
  inArmKey,
  outArmKey,
  fromLaneId,
  toLaneId,
  fromLaneIndex,
  toLaneIndex,
  fromOffset,
  toOffset,
  turnType,
  p0,
  p2,
  d0,
  d2,
  speedLimit,
}) {
  // Natural Bezier control point at entry/exit tangent intersection (chord mid for straight).
  const cross = d0.x * d2.z - d0.z * d2.x;
  let cp;
  if (Math.abs(cross) > 0.12) {
    const dx = p2.x - p0.x;
    const dz = p2.z - p0.z;
    const t = (dx * d2.z - dz * d2.x) / cross;
    const chordLen = Math.hypot(dx, dz);
    const clampedT = Math.max(0.25, Math.min(chordLen * 1.15, t));
    cp = { x: p0.x + d0.x * clampedT, z: p0.z + d0.z * clampedT };
  } else {
    cp = { x: (p0.x + p2.x) * 0.5, z: (p0.z + p2.z) * 0.5 };
  }

  const steps = 12;
  const pts = [];
  let length = 0;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = quadBezier(p0, cp, p2, t);
    if (i > 0) {
      length += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
    }
    pts.push({ x: p.x, z: p.z, dist: length });
  }
  length = Math.max(0.4, length);

  return {
    id,
    kind: 'connector',
    junctionId,
    inArmKey,
    outArmKey,
    fromLaneId,
    toLaneId,
    fromLaneIndex,
    toLaneIndex,
    fromOffset,
    toOffset,
    turnType,
    length,
    speedLimit,
    points: pts,
    conflicts: [], // populated after all connectors for a junction are generated
    evaluate(s) {
      const clamped = Math.max(0, Math.min(length, s));
      let idx = 0;
      while (idx < pts.length - 2 && pts[idx + 1].dist < clamped) idx++;
      const a = pts[idx];
      const b = pts[idx + 1];
      const segLen = b.dist - a.dist || 1;
      const alpha = (clamped - a.dist) / segLen;
      const tx = (b.x - a.x) / segLen;
      const tz = (b.z - a.z) / segLen;
      const tLen = Math.hypot(tx, tz) || 1;
      return {
        x: a.x + (b.x - a.x) * alpha,
        z: a.z + (b.z - a.z) * alpha,
        tx: tx / tLen,
        tz: tz / tLen,
      };
    },
  };
}

/**
 * Determine whether two connector paths inside the same junction conflict
 * (merge into the same outgoing lane, cross each other, or pass dangerously close).
 */
function connectorsConflict(a, b) {
  if (a.id === b.id) return false;
  // Same exact entry lane + index follow sequentially (handled by car-following, not conflict lock).
  if (a.fromLaneId === b.fromLaneId && a.fromLaneIndex === b.fromLaneIndex) return false;

  // Merging into the exact same receiving lane & index always conflicts.
  if (a.toLaneId === b.toLaneId && a.toLaneIndex === b.toLaneIndex) return true;

  // Segment crossing test.
  for (let i = 0; i < a.points.length - 1; i++) {
    const a1 = a.points[i];
    const a2 = a.points[i + 1];
    for (let j = 0; j < b.points.length - 1; j++) {
      const b1 = b.points[j];
      const b2 = b.points[j + 1];
      if (segmentIntersectXZ(a1, a2, b1, b2)) return true;
    }
  }

  // Minimum clearance test across sampled interior points.
  const minSq = MIN_CONFLICT_CLEARANCE * MIN_CONFLICT_CLEARANCE;
  for (let i = 1; i < a.points.length - 1; i += 2) {
    const ap = a.points[i];
    for (let j = 1; j < b.points.length - 1; j += 2) {
      const bp = b.points[j];
      const dx = ap.x - bp.x;
      const dz = ap.z - bp.z;
      if (dx * dx + dz * dz < minSq) return true;
    }
  }

  return false;
}

/**
 * Builds directed lane segments and lane-specific Bezier junction connectors
 * with precomputed movement conflict lists for safe, editable junction routing.
 */
export class LaneManager {
  constructor() {
    this.laneSegments = [];
    this.connectors = [];
    this.segmentMap = new Map();
    this.outgoingByLane = new Map(); // laneId -> connector[]
    this.outgoingByLaneIndex = new Map(); // `${laneId}#${laneIndex}` -> connector[]
    this.connectorsByJunction = new Map(); // junctionId -> connector[]
    this.entryLanes = [];
  }

  build(roads, junctions) {
    this.laneSegments = [];
    this.connectors = [];
    this.segmentMap.clear();
    this.outgoingByLane.clear();
    this.outgoingByLaneIndex.clear();
    this.connectorsByJunction.clear();
    this.entryLanes = [];

    const armLookup = new Map();
    for (const j of junctions) {
      for (const arm of j.arms) {
        if (!armLookup.has(arm.roadId)) armLookup.set(arm.roadId, []);
        armLookup.get(arm.roadId).push({ junction: j, arm });
      }
    }

    const findJunctionAt = (roadId, dist, travelSignWanted) => {
      const list = armLookup.get(roadId) || [];
      for (const entry of list) {
        if (Math.abs(entry.arm.mouthDist - dist) <= 0.15) {
          if (travelSignWanted === null || entry.arm.travelSign === travelSignWanted) {
            return entry;
          }
        }
      }
      return null;
    };

    // 1. Build directed lane segments for every visible road span respecting cross-section.
    for (const road of roads) {
      const spec =
        road.spec ||
        getRoadSpec(
          road.type,
          road.forwardLanes !== undefined || road.reverseLanes !== undefined || road.laneWidth !== undefined
            ? road
            : null
        );
      const cs = spec.crossSection;
      const speedLimit = getRoadSpeedLimit(road.type);

      for (let si = 0; si < (road.spans || []).length; si++) {
        const span = road.spans[si];
        if (!span.samples || span.samples.length < 2) continue;
        const length = span.end - span.start;
        if (length < 2.2) continue;

        const directions = [];
        if (cs.forwardLanes > 0) directions.push({ dir: +1, offsets: cs.forwardOffsets });
        if (cs.reverseLanes > 0) directions.push({ dir: -1, offsets: cs.reverseOffsets });

        for (const { dir, offsets } of directions) {
          const id = `${road.id}:s${si}:${dir > 0 ? 'fwd' : 'rev'}`;
          const startInfo =
            dir > 0
              ? findJunctionAt(road.id, span.start, +1)
              : findJunctionAt(road.id, span.end, -1);
          const endInfo =
            dir > 0
              ? findJunctionAt(road.id, span.end, -1)
              : findJunctionAt(road.id, span.start, +1);

          const lane = {
            id,
            kind: 'lane',
            roadId: road.id,
            roadType: road.type,
            spanIndex: si,
            dir,
            startDist: span.start,
            endDist: span.end,
            length,
            speedLimit,
            laneOffsets: [...offsets],
            samples: span.samples,
            startJunctionId: startInfo ? startInfo.junction.id : null,
            startArmId: startInfo ? startInfo.arm.id : null,
            endJunctionId: endInfo ? endInfo.junction.id : null,
            endArmId: endInfo ? endInfo.arm.id : null,
            evaluate(s, lateralOffset) {
              const clamped = Math.max(0, Math.min(length, s));
              const dist = dir > 0 ? span.start + clamped : span.end - clamped;
              const sample = evaluateSampleAtDistance(span.samples, dist);
              if (!sample) return null;
              const tx = sample.tx * dir;
              const tz = sample.tz * dir;
              const rx = -tz;
              const rz = tx;
              return {
                x: sample.x + rx * lateralOffset,
                z: sample.z + rz * lateralOffset,
                tx,
                tz,
              };
            },
          };

          this.laneSegments.push(lane);
          this.segmentMap.set(id, lane);
          this.outgoingByLane.set(id, []);
          for (let li = 0; li < lane.laneOffsets.length; li++) {
            this.outgoingByLaneIndex.set(`${id}#${li}`, []);
          }
          if (!lane.startJunctionId) {
            this.entryLanes.push(lane);
          }
        }
      }
    }

    // 2. Build lane-specific Bezier connectors across every junction.
    for (const j of junctions) {
      if (!j.arms || j.arms.length < 2) continue;
      const jConns = [];

      for (const inArm of j.arms) {
        const incomingLanes = this.laneSegments.filter(
          (l) => l.endJunctionId === j.id && l.endArmId === inArm.id
        );
        for (const inLane of incomingLanes) {
          for (const outArm of j.arms) {
            if (outArm.id === inArm.id) continue;
            const outgoingLanes = this.laneSegments.filter(
              (l) => l.startJunctionId === j.id && l.startArmId === outArm.id
            );
            for (const outLane of outgoingLanes) {
              const pInRef = inLane.evaluate(inLane.length, inLane.laneOffsets[0]);
              const pOutRef = outLane.evaluate(0, outLane.laneOffsets[0]);
              if (!pInRef || !pOutRef) continue;

              const turnType = classifyTurnDirection(
                { x: pInRef.tx, z: pInRef.tz },
                { x: pOutRef.tx, z: pOutRef.tz }
              );
              const pairs = computeLaneMovementPairs(
                inLane.laneOffsets.length,
                outLane.laneOffsets.length,
                turnType
              );

              for (const [fromIdx, toIdx] of pairs) {
                const fromOffset = inLane.laneOffsets[fromIdx];
                const toOffset = outLane.laneOffsets[toIdx];
                const p0 = inLane.evaluate(inLane.length, fromOffset);
                const p2 = outLane.evaluate(0, toOffset);
                if (!p0 || !p2) continue;

                const connectorId = `conn:${j.id}:${inLane.id}[${fromIdx}]->${outLane.id}[${toIdx}]`;
                const speedLimit = Math.min(inLane.speedLimit, outLane.speedLimit);
                const conn = makeConnectorSegment({
                  id: connectorId,
                  junctionId: j.id,
                  inArmKey: inArm.id,
                  outArmKey: outArm.id,
                  fromLaneId: inLane.id,
                  toLaneId: outLane.id,
                  fromLaneIndex: fromIdx,
                  toLaneIndex: toIdx,
                  fromOffset,
                  toOffset,
                  turnType,
                  p0,
                  p2,
                  d0: { x: p0.tx, z: p0.tz },
                  d2: { x: p2.tx, z: p2.tz },
                  speedLimit,
                });

                this.connectors.push(conn);
                jConns.push(conn);
                this.segmentMap.set(connectorId, conn);
                this.outgoingByLane.get(inLane.id).push(conn);
                this.outgoingByLaneIndex.get(`${inLane.id}#${fromIdx}`).push(conn);
              }
            }
          }
        }
      }

      // 3. Precompute conflicting connector pairs within this junction.
      for (let i = 0; i < jConns.length; i++) {
        for (let k = i + 1; k < jConns.length; k++) {
          if (connectorsConflict(jConns[i], jConns[k])) {
            jConns[i].conflicts.push(jConns[k].id);
            jConns[k].conflicts.push(jConns[i].id);
          }
        }
      }

      this.connectorsByJunction.set(j.id, jConns);
    }
  }

  getSegment(id) {
    return this.segmentMap.get(id) || null;
  }

  getOutgoingConnectors(laneId, laneIndex = null) {
    if (laneIndex !== null && laneIndex !== undefined) {
      return this.outgoingByLaneIndex.get(`${laneId}#${laneIndex}`) || [];
    }
    return this.outgoingByLane.get(laneId) || [];
  }

  getJunctionConnectors(junctionId) {
    return this.connectorsByJunction.get(junctionId) || [];
  }

  getTotalLaneLength() {
    let total = 0;
    for (const l of this.laneSegments) total += l.length;
    return total;
  }
}

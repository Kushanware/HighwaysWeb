import { evaluateSampleAtDistance } from '../road/geometry.js';
import { getRoadSpec } from '../road/constants.js';
import { getRoadSpeedLimit } from '../physics/VehicleProperties.js';

function quadBezier(p0, cp, p2, t) {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * cp.x + t * t * p2.x,
    z: mt * mt * p0.z + 2 * mt * t * cp.z + t * t * p2.z,
  };
}

function makeConnectorSegment({ id, junctionId, inArmKey, outArmKey, fromLaneId, toLaneId, p0, p2, d0, d2, speedLimit }) {
  // Choose a natural Bezier control point at the intersection of entry/exit tangents
  // (falling back to the chord midpoint for straight-through crossings).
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
    length,
    speedLimit,
    points: pts,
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
 * Builds directed lane segments and smooth Bezier junction connectors from the
 * RoadNetwork topology so vehicles travel cleanly across connected roads.
 */
export class LaneManager {
  constructor() {
    this.laneSegments = []; // directed road-span segments
    this.connectors = []; // junction turning connectors
    this.segmentMap = new Map(); // id -> segment
    this.outgoingByLane = new Map(); // laneId -> connector[]
    this.entryLanes = []; // lanes starting at open endpoints (good spawn points)
  }

  build(roads, junctions) {
    this.laneSegments = [];
    this.connectors = [];
    this.segmentMap.clear();
    this.outgoingByLane.clear();
    this.entryLanes = [];

    // Index junction arms touching each road span mouth so lanes know their end nodes.
    const armLookup = new Map(); // roadId -> arm[]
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

    // 1. Build directed lane segments for every visible road span.
    for (const road of roads) {
      const spec = getRoadSpec(road.type);
      const speedLimit = getRoadSpeedLimit(road.type);

      for (let si = 0; si < (road.spans || []).length; si++) {
        const span = road.spans[si];
        if (!span.samples || span.samples.length < 2) continue;
        const length = span.end - span.start;
        if (length < 2.2) continue;

        for (const dir of [+1, -1]) {
          const id = `${road.id}:s${si}:${dir > 0 ? 'fwd' : 'rev'}`;
          // Forward lane enters at span.start (from arm pointing +1) and exits at span.end (into arm pointing -1).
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
            laneOffsets: [...spec.laneOffsets],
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
              // Right-hand side normal for heading (tx, tz) is (-tz, tx).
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
          if (!lane.startJunctionId) {
            this.entryLanes.push(lane);
          }
        }
      }
    }

    // 2. Build smooth quadratic Bezier connectors across every junction.
    for (const j of junctions) {
      if (!j.arms || j.arms.length < 2) continue;
      for (const inArm of j.arms) {
        const incomingLanes = this.laneSegments.filter(
          (l) => l.endJunctionId === j.id && l.endArmId === inArm.id
        );
        for (const inLane of incomingLanes) {
          for (const outArm of j.arms) {
            if (outArm.id === inArm.id) continue; // Skip U-turns across same arm
            const outgoingLanes = this.laneSegments.filter(
              (l) => l.startJunctionId === j.id && l.startArmId === outArm.id
            );
            for (const outLane of outgoingLanes) {
              const p0 = inLane.evaluate(inLane.length, inLane.laneOffsets[0]);
              const p2 = outLane.evaluate(0, outLane.laneOffsets[0]);
              if (!p0 || !p2) continue;

              const connectorId = `conn:${j.id}:${inLane.id}->${outLane.id}`;
              const speedLimit = Math.min(inLane.speedLimit, outLane.speedLimit);
              const conn = makeConnectorSegment({
                id: connectorId,
                junctionId: j.id,
                inArmKey: inArm.id,
                outArmKey: outArm.id,
                fromLaneId: inLane.id,
                toLaneId: outLane.id,
                p0,
                p2,
                d0: { x: p0.tx, z: p0.tz },
                d2: { x: p2.tx, z: p2.tz },
                speedLimit,
              });
              this.connectors.push(conn);
              this.segmentMap.set(connectorId, conn);
              this.outgoingByLane.get(inLane.id).push(conn);
            }
          }
        }
      }
    }
  }

  getSegment(id) {
    return this.segmentMap.get(id) || null;
  }

  getOutgoingConnectors(laneId) {
    return this.outgoingByLane.get(laneId) || [];
  }

  getTotalLaneLength() {
    let total = 0;
    for (const l of this.laneSegments) total += l.length;
    return total;
  }
}

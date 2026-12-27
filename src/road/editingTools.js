import { MIN_POINT_SPACING } from './constants.js';
import {
  buildRoadCurve,
  evaluateSampleAtDistance,
  sampleRoadPath,
  validateRoadCurve,
} from './geometry.js';

function clonePt(p) {
  return { x: Number(p.x.toFixed(4)), z: Number(p.z.toFixed(4)) };
}

/**
 * Split a road's control points at arc-length `dist` into two cleanly meeting
 * polylines/curves sharing the exact split point.
 * Returns `{ firstPoints, secondPoints, splitPoint }` or `null` if too short.
 */
export function splitRoadAtDistance(road, dist) {
  if (!road || !road.samples || road.samples.length < 2) return null;
  const minPart = 2.0;
  if (!Number.isFinite(dist) || dist < minPart || road.length - dist < minPart) {
    return null;
  }

  const splitSample = evaluateSampleAtDistance(road.samples, dist);
  if (!splitSample) return null;
  const splitPoint = clonePt(splitSample);

  const firstPoints = [];
  const secondPoints = [];

  if (road.points.length === 2) {
    firstPoints.push(clonePt(road.points[0]), splitPoint);
    secondPoints.push(splitPoint, clonePt(road.points[1]));
  } else {
    // Map each original control point to its closest arc-length along samples.
    const ptDists = road.points.map((p) => {
      let bestD = 0;
      let bestErr = Infinity;
      for (const s of road.samples) {
        const err = Math.hypot(s.x - p.x, s.z - p.z);
        if (err < bestErr) {
          bestErr = err;
          bestD = s.dist;
        }
      }
      return bestD;
    });

    for (let i = 0; i < road.points.length; i++) {
      if (ptDists[i] < dist - MIN_POINT_SPACING) {
        firstPoints.push(clonePt(road.points[i]));
      }
    }
    firstPoints.push(splitPoint);

    secondPoints.push(splitPoint);
    for (let i = 0; i < road.points.length; i++) {
      if (ptDists[i] > dist + MIN_POINT_SPACING) {
        secondPoints.push(clonePt(road.points[i]));
      }
    }
  }

  if (firstPoints.length < 2 || secondPoints.length < 2) return null;
  return { firstPoints, secondPoints, splitPoint };
}

/**
 * Determine whether two roads can be joined end-to-end (same preset, same
 * directional lane configuration, and endpoints within tolerance).
 * Returns `{ compatible, reason, order }` where `order` describes which ends meet.
 */
export function canJoinRoads(roadA, roadB, tolerance = 1.6) {
  if (!roadA || !roadB) return { compatible: false, reason: 'Missing road.' };
  if (roadA.id === roadB.id) return { compatible: false, reason: 'Cannot join a road with itself.' };
  if (roadA.type !== roadB.type) {
    return { compatible: false, reason: 'Road types do not match.' };
  }
  const fA = roadA.forwardLanes ?? 1;
  const rA = roadA.reverseLanes ?? 1;
  const fB = roadB.forwardLanes ?? 1;
  const rB = roadB.reverseLanes ?? 1;
  const isOneWayOrAsym = fA !== rA || fB !== rB;

  const aStart = roadA.points[0];
  const aEnd = roadA.points[roadA.points.length - 1];
  const bStart = roadB.points[0];
  const bEnd = roadB.points[roadB.points.length - 1];

  const dist = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
  const candidates = [
    { key: 'aEnd-bStart', d: dist(aEnd, bStart), revA: false, revB: false },
    { key: 'aStart-bEnd', d: dist(aStart, bEnd), revA: true, revB: true },
    { key: 'aEnd-bEnd', d: dist(aEnd, bEnd), revA: false, revB: true },
    { key: 'aStart-bStart', d: dist(aStart, bStart), revA: true, revB: false },
  ].sort((x, y) => x.d - y.d);

  const best = candidates[0];
  if (best.d > tolerance) {
    return { compatible: false, reason: 'Road endpoints are too far apart to join.' };
  }

  // Check directional compatibility when joining asymmetric or one-way roads.
  const sameFlow = best.revA === best.revB;
  if (sameFlow) {
    if (fA !== fB || rA !== rB) {
      return { compatible: false, reason: 'Lane configurations do not match.' };
    }
  } else {
    if (fA !== rB || rA !== fB) {
      return {
        compatible: false,
        reason: isOneWayOrAsym
          ? 'Opposing one-way/asymmetric directions cannot be joined.'
          : 'Lane configurations do not match.',
      };
    }
  }

  return { compatible: true, reason: null, ...best };
}

/**
 * Join two compatible roads into a single continuous point list preserving
 * directional flow. Returns `{ points, curveMode, type, forwardLanes, reverseLanes, laneWidth }` or `null`.
 */
export function joinRoads(roadA, roadB, tolerance = 1.6) {
  const check = canJoinRoads(roadA, roadB, tolerance);
  if (!check.compatible) return null;

  let ptsA = roadA.points.map(clonePt);
  let ptsB = roadB.points.map(clonePt);
  let forwardLanes = roadA.forwardLanes;
  let reverseLanes = roadA.reverseLanes;

  if (check.key === 'aStart-bEnd') {
    // B -> A preserves both directions cleanly without flipping either.
    ptsA = roadB.points.map(clonePt);
    ptsB = roadA.points.map(clonePt);
    forwardLanes = roadB.forwardLanes;
    reverseLanes = roadB.reverseLanes;
  } else {
    if (check.revA) {
      ptsA.reverse();
      forwardLanes = roadA.reverseLanes;
      reverseLanes = roadA.forwardLanes;
    }
    if (check.revB) {
      ptsB.reverse();
    }
  }

  const merged = [...ptsA];
  for (let i = 0; i < ptsB.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = ptsB[i];
    if (Math.hypot(curr.x - prev.x, curr.z - prev.z) >= MIN_POINT_SPACING) {
      merged.push(curr);
    }
  }
  if (merged.length < 2) return null;

  const curveMode =
    roadA.curveMode === 'curve' || roadB.curveMode === 'curve' ? 'curve' : 'road';

  return {
    points: merged,
    curveMode,
    type: roadA.type,
    forwardLanes,
    reverseLanes,
    laneWidth: roadA.laneWidth,
  };
}

/**
 * Generate a parallel offset road path at `lateralOffset` metres from `road`
 * (+ right side, - left side) and validate curvature before returning.
 * Returns `{ valid, points, reason }` (never throws on tight bends).
 */
export function createParallelRoadPoints(road, lateralOffset) {
  if (!road || !road.samples || road.samples.length < 2) {
    return { valid: false, points: null, reason: 'Invalid source road.' };
  }
  if (!Number.isFinite(lateralOffset) || Math.abs(lateralOffset) < 1.0) {
    return { valid: false, points: null, reason: 'Parallel offset is too small.' };
  }

  let offsetPts;
  if (road.points.length === 2) {
    const s0 = road.samples[0];
    const s1 = road.samples[road.samples.length - 1];
    const nx = -s0.tz;
    const nz = s0.tx;
    offsetPts = [
      { x: s0.x + nx * lateralOffset, z: s0.z + nz * lateralOffset },
      { x: s1.x + nx * lateralOffset, z: s1.z + nz * lateralOffset },
    ];
  } else {
    // Subsample evenly to preserve smooth curved parallel geometry without control-point drift.
    const stepCount = Math.min(18, Math.max(4, Math.ceil(road.length / 8)));
    offsetPts = [];
    for (let i = 0; i <= stepCount; i++) {
      const dist = (i / stepCount) * road.length;
      const s = evaluateSampleAtDistance(road.samples, dist);
      if (!s) continue;
      const nx = -s.tz;
      const nz = s.tx;
      offsetPts.push({
        x: Number((s.x + nx * lateralOffset).toFixed(4)),
        z: Number((s.z + nz * lateralOffset).toFixed(4)),
      });
    }
  }

  const curveMode = road.curveMode || 'curve';
  const validation = validateRoadCurve(offsetPts, road.type, curveMode, road);
  if (!validation.valid) {
    return { valid: false, points: null, reason: validation.reason };
  }

  const testCurve = buildRoadCurve(offsetPts, curveMode);
  if (!testCurve) {
    return { valid: false, points: null, reason: 'Could not build parallel curve.' };
  }
  const len = testCurve.getLength();
  if (len < 0.8 || sampleRoadPath(testCurve, len).length < 2) {
    return { valid: false, points: null, reason: 'Parallel road collapsed to invalid length.' };
  }

  return { valid: true, points: offsetPts, reason: null };
}

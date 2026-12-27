import * as THREE from 'three';
import {
  CROSSWALK_DEPTH,
  CROSSWALK_GAP,
  DETAIL_MARKING_Y,
  MARKING_Y,
  STOP_LINE_OFFSET,
  getRoadSpec,
} from './constants.js';
import { calculateRoadEdges, evaluateSampleAtDistance, mergeBufferGeometriesSimple } from './geometry.js';

/**
 * Append a flat XZ strip quad guaranteed to face strictly +Y on both triangles.
 */
function pushFlatQuad(positions, normals, uvs, indices, a, b, c, d, y) {
  const base = positions.length / 3;
  positions.push(
    a.x, y, a.z,
    b.x, y, b.z,
    c.x, y, c.z,
    d.x, y, d.z
  );
  normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
  uvs.push(0, 0, 1, 0, 0, 1, 1, 1);

  const cross1 = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
  if (cross1 >= 0) indices.push(base, base + 1, base + 2);
  else indices.push(base, base + 2, base + 1);

  const cross2 = (d.z - b.z) * (c.x - b.x) - (d.x - b.x) * (c.z - b.z);
  if (cross2 >= 0) indices.push(base + 1, base + 3, base + 2);
  else indices.push(base + 1, base + 2, base + 3);
}

function createGeometryFromArrays(positions, normals, uvs, indices) {
  if (!indices.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  return g;
}

/**
 * Build a solid flat ribbon along a polyline in XZ at a given lateral offset and width.
 */
function buildOffsetRibbon(samples, lateralOffset, lineWidth, y, edgeNormals = null) {
  if (samples.length < 2) return null;
  const half = lineWidth * 0.5;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    const na = edgeNormals ? edgeNormals[i] : { nx: -a.tz, nz: a.tx, miterScale: 1, leftScale: 1, rightScale: 1 };
    const nb = edgeNormals ? edgeNormals[i + 1] : { nx: -b.tz, nz: b.tx, miterScale: 1, leftScale: 1, rightScale: 1 };

    const scaleA = lateralOffset >= 0 ? (na.rightScale ?? na.miterScale ?? 1) : (na.leftScale ?? na.miterScale ?? 1);
    const scaleB = lateralOffset >= 0 ? (nb.rightScale ?? nb.miterScale ?? 1) : (nb.leftScale ?? nb.miterScale ?? 1);
    const msA = Math.min(1.6, scaleA);
    const msB = Math.min(1.6, scaleB);
    const ax = a.x + na.nx * lateralOffset * msA;
    const az = a.z + na.nz * lateralOffset * msA;
    const bx = b.x + nb.nx * lateralOffset * msB;
    const bz = b.z + nb.nz * lateralOffset * msB;

    pushFlatQuad(
      positions,
      normals,
      uvs,
      indices,
      { x: ax - na.nx * half, z: az - na.nz * half },
      { x: ax + na.nx * half, z: az + na.nz * half },
      { x: bx - nb.nx * half, z: bz - nb.nz * half },
      { x: bx + nb.nx * half, z: bz + nb.nz * half },
      y
    );
  }
  return createGeometryFromArrays(positions, normals, uvs, indices);
}

/**
 * Build a dashed flat ribbon along a road span, respecting start/end clearance
 * so lane markings terminate cleanly before junctions.
 */
function buildDashedRibbon(samples, startDist, endDist, lateralOffset, lineWidth, dashLen, gapLen, y) {
  const spanLen = endDist - startDist;
  if (spanLen < 0.6) return null;

  const period = dashLen + gapLen;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  const half = lineWidth * 0.5;

  // Center the dash pattern cleanly inside the span for balanced ends.
  let d = startDist + Math.min(0.45, spanLen * 0.1);
  const limit = endDist - Math.min(0.45, spanLen * 0.1);

  while (d + 0.35 < limit) {
    const segEnd = Math.min(d + dashLen, limit);
    const p0 = evaluateSampleAtDistance(samples, d);
    const p1 = evaluateSampleAtDistance(samples, segEnd);
    if (p0 && p1) {
      const dx = p1.x - p0.x;
      const dz = p1.z - p0.z;
      const len = Math.hypot(dx, dz);
      if (len > 0.12) {
        const nx = -dz / len;
        const nz = dx / len;
        const ax = p0.x + nx * lateralOffset;
        const az = p0.z + nz * lateralOffset;
        const bx = p1.x + nx * lateralOffset;
        const bz = p1.z + nz * lateralOffset;
        pushFlatQuad(
          positions,
          normals,
          uvs,
          indices,
          { x: ax - nx * half, z: az - nz * half },
          { x: ax + nx * half, z: az + nz * half },
          { x: bx - nx * half, z: bz - nz * half },
          { x: bx + nx * half, z: bz + nz * half },
          y
        );
      }
    }
    d += period;
  }

  return createGeometryFromArrays(positions, normals, uvs, indices);
}

/**
 * Build a straight ribbon following an arbitrary XZ polyline (used for junction fillets).
 */
function buildPolylineRibbon(points, lineWidth, y) {
  if (points.length < 2) return null;
  const half = lineWidth * 0.5;
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) continue;
    const nx = -dz / len;
    const nz = dx / len;

    pushFlatQuad(
      positions,
      normals,
      uvs,
      indices,
      { x: a.x - nx * half, z: a.z - nz * half },
      { x: a.x + nx * half, z: a.z + nz * half },
      { x: b.x - nx * half, z: b.z - nz * half },
      { x: b.x + nx * half, z: b.z + nz * half },
      y
    );
  }
  return createGeometryFromArrays(positions, normals, uvs, indices);
}

/**
 * Slice a span's samples slightly inward from any end connected to a junction
 * so center/lane markings stop cleanly before stop lines and crosswalks.
 */
function trimSpanEndDist(span, startClearance, endClearance) {
  const s = span.start + startClearance;
  const e = span.end - endClearance;
  return e > s ? [s, e] : null;
}

function sliceLocalSamples(samples, startDist, endDist) {
  const out = [];
  const s = evaluateSampleAtDistance(samples, startDist);
  const e = evaluateSampleAtDistance(samples, endDist);
  if (!s || !e) return out;
  out.push(s);
  for (const pt of samples) {
    if (pt.dist > startDist + 1e-3 && pt.dist < endDist - 1e-3) {
      out.push(pt);
    }
  }
  out.push(e);
  return out;
}

function findEndpointClearance(flags, targetDist, eps = 0.08) {
  if (!flags) return 0;
  let best = 0;
  for (const entry of flags) {
    if (Math.abs(entry.dist - targetDist) <= eps) {
      best = Math.max(best, entry.clearance);
    }
  }
  return best;
}

/**
 * Generate markings and stud placement positions for a single road's un-trimmed spans.
 * Returns { edgeGeometry, centerGeometry, laneGeometry, studPositions }.
 */
export function generateRoadMarkings(road, spans, endpointJunctionFlags = []) {
  const spec =
    road.spec ||
    getRoadSpec(
      road.type,
      road.forwardLanes !== undefined || road.reverseLanes !== undefined || road.laneWidth !== undefined
        ? road
        : null
    );
  const cs = spec.crossSection;
  const halfWidth = cs.halfWidth;
  const edgeOffset = halfWidth * 0.88;

  const edgeGeoms = [];
  const centerGeoms = [];
  const laneGeoms = [];
  const studPositions = [];

  for (const span of spans) {
    if (span.samples.length < 2) continue;
    const { normals } = calculateRoadEdges(span.samples, spec.width);

    // 1. Continuous edge lines right along both outer shoulders of the span.
    for (const sign of [-1, 1]) {
      const g = buildOffsetRibbon(span.samples, edgeOffset * sign, spec.edgeLineWidth, MARKING_Y, normals);
      if (g) edgeGeoms.push(g);
    }

    // Determine clearance if this span end enters a true intersection (not open dead-end).
    const startClear = findEndpointClearance(endpointJunctionFlags, span.start);
    const endClear = findEndpointClearance(endpointJunctionFlags, span.end);

    const innerRange = trimSpanEndDist(span, startClear, endClear);
    if (innerRange) {
      const [isDist, ieDist] = innerRange;
      const innerSamples = sliceLocalSamples(span.samples, isDist, ieDist);

      // 2. Centerline separation markings placed at exact cross-section divider offset
      //    (omitted on one-way roads where centerDividerOffset is null).
      if (cs.centerDividerOffset !== null && spec.centerStyle !== 'none') {
        const cOff = cs.centerDividerOffset;
        if (spec.centerStyle === 'double-yellow') {
          for (const sign of [-1, 1]) {
            const g = buildOffsetRibbon(
              innerSamples,
              cOff + 0.14 * sign,
              spec.centerLineWidth,
              MARKING_Y,
              normals.length === innerSamples.length ? normals : null
            );
            if (g) centerGeoms.push(g);
          }
        } else if (spec.centerStyle === 'solid-yellow') {
          const g = buildOffsetRibbon(
            innerSamples,
            cOff,
            spec.centerLineWidth,
            MARKING_Y,
            normals.length === innerSamples.length ? normals : null
          );
          if (g) centerGeoms.push(g);
        } else {
          const g = buildDashedRibbon(
            span.samples,
            isDist,
            ieDist,
            cOff,
            spec.centerLineWidth,
            spec.dashLength,
            spec.dashGap,
            MARKING_Y
          );
          if (g) centerGeoms.push(g);
        }
      }

      // 3. Within-carriageway dashed white lane separators (supports 2+2, 3+2, 2+0, etc.).
      for (const divOff of cs.laneDividerOffsets) {
        const g = buildDashedRibbon(
          span.samples,
          isDist,
          ieDist,
          divOff,
          0.11,
          spec.dashLength,
          spec.dashGap,
          MARKING_Y
        );
        if (g) laneGeoms.push(g);
      }
    }

    // 4. Reflective road studs along the edges (skipping close to junctions).
    const spanLen = span.end - span.start;
    if (spanLen > spec.studSpacing * 0.9) {
      let d = span.start + Math.max(1.2, startClear);
      const limit = span.end - Math.max(1.2, endClear);
      while (d <= limit) {
        const s = evaluateSampleAtDistance(span.samples, d);
        if (s) {
          const nx = -s.tz;
          const nz = s.tx;
          studPositions.push(
            { x: s.x + nx * edgeOffset, z: s.z + nz * edgeOffset },
            { x: s.x - nx * edgeOffset, z: s.z - nz * edgeOffset }
          );
        }
        d += spec.studSpacing;
      }
    }
  }

  return {
    edgeGeometry: mergeBufferGeometriesSimple(edgeGeoms),
    centerGeometry: mergeBufferGeometriesSimple(centerGeoms),
    laneGeometry: mergeBufferGeometriesSimple(laneGeoms),
    studPositions,
  };
}

/**
 * Identify the side-street stem arm of a T-junction (the arm most perpendicular
 * to the two nearly collinear through-road arms).
 */
function findTJunctionStemArm(junction) {
  const arms = junction.arms;
  if (arms.length !== 3) return null;

  let bestThroughDot = 1;
  let stemIdx = 0;

  // The pair with the most negative dot product (~ -1) are the collinear through arms.
  for (let i = 0; i < 3; i++) {
    const a = arms[(i + 1) % 3];
    const b = arms[(i + 2) % 3];
    const dot = a.dx * b.dx + a.dz * b.dz;
    if (dot < bestThroughDot) {
      bestThroughDot = dot;
      stemIdx = i;
    }
  }
  return arms[stemIdx];
}

/**
 * Generate visual details for a junction:
 * - Curved white edge border markings hugging every curb fillet
 * - Solid stop lines on approaching right-hand lanes
 * - Zebra pedestrian crossings on avenue/street arms where space permits
 */
export function generateJunctionMarkings(junction, fillets) {
  const borderGeoms = [];
  const detailGeoms = [];

  // 1. Crisp curb border lines inset to meet each connected road's edge line flush.
  for (const fillet of fillets) {
    const pts = fillet.points;
    if (pts.length < 2) continue;
    const insetI = fillet.armI.halfWidth * 0.12;
    const insetJ = fillet.armJ.halfWidth * 0.12;
    const insetPts = [];
    for (let i = 0; i < pts.length; i++) {
      const t = i / (pts.length - 1);
      const inset = insetI + (insetJ - insetI) * t;
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      let nx = -dz / len;
      let nz = dx / len;
      // Point inward toward junction center.
      const toCenterX = junction.center.x - pts[i].x;
      const toCenterZ = junction.center.z - pts[i].z;
      if (nx * toCenterX + nz * toCenterZ < 0) {
        nx = -nx;
        nz = -nz;
      }
      insetPts.push({ x: pts[i].x + nx * inset, z: pts[i].z + nz * inset });
    }
    const avgLineW = Math.min(fillet.armI.spec.edgeLineWidth, fillet.armJ.spec.edgeLineWidth);
    const g = buildPolylineRibbon(insetPts, avgLineW, MARKING_Y);
    if (g) borderGeoms.push(g);
  }

  // Only add stop lines & crosswalks on true intersections (degree >= 3).
  if (junction.arms.length >= 3) {
    const stemArm = junction.type === 't-junction' ? findTJunctionStemArm(junction) : null;

    for (const arm of junction.arms) {
      if (!arm.mouthCenter || !arm.mouthDir) continue;
      const remainingLen = arm.maxAvailable - arm.setback;
      if (remainingLen < 2.2) continue;

      const isStopArm =
        junction.type === 'four-way' ||
        junction.type === 'multi-way' ||
        (junction.type === 't-junction' && arm === stemArm);

      const hasCrosswalk =
        arm.spec.hasCrosswalk &&
        isStopArm &&
        remainingLen >= CROSSWALK_DEPTH + STOP_LINE_OFFSET + 2.0;

      const { dx, dz } = arm.mouthDir; // points OUTWARD from junction center
      // Incoming traffic right-hand normal is nMinus = (dz, -dx).
      const mNx = dz;
      const mNz = -dx;

      const stopDist = hasCrosswalk ? CROSSWALK_DEPTH + CROSSWALK_GAP + STOP_LINE_OFFSET : STOP_LINE_OFFSET;
      const half = arm.halfWidth;

      // 2. Pedestrian zebra crossing stripes spanning across the mouth.
      if (hasCrosswalk) {
        const usableW = arm.width * 0.82;
        const stripeWidth = 0.34;
        const stripeStep = 0.68;
        const count = Math.max(3, Math.floor(usableW / stripeStep));
        const startLat = -((count - 1) * stripeStep) * 0.5;

        const positions = [];
        const normals = [];
        const uvs = [];
        const indices = [];

        const cwCenterDist = 0.32 + CROSSWALK_DEPTH * 0.5;
        const halfDepth = CROSSWALK_DEPTH * 0.5;
        const halfStripe = stripeWidth * 0.5;

        for (let i = 0; i < count; i++) {
          const lat = startLat + i * stripeStep;
          const cx = arm.mouthCenter.x + dx * cwCenterDist + mNx * lat;
          const cz = arm.mouthCenter.z + dz * cwCenterDist + mNz * lat;
          pushFlatQuad(
            positions,
            normals,
            uvs,
            indices,
            { x: cx - dx * halfDepth - mNx * halfStripe, z: cz - dz * halfDepth - mNz * halfStripe },
            { x: cx - dx * halfDepth + mNx * halfStripe, z: cz - dz * halfDepth + mNz * halfStripe },
            { x: cx + dx * halfDepth - mNx * halfStripe, z: cz + dz * halfDepth - mNz * halfStripe },
            { x: cx + dx * halfDepth + mNx * halfStripe, z: cz + dz * halfDepth + mNz * halfStripe },
            DETAIL_MARKING_Y
          );
        }
        const cwGeom = createGeometryFromArrays(positions, normals, uvs, indices);
        if (cwGeom) detailGeoms.push(cwGeom);
      }

      // 3. Solid white stop line across ONLY actual incoming lane(s) (skips outgoing-only one-way arms).
      const cs = arm.spec.crossSection;
      const hasIncomingLanes =
        arm.travelSign > 0 ? arm.spec.reverseLanes > 0 : arm.spec.forwardLanes > 0;
      if (isStopArm && hasIncomingLanes && remainingLen > stopDist + 0.8) {
        const lineHalfDepth = 0.17;
        const outerLat = half * 0.88;
        let innerLat;
        if (!cs || cs.isOneWay) {
          innerLat = -outerLat;
        } else {
          // Align inner end with the cross-section's shifted median/centerline.
          const dividerInIncomingFrame =
            arm.travelSign > 0 ? -cs.centerDividerOffset : cs.centerDividerOffset;
          innerLat = dividerInIncomingFrame + 0.14;
        }
        const sx = arm.mouthCenter.x + dx * stopDist;
        const sz = arm.mouthCenter.z + dz * stopDist;

        const positions = [];
        const normals = [];
        const uvs = [];
        const indices = [];

        pushFlatQuad(
          positions,
          normals,
          uvs,
          indices,
          { x: sx - dx * lineHalfDepth + mNx * innerLat, z: sz - dz * lineHalfDepth + mNz * innerLat },
          { x: sx - dx * lineHalfDepth + mNx * outerLat, z: sz - dz * lineHalfDepth + mNz * outerLat },
          { x: sx + dx * lineHalfDepth + mNx * innerLat, z: sz + dz * lineHalfDepth + mNz * innerLat },
          { x: sx + dx * lineHalfDepth + mNx * outerLat, z: sz + dz * lineHalfDepth + mNz * outerLat },
          DETAIL_MARKING_Y
        );
        const stopGeom = createGeometryFromArrays(positions, normals, uvs, indices);
        if (stopGeom) detailGeoms.push(stopGeom);
      }
    }
  }

  return {
    borderGeometry: mergeBufferGeometriesSimple(borderGeoms),
    detailGeometry: mergeBufferGeometriesSimple(detailGeoms),
  };
}

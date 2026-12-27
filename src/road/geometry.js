import * as THREE from 'three';
import {
  MAX_MITER_SCALE,
  MIN_POINT_SPACING,
  MIN_SPAN_LENGTH,
  ROAD_SKIRT_BOTTOM_Y,
  ROAD_TOP_Y,
  getRoadSpec,
} from './constants.js';

/**
 * Filter consecutive control points that are nearly identical so curves never
 * produce zero-length tangents or NaN normals.
 */
export function sanitizeControlPoints(points) {
  const clean = [];
  if (!Array.isArray(points)) return clean;
  for (const p of points) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
    const v = new THREE.Vector3(p.x, 0, p.z);
    if (!clean.length || clean[clean.length - 1].distanceTo(v) >= MIN_POINT_SPACING) {
      clean.push(v);
    }
  }
  return clean;
}

/**
 * Build a smooth centreline curve in XZ from control points.
 * Straight 2-point roads use an exact straight path to avoid spline artifacts.
 */
export function buildRoadCurve(points, curveMode = 'curve') {
  const clean = sanitizeControlPoints(points);
  if (clean.length < 2) return null;

  const elevated = clean.map((p) => new THREE.Vector3(p.x, 0, p.z));
  if (elevated.length === 2) {
    return new THREE.LineCurve3(elevated[0], elevated[1]);
  }
  if (curveMode === 'road') {
    const path = new THREE.CurvePath();
    for (let i = 0; i < elevated.length - 1; i++) {
      path.add(new THREE.LineCurve3(elevated[i], elevated[i + 1]));
    }
    return path;
  }
  return new THREE.CatmullRomCurve3(elevated, false, 'centripetal', 0.5);
}

/**
 * Uniformly sample a curve with extra resolution around higher curvature bends.
 * Returns { point, tangent, dist, u } entries sorted strictly by arc-length.
 */
export function sampleRoadPath(curve, length) {
  const baseSteps = Math.max(8, Math.ceil(length / 1.1));
  const samples = [];
  const added = new Map();

  function addSample(u) {
    const clampedU = Math.max(0, Math.min(1, u));
    const key = Math.round(clampedU * 1e6);
    if (added.has(key)) return;
    const p = curve.getPointAt(clampedU);
    const t = curve.getTangentAt(clampedU);
    const tx = t.x;
    const tz = t.z;
    const tLen = Math.hypot(tx, tz) || 1;
    const entry = {
      u: clampedU,
      dist: clampedU * length,
      x: p.x,
      z: p.z,
      tx: tx / tLen,
      tz: tz / tLen,
    };
    added.set(key, entry);
    samples.push(entry);
  }

  for (let i = 0; i <= baseSteps; i++) {
    addSample(i / baseSteps);
  }

  // Refine intervals where heading changes sharply so corners stay smooth.
  const refined = [];
  for (let i = 0; i < samples.length - 1; i++) {
    const a = samples[i];
    const b = samples[i + 1];
    const dot = Math.max(-1, Math.min(1, a.tx * b.tx + a.tz * b.tz));
    const angle = Math.acos(dot);
    if (angle > 0.14) {
      const extra = Math.min(6, Math.ceil(angle / 0.08));
      for (let k = 1; k < extra; k++) {
        refined.push(a.u + ((b.u - a.u) * k) / extra);
      }
    }
  }
  for (const u of refined) addSample(u);

  samples.sort((a, b) => a.dist - b.dist);

  // Drop nearly coincident samples that can cause zero-area faces.
  const deduped = [];
  for (const s of samples) {
    const prev = deduped[deduped.length - 1];
    if (!prev || Math.hypot(s.x - prev.x, s.z - prev.z) > 1e-3 || s.u === 1) {
      deduped.push(s);
    }
  }
  if (deduped.length < 2) {
    addSample(0);
    addSample(1);
    return samples;
  }
  return deduped;
}

/**
 * Evaluate exact position and unit XZ tangent on a sampled polyline at arc-length `dist`.
 */
export function evaluateSampleAtDistance(samples, dist) {
  if (!samples.length) return null;
  if (dist <= samples[0].dist) return { ...samples[0], dist: samples[0].dist };
  const last = samples[samples.length - 1];
  if (dist >= last.dist) return { ...last, dist: last.dist };

  let lo = 0;
  let hi = samples.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].dist <= dist) lo = mid;
    else hi = mid;
  }
  const a = samples[lo];
  const b = samples[hi];
  const span = b.dist - a.dist || 1;
  const alpha = (dist - a.dist) / span;

  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dLen = Math.hypot(dx, dz) || 1;
  return {
    u: a.u + (b.u - a.u) * alpha,
    dist,
    x: a.x + dx * alpha,
    z: a.z + dz * alpha,
    tx: dx / dLen,
    tz: dz / dLen,
  };
}

/**
 * Slice a road's full sample array to a sub-interval [startDist, endDist]
 * with exact interpolated start and end stations (so road ends match junction
 * mouths flush to floating-point precision).
 */
export function sliceSamples(samples, startDist, endDist) {
  if (endDist - startDist < MIN_SPAN_LENGTH || samples.length < 2) return [];
  const start = evaluateSampleAtDistance(samples, startDist);
  const end = evaluateSampleAtDistance(samples, endDist);
  const result = [start];

  for (const s of samples) {
    if (s.dist > startDist + 1e-3 && s.dist < endDist - 1e-3) {
      result.push({ ...s });
    }
  }
  result.push(end);

  // Align end tangents with the actual first/last segment so junction mouths
  // stay perpendicular to the entering road direction.
  if (result.length >= 2) {
    const s0 = result[0];
    const s1 = result[1];
    const l0 = Math.hypot(s1.x - s0.x, s1.z - s0.z);
    if (l0 > 1e-4) {
      s0.tx = (s1.x - s0.x) / l0;
      s0.tz = (s1.z - s0.z) / l0;
    }
    const e0 = result[result.length - 2];
    const e1 = result[result.length - 1];
    const le = Math.hypot(e1.x - e0.x, e1.z - e0.z);
    if (le > 1e-4) {
      e1.tx = (e1.x - e0.x) / le;
      e1.tz = (e1.z - e0.z) / le;
    }
  }
  return result;
}

/**
 * Calculate miter-clamped left/right perpendicular edge positions for a sampled path.
 * Right normal for tangent (tx, tz) in XZ is (-tz, tx).
 * Left normal is (tz, -tx).
 */
export function calculateRoadEdges(samples, width) {
  const halfWidth = width * 0.5;
  const count = samples.length;
  const left = new Array(count);
  const right = new Array(count);
  const normals = new Array(count);

  for (let i = 0; i < count; i++) {
    const curr = samples[i];
    let nx;
    let nz;
    let miterScale = 1;

    if (i === 0) {
      // Exact perpendicular at start so junctions connect seamlessly.
      nx = -curr.tz;
      nz = curr.tx;
    } else if (i === count - 1) {
      // Exact perpendicular at end so junctions connect seamlessly.
      nx = -curr.tz;
      nz = curr.tx;
    } else {
      const prev = samples[i - 1];
      const next = samples[i + 1];
      const d1x = curr.x - prev.x;
      const d1z = curr.z - prev.z;
      const l1 = Math.hypot(d1x, d1z) || 1;
      const t1x = d1x / l1;
      const t1z = d1z / l1;

      const d2x = next.x - curr.x;
      const d2z = next.z - curr.z;
      const l2 = Math.hypot(d2x, d2z) || 1;
      const t2x = d2x / l2;
      const t2z = d2z / l2;

      const n1x = -t1z;
      const n1z = t1x;
      const n2x = -t2z;
      const n2z = t2x;

      let mx = n1x + n2x;
      let mz = n1z + n2z;
      const mLen = Math.hypot(mx, mz);
      if (mLen < 1e-4) {
        nx = n1x;
        nz = n1z;
        miterScale = 1;
      } else {
        mx /= mLen;
        mz /= mLen;
        const dot = Math.max(0.2, mx * n1x + mz * n1z);
        miterScale = Math.min(MAX_MITER_SCALE, 1 / dot);
        nx = mx;
        nz = mz;
      }
    }

    // Prevent inner-side ribbon fold-over ONLY when the local radius of curvature
    // is smaller than the road half-width (keeps normal curves at exact full width).
    let rightScale = miterScale;
    let leftScale = miterScale;
    if (i > 0 && i < count - 1) {
      const prev = samples[i - 1];
      const next = samples[i + 1];
      const d1x = curr.x - prev.x;
      const d1z = curr.z - prev.z;
      const d2x = next.x - curr.x;
      const d2z = next.z - curr.z;
      const prevLen = Math.hypot(d1x, d1z);
      const nextLen = Math.hypot(d2x, d2z);
      const minAdj = Math.min(prevLen, nextLen);
      if (minAdj > 1e-4) {
        const sinTurn = (d1x * d2z - d1z * d2x) / (prevLen * nextLen);
        const cosTurn = (d1x * d2x + d1z * d2z) / (prevLen * nextLen);
        const absAngle = Math.abs(Math.atan2(sinTurn, cosTurn));
        if (absAngle > 0.02) {
          const halfTurnTan = Math.tan(Math.min(Math.PI * 0.45, absAngle * 0.5));
          const maxSafeOffset = (minAdj / halfTurnTan) * 0.88;
          const cap = Math.max(0.35, maxSafeOffset / halfWidth);
          if (sinTurn > 0) rightScale = Math.min(rightScale, cap);
          else leftScale = Math.min(leftScale, cap);
        }
      }
    }

    normals[i] = { nx, nz, miterScale, leftScale, rightScale };
    right[i] = {
      x: curr.x + nx * halfWidth * rightScale,
      z: curr.z + nz * halfWidth * rightScale,
    };
    left[i] = {
      x: curr.x - nx * halfWidth * leftScale,
      z: curr.z - nz * halfWidth * leftScale,
    };
  }

  return { left, right, normals };
}

/**
 * Subtract sorted [start, end] trim intervals from [0, totalLength],
 * returning the remaining visible road spans.
 */
export function computeVisibleSpans(totalLength, trimIntervals) {
  if (!trimIntervals || !trimIntervals.length) {
    return totalLength >= MIN_SPAN_LENGTH ? [{ start: 0, end: totalLength }] : [];
  }

  const clamped = trimIntervals
    .map(([s, e]) => [Math.max(0, s), Math.min(totalLength, e)])
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);

  const merged = [];
  for (const iv of clamped) {
    const prev = merged[merged.length - 1];
    if (!prev || iv[0] > prev[1]) merged.push([iv[0], iv[1]]);
    else prev[1] = Math.max(prev[1], iv[1]);
  }

  const spans = [];
  let cursor = 0;
  for (const [s, e] of merged) {
    if (s - cursor >= MIN_SPAN_LENGTH) {
      spans.push({ start: cursor, end: s });
    }
    cursor = Math.max(cursor, e);
  }
  if (totalLength - cursor >= MIN_SPAN_LENGTH) {
    spans.push({ start: cursor, end: totalLength });
  }
  return spans;
}

/**
 * Append a quad with guaranteed upward/outward winding on both triangles
 * so embankment slopes never render dark/inverted from above.
 */
function pushQuad(positions, uvs, indices, a, b, c, d, ua, ub, uc, ud) {
  const base = positions.length / 3;
  positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z);
  uvs.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1], ud[0], ud[1]);

  const cross1 = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
  if (cross1 >= 0) indices.push(base, base + 1, base + 2);
  else indices.push(base, base + 2, base + 1);

  const cross2 = (d.z - b.z) * (c.x - b.x) - (d.x - b.x) * (c.z - b.z);
  if (cross2 >= 0) indices.push(base + 1, base + 3, base + 2);
  else indices.push(base + 1, base + 2, base + 3);
}

/**
 * Validate minimum turning radius / maximum curvature for a candidate road path.
 * Smooth valid curves pass unaffected; extreme sharp bends or hairpins are rejected
 * with diagnostic details so invalid geometry never enters the network.
 */
export function validateRoadCurve(points, type = 'street', curveMode = 'curve', overrides = null) {
  const spec = getRoadSpec(type, overrides);
  const requiredRadius = spec.minTurnRadius ?? Math.max(4.0, spec.width * 1.4);
  const clean = sanitizeControlPoints(points);
  if (clean.length < 2) {
    return { valid: true, minRadius: Infinity, requiredRadius, worstPoint: null, reason: null };
  }
  if (clean.length === 2) {
    return { valid: true, minRadius: Infinity, requiredRadius, worstPoint: null, reason: null };
  }

  // Check sharp polyline corners directly first.
  if (curveMode === 'road') {
    for (let i = 1; i < clean.length - 1; i++) {
      const a = clean[i - 1];
      const b = clean[i];
      const c = clean[i + 1];
      const v1x = b.x - a.x;
      const v1z = b.z - a.z;
      const v2x = c.x - b.x;
      const v2z = c.z - b.z;
      const l1 = Math.hypot(v1x, v1z);
      const l2 = Math.hypot(v2x, v2z);
      if (l1 < 1e-4 || l2 < 1e-4) continue;
      const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1z * v2z) / (l1 * l2)));
      const turnAngle = Math.acos(cos);
      // Reject acute switchbacks/V-bends tighter than category limits.
      const maxAngle =
        spec.category === 'highway'
          ? 1.15
          : spec.category === 'arterial' || spec.category === 'collector'
            ? 1.55
            : 1.85;
      if (turnAngle > maxAngle) {
        return {
          valid: false,
          minRadius: Math.max(0.1, Math.min(l1, l2) / Math.max(0.1, turnAngle)),
          requiredRadius,
          worstPoint: { x: b.x, z: b.z },
          reason: `${spec.label} bend too sharp (${Math.round((turnAngle * 180) / Math.PI)}°). Use a wider curve.`,
        };
      }
    }
  }

  const curve = buildRoadCurve(clean, curveMode);
  if (!curve) {
    return { valid: false, minRadius: 0, requiredRadius, worstPoint: null, reason: 'Invalid road path.' };
  }
  const length = curve.getLength();
  if (length < 0.5) {
    return { valid: false, minRadius: 0, requiredRadius, worstPoint: null, reason: 'Road is too short.' };
  }

  const samples = sampleRoadPath(curve, length);
  let minRadius = Infinity;
  let worstPoint = null;

  for (let i = 1; i < samples.length - 1; i++) {
    const prev = samples[i - 1];
    const curr = samples[i];
    const next = samples[i + 1];
    const d1x = curr.x - prev.x;
    const d1z = curr.z - prev.z;
    const d2x = next.x - curr.x;
    const d2z = next.z - curr.z;
    const l1 = Math.hypot(d1x, d1z);
    const l2 = Math.hypot(d2x, d2z);
    if (l1 < 0.05 || l2 < 0.05) continue;

    const cos = Math.max(-1, Math.min(1, (d1x * d2x + d1z * d2z) / (l1 * l2)));
    const angle = Math.acos(cos);
    if (angle < 0.015) continue;

    const ds = (l1 + l2) * 0.5;
    const radius = ds / angle;
    if (radius < minRadius) {
      minRadius = radius;
      worstPoint = { x: curr.x, z: curr.z };
    }
  }

  if (curveMode === 'curve' && minRadius < requiredRadius) {
    return {
      valid: false,
      minRadius,
      requiredRadius,
      worstPoint,
      reason: `Turn too tight for ${spec.label} (radius ${minRadius.toFixed(1)}m < min ${requiredRadius.toFixed(1)}m).`,
    };
  }

  return { valid: true, minRadius, requiredRadius, worstPoint: null, reason: null };
}

/**
 * Build flat top-deck BufferGeometry and grounded embankment skirt geometry for a
 * single sliced road span. Top deck faces strictly +Y for consistent lighting.
 * Open-end caps are emitted ONLY at unconnected road ends (never across junction mouths).
 */
export function buildSpanGeometry(spanSamples, spec, options = {}) {
  const capStart = options.capStart !== false;
  const capEnd = options.capEnd !== false;
  const { left, right } = calculateRoadEdges(spanSamples, spec.width);
  const { left: shLeft, right: shRight } = calculateRoadEdges(
    spanSamples,
    spec.width + spec.shoulderExtra * 2
  );

  const deckPositions = [];
  const deckNormals = [];
  const deckUVs = [];
  const deckIndices = [];

  for (let i = 0; i < spanSamples.length; i++) {
    const vCoord = spanSamples[i].dist / spec.width;
    deckPositions.push(
      left[i].x,
      ROAD_TOP_Y,
      left[i].z,
      right[i].x,
      ROAD_TOP_Y,
      right[i].z
    );
    deckNormals.push(0, 1, 0, 0, 1, 0);
    deckUVs.push(0, vCoord, 1, vCoord);
  }

  // Build indices after all vertex positions exist, checking each triangle's
  // winding individually so even extreme hairpin curves face strictly +Y.
  const pushUpwardTri = (i0, i1, i2) => {
    const ax = deckPositions[i0 * 3];
    const az = deckPositions[i0 * 3 + 2];
    const bx = deckPositions[i1 * 3];
    const bz = deckPositions[i1 * 3 + 2];
    const cx = deckPositions[i2 * 3];
    const cz = deckPositions[i2 * 3 + 2];
    const crossY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    if (crossY >= 0) {
      deckIndices.push(i0, i1, i2);
    } else {
      deckIndices.push(i0, i2, i1);
    }
  };

  for (let i = 0; i < spanSamples.length - 1; i++) {
    const k = i * 2;
    pushUpwardTri(k, k + 1, k + 2);
    pushUpwardTri(k + 1, k + 3, k + 2);
  }

  const deckGeometry = new THREE.BufferGeometry();
  deckGeometry.setAttribute('position', new THREE.Float32BufferAttribute(deckPositions, 3));
  deckGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(deckNormals, 3));
  deckGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(deckUVs, 2));
  deckGeometry.setIndex(deckIndices);

  // Side embankment skirts dipping cleanly into terrain (no floating ribbon edges).
  const skirtPositions = [];
  const skirtUVs = [];
  const skirtIndices = [];

  for (let i = 0; i < spanSamples.length - 1; i++) {
    const v0 = spanSamples[i].dist / spec.width;
    const v1 = spanSamples[i + 1].dist / spec.width;

    // Left slope
    pushQuad(
      skirtPositions,
      skirtUVs,
      skirtIndices,
      { x: left[i].x, y: ROAD_TOP_Y - 0.002, z: left[i].z },
      { x: shLeft[i].x, y: ROAD_SKIRT_BOTTOM_Y, z: shLeft[i].z },
      { x: left[i + 1].x, y: ROAD_TOP_Y - 0.002, z: left[i + 1].z },
      { x: shLeft[i + 1].x, y: ROAD_SKIRT_BOTTOM_Y, z: shLeft[i + 1].z },
      [0, v0],
      [1, v0],
      [0, v1],
      [1, v1]
    );

    // Right slope
    pushQuad(
      skirtPositions,
      skirtUVs,
      skirtIndices,
      { x: right[i].x, y: ROAD_TOP_Y - 0.002, z: right[i].z },
      { x: right[i + 1].x, y: ROAD_TOP_Y - 0.002, z: right[i + 1].z },
      { x: shRight[i].x, y: ROAD_SKIRT_BOTTOM_Y, z: shRight[i].z },
      { x: shRight[i + 1].x, y: ROAD_SKIRT_BOTTOM_Y, z: shRight[i + 1].z },
      [0, v0],
      [0, v1],
      [1, v0],
      [1, v1]
    );
  }

  // End caps ONLY at open dead-end road ends (never obstructing connected junction mouths).
  const capEnds = [];
  if (capStart) capEnds.push(0);
  if (capEnd) capEnds.push(spanSamples.length - 1);
  for (const endIdx of capEnds) {
    const capPos = skirtPositions.length / 3;
    const l = left[endIdx];
    const r = right[endIdx];
    const sl = shLeft[endIdx];
    const sr = shRight[endIdx];
    skirtPositions.push(
      l.x,
      ROAD_TOP_Y - 0.002,
      l.z,
      r.x,
      ROAD_TOP_Y - 0.002,
      r.z,
      sl.x,
      ROAD_SKIRT_BOTTOM_Y,
      sl.z,
      sr.x,
      ROAD_SKIRT_BOTTOM_Y,
      sr.z
    );
    skirtUVs.push(0, 0, 1, 0, 0, 1, 1, 1);
    const crossY = (r.z - l.z) * (sl.x - l.x) - (r.x - l.x) * (sl.z - l.z);
    if (crossY >= 0) {
      skirtIndices.push(capPos, capPos + 1, capPos + 2, capPos + 1, capPos + 3, capPos + 2);
    } else {
      skirtIndices.push(capPos, capPos + 2, capPos + 1, capPos + 1, capPos + 2, capPos + 3);
    }
  }

  const skirtGeometry = new THREE.BufferGeometry();
  skirtGeometry.setAttribute('position', new THREE.Float32BufferAttribute(skirtPositions, 3));
  skirtGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(skirtUVs, 2));
  skirtGeometry.setIndex(skirtIndices);
  skirtGeometry.computeVertexNormals();

  return { deckGeometry, skirtGeometry, left, right };
}

/**
 * Merge multiple non-empty indexed BufferGeometries that share position/normal/uv layout.
 */
export function mergeBufferGeometriesSimple(geometries) {
  const valid = [];
  for (const g of geometries) {
    if (g && g.attributes.position && g.attributes.position.count > 0) {
      valid.push(g);
    } else if (g && typeof g.dispose === 'function') {
      g.dispose();
    }
  }
  if (!valid.length) return null;
  if (valid.length === 1) return valid[0];

  let totalVerts = 0;
  let totalIdx = 0;
  const hasUV = valid.every((g) => Boolean(g.attributes.uv));
  const hasNormal = valid.every((g) => Boolean(g.attributes.normal));

  for (const g of valid) {
    totalVerts += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = hasNormal ? new Float32Array(totalVerts * 3) : null;
  const uvs = hasUV ? new Float32Array(totalVerts * 2) : null;
  const indices = new Uint32Array(totalIdx);

  let vertOffset = 0;
  let idxOffset = 0;

  for (const g of valid) {
    const pos = g.attributes.position.array;
    positions.set(pos, vertOffset * 3);
    if (normals) normals.set(g.attributes.normal.array, vertOffset * 3);
    if (uvs) uvs.set(g.attributes.uv.array, vertOffset * 2);

    if (g.index) {
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i++) {
        indices[idxOffset + i] = idx[i] + vertOffset;
      }
      idxOffset += idx.length;
    } else {
      const count = g.attributes.position.count;
      for (let i = 0; i < count; i++) {
        indices[idxOffset + i] = i + vertOffset;
      }
      idxOffset += count;
    }

    vertOffset += g.attributes.position.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  if (normals) merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (uvs) merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  if (!normals) merged.computeVertexNormals();
  return merged;
}

/**
 * High-level road geometry builder.
 * Computes un-trimmed spans around junctions, builds seamless deck + skirt meshes,
 * omits end caps wherever a span connects into a junction mouth, and returns span
 * sample slices for markings and vehicles.
 */
export function buildRoadGeometry(road, trimIntervals = [], junctionMouthDists = []) {
  const spec = road.spec || getRoadSpec(road.type, road.forwardLanes !== undefined || road.reverseLanes !== undefined || road.laneWidth !== undefined ? road : null);
  const spanIntervals = computeVisibleSpans(road.length, trimIntervals);
  const spanData = [];
  const deckGeoms = [];
  const skirtGeoms = [];

  const isAtJunction = (dist) =>
    junctionMouthDists.some((jd) => Math.abs(jd - dist) <= 0.15);

  for (const iv of spanIntervals) {
    const samples = sliceSamples(road.samples, iv.start, iv.end);
    if (samples.length < 2) continue;
    const built = buildSpanGeometry(samples, spec, {
      capStart: !isAtJunction(iv.start),
      capEnd: !isAtJunction(iv.end),
    });
    deckGeoms.push(built.deckGeometry);
    skirtGeoms.push(built.skirtGeometry);
    spanData.push({
      start: iv.start,
      end: iv.end,
      samples,
      left: built.left,
      right: built.right,
    });
  }

  return {
    deckGeometry: mergeBufferGeometriesSimple(deckGeoms),
    skirtGeometry: mergeBufferGeometriesSimple(skirtGeoms),
    spans: spanData,
  };
}

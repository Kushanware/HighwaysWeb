import {
  ENDPOINT_SNAP_BONUS,
  JUNCTION_MIN_SETBACK_PAD,
  SNAP_TOLERANCE,
  getRoadSpec,
} from './constants.js';
import { evaluateSampleAtDistance } from './geometry.js';

function cross2D(ax, az, bx, bz) {
  return ax * bz - az * bx;
}

function normalizeAnglePos(angle) {
  let a = angle % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a;
}

/**
 * Closest point projection from point P(x, z) onto segment A->B in XZ.
 */
export function closestPointOnSegmentXZ(px, pz, ax, az, bx, bz) {
  const abx = bx - ax;
  const abz = bz - az;
  const abLenSq = abx * abx + abz * abz;
  if (abLenSq < 1e-8) {
    return { x: ax, z: az, t: 0, dist: Math.hypot(px - ax, pz - az) };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / abLenSq));
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return { x: cx, z: cz, t, dist: Math.hypot(px - cx, pz - cz) };
}

/**
 * Robust XZ-plane line segment intersection.
 * Returns { x, z, u, v } when segments strictly cross or touch within tolerance.
 */
export function segmentIntersectXZ(a1, a2, b1, b2, eps = 1e-6) {
  const rx = a2.x - a1.x;
  const rz = a2.z - a1.z;
  const sx = b2.x - b1.x;
  const sz = b2.z - b1.z;
  const denom = cross2D(rx, rz, sx, sz);

  if (Math.abs(denom) < eps) return null;

  const qpx = b1.x - a1.x;
  const qpz = b1.z - a1.z;
  const u = cross2D(qpx, qpz, sx, sz) / denom;
  const v = cross2D(qpx, qpz, rx, rz) / denom;

  if (u >= -1e-4 && u <= 1 + 1e-4 && v >= -1e-4 && v <= 1 + 1e-4) {
    const cu = Math.max(0, Math.min(1, u));
    const cv = Math.max(0, Math.min(1, v));
    return {
      x: a1.x + rx * cu,
      z: a1.z + rz * cu,
      u: cu,
      v: cv,
    };
  }
  return null;
}

/**
 * Compute zoom-adjusted snapping tolerance so snapping feels consistent whether
 * zoomed close to a junction or viewing the whole map from high altitude.
 */
export function getZoomAwareSnapTolerance(cameraDistance) {
  if (!Number.isFinite(cameraDistance) || cameraDistance <= 0) return SNAP_TOLERANCE;
  return Math.max(1.8, Math.min(4.2, cameraDistance * 0.052));
}

/**
 * Snap a world XZ point to nearby road endpoints or mid-road centrelines.
 * Deterministic tie-breaking prefers exact closest point, with a modest bonus
 * for endpoints so corners lock cleanly without stealing from much closer roads.
 */
export function snapPointToRoad(point, roads, options = {}) {
  const tolerance = options.tolerance ?? SNAP_TOLERANCE;
  const excludeRoadId = options.excludeRoadId ?? null;

  if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.z)) {
    return {
      snapped: false,
      point: { x: 0, z: 0 },
      type: null,
      roadId: null,
      roadDist: 0,
      dist: Infinity,
      score: Infinity,
    };
  }

  let best = {
    snapped: false,
    point: { x: point.x, z: point.z },
    type: null,
    roadId: null,
    roadDist: 0,
    dist: Infinity,
    score: Infinity,
  };

  if (tolerance <= 0) return best;

  const consider = (candidate) => {
    if (
      candidate.score < best.score - 1e-6 ||
      (Math.abs(candidate.score - best.score) <= 1e-6 && candidate.dist < best.dist)
    ) {
      best = candidate;
    }
  };

  for (const road of roads) {
    if (road.id === excludeRoadId || !road.samples || road.samples.length < 2) continue;

    // 1. Check endpoints (modest priority bonus for clean corner locks).
    const start = road.samples[0];
    const end = road.samples[road.samples.length - 1];
    for (const [sample, isEnd] of [
      [start, false],
      [end, true],
    ]) {
      const dist = Math.hypot(point.x - sample.x, point.z - sample.z);
      if (dist <= tolerance) {
        consider({
          snapped: true,
          point: { x: sample.x, z: sample.z },
          type: 'endpoint',
          roadId: road.id,
          roadDist: isEnd ? road.length : 0,
          dist,
          score: Math.max(0, dist - ENDPOINT_SNAP_BONUS),
        });
      }
    }

    // 2. Check closest point along sampled centreline segments (mid-road T-junctions).
    for (let i = 0; i < road.samples.length - 1; i++) {
      const a = road.samples[i];
      const b = road.samples[i + 1];
      const proj = closestPointOnSegmentXZ(point.x, point.z, a.x, a.z, b.x, b.z);
      if (proj.dist <= tolerance) {
        const roadDist = a.dist + (b.dist - a.dist) * proj.t;
        const nearEnd = roadDist <= 0.75 || road.length - roadDist <= 0.75;
        consider({
          snapped: true,
          point: { x: proj.x, z: proj.z },
          type: nearEnd ? 'endpoint' : 'midroad',
          roadId: road.id,
          roadDist,
          dist: proj.dist,
          score: nearEnd ? Math.max(0, proj.dist - ENDPOINT_SNAP_BONUS) : proj.dist,
        });
      }
    }
  }

  return best;
}

function resolveSpec(road) {
  if (road.spec) return road.spec;
  const hasOverrides =
    road.forwardLanes !== undefined ||
    road.reverseLanes !== undefined ||
    road.laneWidth !== undefined;
  return getRoadSpec(road.type, hasOverrides ? road : null);
}

/**
 * Snap a candidate segment endpoint to clean architectural angles (e.g. 15°/45°/90°)
 * relative to the previous control point when no road snap is active.
 */
export function snapAngleGuide(prevPoint, cursorPoint, options = {}) {
  const stepDeg = options.stepDeg ?? 15;
  const toleranceDeg = options.toleranceDeg ?? 4;
  if (!prevPoint || !cursorPoint) {
    return { snapped: false, point: cursorPoint ? { x: cursorPoint.x, z: cursorPoint.z } : { x: 0, z: 0 }, angleDeg: null };
  }
  const dx = cursorPoint.x - prevPoint.x;
  const dz = cursorPoint.z - prevPoint.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.75) {
    return { snapped: false, point: { x: cursorPoint.x, z: cursorPoint.z }, angleDeg: null };
  }
  const rawDeg = (Math.atan2(dz, dx) * 180) / Math.PI;
  const snappedDeg = Math.round(rawDeg / stepDeg) * stepDeg;
  const diff = Math.abs(rawDeg - snappedDeg);
  if (diff <= toleranceDeg) {
    const rad = (snappedDeg * Math.PI) / 180;
    const normalizedDeg = ((snappedDeg % 360) + 360) % 360;
    return {
      snapped: true,
      point: {
        x: prevPoint.x + Math.cos(rad) * dist,
        z: prevPoint.z + Math.sin(rad) * dist,
      },
      angleDeg: normalizedDeg,
    };
  }
  return { snapped: false, point: { x: cursorPoint.x, z: cursorPoint.z }, angleDeg: null };
}

/**
 * Compute an axis-aligned XZ bounding box for fast broad-phase intersection filtering.
 */
function getRoadBounds(road, pad = 0) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const s of road.samples) {
    if (s.x < minX) minX = s.x;
    if (s.x > maxX) maxX = s.x;
    if (s.z < minZ) minZ = s.z;
    if (s.z > maxZ) maxZ = s.z;
  }
  return { minX: minX - pad, maxX: maxX + pad, minZ: minZ - pad, maxZ: maxZ + pad };
}

function boundsOverlap(a, b) {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minZ <= b.maxZ && a.maxZ >= b.minZ;
}

/**
 * Collect raw crossing and contact events between all road pairs (plus self-crossings).
 */
function collectRawHits(roads) {
  const rawHits = [];
  const bounds = roads.map((r) => getRoadBounds(r, resolveSpec(r).width));

  // Pairwise road intersections & endpoint-to-road contacts.
  for (let i = 0; i < roads.length; i++) {
    const roadA = roads[i];
    const specA = resolveSpec(roadA);

    for (let j = i + 1; j < roads.length; j++) {
      const roadB = roads[j];
      const specB = resolveSpec(roadB);
      if (!boundsOverlap(bounds[i], bounds[j])) continue;

      const pairHits = [];

      // 1. Exact XZ segment crossings.
      for (let sa = 0; sa < roadA.samples.length - 1; sa++) {
        const a1 = roadA.samples[sa];
        const a2 = roadA.samples[sa + 1];
        for (let sb = 0; sb < roadB.samples.length - 1; sb++) {
          const b1 = roadB.samples[sb];
          const b2 = roadB.samples[sb + 1];
          const hit = segmentIntersectXZ(a1, a2, b1, b2);
          if (!hit) continue;
          const distA = a1.dist + (a2.dist - a1.dist) * hit.u;
          const distB = b1.dist + (b2.dist - b1.dist) * hit.v;
          pairHits.push({
            x: hit.x,
            z: hit.z,
            kind: 'crossing',
            priority: 2,
            refs: [
              { roadId: roadA.id, roadDist: distA },
              { roadId: roadB.id, roadDist: distB },
            ],
            mergeRadius: Math.max(specA.width, specB.width) * 0.65,
          });
        }
      }

      // 2. Endpoint-to-centreline contacts (catches T-junctions & L-corners even if
      //    an endpoint stops a hair short of crossing).
      const contactTol = Math.max(0.9, Math.min(specA.width, specB.width) * 0.42);
      const checkEndpointAgainst = (endRoad, endDist, endSample, otherRoad) => {
        // Avoid duplicating an exact crossing already found right here.
        let best = null;
        for (let s = 0; s < otherRoad.samples.length - 1; s++) {
          const o1 = otherRoad.samples[s];
          const o2 = otherRoad.samples[s + 1];
          const proj = closestPointOnSegmentXZ(endSample.x, endSample.z, o1.x, o1.z, o2.x, o2.z);
          if (proj.dist <= contactTol && (!best || proj.dist < best.dist)) {
            best = {
              x: proj.x,
              z: proj.z,
              dist: proj.dist,
              otherDist: o1.dist + (o2.dist - o1.dist) * proj.t,
            };
          }
        }
        if (best) {
          pairHits.push({
            x: best.x,
            z: best.z,
            kind: 'contact',
            priority: 1,
            refs: [
              { roadId: endRoad.id, roadDist: endDist },
              { roadId: otherRoad.id, roadDist: best.otherDist },
            ],
            mergeRadius: Math.max(specA.width, specB.width) * 0.65,
          });
        }
      };

      checkEndpointAgainst(roadA, 0, roadA.samples[0], roadB);
      checkEndpointAgainst(roadA, roadA.length, roadA.samples[roadA.samples.length - 1], roadB);
      checkEndpointAgainst(roadB, 0, roadB.samples[0], roadA);
      checkEndpointAgainst(roadB, roadB.length, roadB.samples[roadB.samples.length - 1], roadA);

      for (const h of pairHits) rawHits.push(h);
    }

    // 3. Self-intersections for looping curved roads.
    const minSelfArcGap = Math.max(specA.width * 2.4, 8);
    for (let sa = 0; sa < roadA.samples.length - 1; sa++) {
      const a1 = roadA.samples[sa];
      const a2 = roadA.samples[sa + 1];
      for (let sb = sa + 2; sb < roadA.samples.length - 1; sb++) {
        const b1 = roadA.samples[sb];
        const b2 = roadA.samples[sb + 1];
        if (b1.dist - a2.dist < minSelfArcGap) continue;
        const hit = segmentIntersectXZ(a1, a2, b1, b2);
        if (!hit) continue;
        const distA = a1.dist + (a2.dist - a1.dist) * hit.u;
        const distB = b1.dist + (b2.dist - b1.dist) * hit.v;
        rawHits.push({
          x: hit.x,
          z: hit.z,
          kind: 'crossing',
          priority: 2,
          refs: [
            { roadId: roadA.id, roadDist: distA },
            { roadId: roadA.id, roadDist: distB },
          ],
          mergeRadius: specA.width * 0.65,
        });
      }
    }
  }

  return rawHits;
}

/**
 * Merge nearby raw hits into unique junction clusters so multiple segments
 * crossing near one point never generate duplicate overlapping junctions.
 */
function clusterHits(rawHits) {
  const clusters = [];

  // Process exact crossings first so cluster centers anchor accurately on them.
  const ordered = [...rawHits].sort((a, b) => b.priority - a.priority);

  for (const hit of ordered) {
    let target = null;
    let bestDist = Infinity;

    for (const cluster of clusters) {
      const d = Math.hypot(hit.x - cluster.x, hit.z - cluster.z);
      const radius = Math.max(hit.mergeRadius, cluster.mergeRadius);
      if (d <= radius && d < bestDist) {
        bestDist = d;
        target = cluster;
      }
    }

    if (!target) {
      target = {
        x: hit.x,
        z: hit.z,
        weight: hit.priority,
        mergeRadius: hit.mergeRadius,
        hits: [hit],
      };
      clusters.push(target);
    } else {
      const wNew = hit.priority;
      target.x = (target.x * target.weight + hit.x * wNew) / (target.weight + wNew);
      target.z = (target.z * target.weight + hit.z * wNew) / (target.weight + wNew);
      target.weight += wNew;
      target.mergeRadius = Math.max(target.mergeRadius, hit.mergeRadius);
      target.hits.push(hit);
    }
  }

  return clusters;
}

/**
 * Compute outgoing arms for a junction cluster from unique (roadId, hitDist) entries.
 * A mid-road pass-through produces two outgoing arms (+tangent and -tangent);
 * an endpoint hit produces one outgoing arm pointing back along the road.
 */
function buildJunctionArms(cluster, roadMap) {
  // Group hit distances by roadId and deduplicate closely spaced samples on the same road.
  const roadHits = new Map();
  for (const h of cluster.hits) {
    for (const ref of h.refs) {
      if (!roadHits.has(ref.roadId)) roadHits.set(ref.roadId, []);
      roadHits.get(ref.roadId).push(ref.roadDist);
    }
  }

  const arms = [];
  const touchMeta = [];

  for (const [roadId, dists] of roadHits.entries()) {
    const road = roadMap.get(roadId);
    if (!road) continue;
    const spec = resolveSpec(road);
    const dedupRadius = Math.max(spec.width * 1.0, 2.2);

    dists.sort((a, b) => a - b);
    const grouped = [];
    for (const d of dists) {
      const prev = grouped[grouped.length - 1];
      if (!prev || d - prev.sum / prev.count > dedupRadius) {
        grouped.push({ sum: d, count: 1 });
      } else {
        prev.sum += d;
        prev.count += 1;
      }
    }

    const endSnapThreshold = Math.max(1.2, spec.width * 0.45);
    for (const g of grouped) {
      const hitDist = Math.max(0, Math.min(road.length, g.sum / g.count));
      const atStart = hitDist <= endSnapThreshold;
      const atEnd = road.length - hitDist <= endSnapThreshold;
      const sample = evaluateSampleAtDistance(road.samples, hitDist);
      if (!sample) continue;

      const touch = {
        roadId,
        hitDist,
        atStart,
        atEnd,
        width: spec.width,
        type: road.type,
      };
      touchMeta.push(touch);

      // Measure outgoing direction using a short lookahead along the curve so
      // curved roads enter junctions along their true approach vector.
      const lookahead = Math.max(1.8, spec.width * 0.7);

      if (!atEnd) {
        const ahead = evaluateSampleAtDistance(road.samples, Math.min(road.length, hitDist + lookahead));
        const dx = ahead.x - cluster.x;
        const dz = ahead.z - cluster.z;
        const len = Math.hypot(dx, dz) || 1;
        arms.push({
          id: `${roadId}@${hitDist.toFixed(2)}+`,
          roadId,
          roadType: road.type,
          spec,
          width: spec.width,
          halfWidth: spec.width * 0.5,
          hitDist,
          travelSign: +1, // +1 means leaving junction increases road arc-length
          dx: dx / len,
          dz: dz / len,
          angle: Math.atan2(dz / len, dx / len),
          isEndpointArm: atStart,
          maxAvailable: Math.max(0, road.length - hitDist),
          setback: 0,
        });
      }

      if (!atStart) {
        const behind = evaluateSampleAtDistance(road.samples, Math.max(0, hitDist - lookahead));
        const dx = behind.x - cluster.x;
        const dz = behind.z - cluster.z;
        const len = Math.hypot(dx, dz) || 1;
        arms.push({
          id: `${roadId}@${hitDist.toFixed(2)}-`,
          roadId,
          roadType: road.type,
          spec,
          width: spec.width,
          halfWidth: spec.width * 0.5,
          hitDist,
          travelSign: -1, // -1 means leaving junction decreases road arc-length
          dx: dx / len,
          dz: dz / len,
          angle: Math.atan2(dz / len, dx / len),
          isEndpointArm: atEnd,
          maxAvailable: Math.max(0, hitDist),
          setback: 0,
        });
      }
    }
  }

  arms.sort((a, b) => a.angle - b.angle);
  return { arms, touchMeta };
}

/**
 * Filter exact curb-line corner intersections between adjacent sorted arms
 * and compute clean setback distances so road decks meet junction mouths flush.
 */
function computeArmSetbacks(junction) {
  const { center, arms } = junction;
  const n = arms.length;
  if (n < 2) return;

  const maxWidth = arms.reduce((m, a) => Math.max(m, a.width), 0);
  const corners = [];

  // Initialize minimum setbacks so even straight/collinear edges have clean clearance.
  for (const arm of arms) {
    let maxOtherHalf = 0;
    for (const other of arms) {
      if (other !== arm) maxOtherHalf = Math.max(maxOtherHalf, other.halfWidth);
    }
    const baseMin = Math.max(arm.halfWidth * 0.45, maxOtherHalf * 0.55) + JUNCTION_MIN_SETBACK_PAD;
    arm.minSetback = baseMin;
    arm.setback = baseMin;
  }

  // Compute curb-to-curb intersection between each arm's +side edge and the next arm's -side edge.
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const armI = arms[i];
    const armJ = arms[j];
    const sweep = normalizeAnglePos(armJ.angle - armI.angle);

    // Outgoing unit directions and side normals matching XZ counter-clockwise order:
    // nPlus faces increasing angle (toward armJ); nMinus faces decreasing angle (toward armI).
    const pNx = -armI.dz;
    const pNz = armI.dx;
    const mNx = armJ.dz;
    const mNz = -armJ.dx;

    const p0x = center.x + pNx * armI.halfWidth;
    const p0z = center.z + pNz * armI.halfWidth;
    const q0x = center.x + mNx * armJ.halfWidth;
    const q0z = center.z + mNz * armJ.halfWidth;

    const denom = cross2D(armI.dx, armI.dz, armJ.dx, armJ.dz);

    let corner = null;
    if (sweep > 0.18 && sweep < Math.PI - 0.12 && Math.abs(denom) > 0.08) {
      const delX = q0x - p0x;
      const delZ = q0z - p0z;
      const s = cross2D(delX, delZ, armJ.dx, armJ.dz) / denom;
      const t = cross2D(delX, delZ, armI.dx, armI.dz) / denom;

      const cap = maxWidth * 2.5;
      const sClamped = Math.max(0, Math.min(cap, s));
      const tClamped = Math.max(0, Math.min(cap, t));

      corner = {
        x: p0x + armI.dx * sClamped,
        z: p0z + armI.dz * sClamped,
        sweep,
        isCurved: true,
        sRaw: sClamped,
        tRaw: tClamped,
      };

      // Add a small fillet pad so rounded curb corners curve cleanly into the mouth.
      const filletPad = Math.min(1.1, Math.max(0.55, Math.min(armI.halfWidth, armJ.halfWidth) * 0.42));
      armI.setback = Math.max(armI.setback, sClamped + filletPad);
      armJ.setback = Math.max(armJ.setback, tClamped + filletPad);
    } else if (sweep <= 0.18) {
      // Very acute V-fork: keep setback bounded to prevent shooting down the road.
      const acuteSetback = maxWidth * 1.4;
      armI.setback = Math.max(armI.setback, acuteSetback);
      armJ.setback = Math.max(armJ.setback, acuteSetback);
      corner = {
        x: (p0x + q0x) * 0.5,
        z: (p0z + q0z) * 0.5,
        sweep,
        isCurved: false,
      };
    } else {
      // Near-collinear straight edge (like the top of a T-junction) or reflex gap.
      corner = {
        x: null,
        z: null,
        sweep,
        isCurved: false,
      };
    }

    corners.push(corner);
  }

  // Clamp every arm's setback to its available road arc-length so road spans never invert.
  for (const arm of arms) {
    const safeLimit = Math.max(0.5, arm.maxAvailable * 0.92);
    arm.setback = Math.min(arm.setback, safeLimit);
  }

  // Recompute exact mouth coordinates from each road's sampled path so the
  // junction edge vertices match the trimmed road span vertices identically!
  for (const arm of arms) {
    const mouthDist = Math.max(0, Math.min(arm.roadLength ?? Infinity, arm.hitDist + arm.travelSign * arm.setback));
    arm.mouthDist = mouthDist;
  }

  junction.corners = corners;
}

/**
 * Classify a junction node by arm degree and angular layout.
 */
export function classifyJunction(arms) {
  const degree = arms.length;
  if (degree <= 1) return 'dead-end';
  if (degree === 2) return 'connector';
  if (degree === 3) return 't-junction';
  if (degree === 4) return 'four-way';
  return 'multi-way';
}

export function detectTJunctions(junctions) {
  return junctions.filter((j) => j.type === 't-junction');
}

export function detectFourWayJunctions(junctions) {
  return junctions.filter((j) => j.type === 'four-way');
}

/**
 * Generate a stable spatial key for incremental diffing between rebuilds.
 */
function buildJunctionKey(arms) {
  const sig = arms
    .map((a) => `${a.roadId}:${a.travelSign}:${Math.round(a.hitDist * 2)}:${a.roadType}`)
    .sort()
    .join('|');
  return sig;
}

/**
 * Detect all road intersections, T-junctions, four-way crossings, and connectors
 * across the current road list. Also returns per-road trim intervals so roads
 * stop flush at junction mouths with zero overlap or z-fighting.
 */
export function detectRoadIntersections(roads) {
  const roadMap = new Map(roads.map((r) => [r.id, r]));
  const rawHits = collectRawHits(roads);
  const clusters = clusterHits(rawHits);
  const junctions = [];
  const trimMap = new Map();

  for (const road of roads) trimMap.set(road.id, []);

  for (const cluster of clusters) {
    const { arms, touchMeta } = buildJunctionArms(cluster, roadMap);
    if (arms.length < 2) continue;

    // Attach road lengths and exact mouth point helper reference.
    for (const arm of arms) {
      const road = roadMap.get(arm.roadId);
      arm.roadLength = road.length;
    }

    const junction = {
      id: buildJunctionKey(arms),
      center: { x: cluster.x, z: cluster.z },
      arms,
      touchMeta,
      type: classifyJunction(arms),
      corners: [],
      roadIds: [...new Set(arms.map((a) => a.roadId))],
      hasCrosswalk: arms.some((a) => a.spec.hasCrosswalk),
    };

    computeArmSetbacks(junction);

    // Compute exact world-space mouth centers & left/right edges matching the road span.
    for (const arm of arms) {
      const road = roadMap.get(arm.roadId);
      const sample = evaluateSampleAtDistance(road.samples, arm.mouthDist);
      if (!sample) continue;

      // Outgoing tangent direction from junction center into road span.
      const outTx = sample.tx * arm.travelSign;
      const outTz = sample.tz * arm.travelSign;
      const outLen = Math.hypot(outTx, outTz) || 1;
      const dx = outTx / outLen;
      const dz = outTz / outLen;

      // Matching road span edge normals: nPlus = (-dz, dx), nMinus = (dz, -dx).
      const pNx = -dz;
      const pNz = dx;
      const mNx = dz;
      const mNz = -dx;

      arm.mouthCenter = { x: sample.x, z: sample.z };
      arm.mouthDir = { dx, dz };
      arm.mouthPlus = {
        x: sample.x + pNx * arm.halfWidth,
        z: sample.z + pNz * arm.halfWidth,
      };
      arm.mouthMinus = {
        x: sample.x + mNx * arm.halfWidth,
        z: sample.z + mNz * arm.halfWidth,
      };
    }

    // Add trim intervals for each arm so the road deck stops right at mouthDist.
    for (const arm of arms) {
      const arr = trimMap.get(arm.roadId);
      if (!arr) continue;
      if (arm.travelSign > 0) {
        arr.push([arm.hitDist, arm.mouthDist]);
      } else {
        arr.push([arm.mouthDist, arm.hitDist]);
      }
    }

    junctions.push(junction);
  }

  return { junctions, trimMap };
}

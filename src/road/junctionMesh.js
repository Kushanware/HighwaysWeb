import * as THREE from 'three';
import {
  JUNCTION_FILLET_STEPS,
  ROAD_SKIRT_BOTTOM_Y,
  ROAD_TOP_Y,
} from './constants.js';

/**
 * Evaluate a quadratic Bezier point in XZ.
 */
function quadBezierXZ(p0, cp, p2, t) {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * cp.x + t * t * p2.x,
    z: mt * mt * p0.z + 2 * mt * t * cp.z + t * t * p2.z,
  };
}

/**
 * Compute signed polygon area in XZ to ensure consistent counter-clockwise winding.
 */
function signedAreaXZ(pts) {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.x * b.z - b.x * a.z;
  }
  return area * 0.5;
}

/**
 * Drop consecutive duplicate vertices so triangulateShape never receives zero-length edges.
 */
function dedupeLoop(pts, eps = 1e-3) {
  const clean = [];
  for (const p of pts) {
    const prev = clean[clean.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.z - prev.z) > eps) {
      clean.push(p);
    }
  }
  if (clean.length > 2) {
    const first = clean[0];
    const last = clean[clean.length - 1];
    if (Math.hypot(first.x - last.x, first.z - last.z) <= eps) {
      clean.pop();
    }
  }
  return clean;
}

/**
 * Trace the exact outer perimeter of a junction polygon by walking every arm's
 * flat mouth edge and every corner Bezier curb fillet between adjacent arms.
 * Also returns the individual curb fillet polylines for junction border markings.
 */
export function buildJunctionOutline(junction) {
  const { arms, corners } = junction;
  const n = arms.length;
  const outline = [];
  const fillets = [];

  for (let i = 0; i < n; i++) {
    const armI = arms[i];
    const armJ = arms[(i + 1) % n];
    if (!armI.mouthMinus || !armI.mouthPlus || !armJ.mouthMinus) continue;

    // 1. Flat mouth edge across arm I (from -side to +side, flush with road deck).
    outline.push({ x: armI.mouthMinus.x, z: armI.mouthMinus.z });
    outline.push({ x: armI.mouthPlus.x, z: armI.mouthPlus.z });

    // 2. Curb fillet connecting arm I's +side to arm J's -side.
    const corner = corners[i];
    const filletPts = [{ x: armI.mouthPlus.x, z: armI.mouthPlus.z }];

    if (corner && corner.isCurved && corner.x !== null && corner.z !== null) {
      // Sample smooth quadratic Bezier curve hugging the exact curb intersection point.
      const cp = { x: corner.x, z: corner.z };
      for (let s = 1; s < JUNCTION_FILLET_STEPS; s++) {
        const pt = quadBezierXZ(armI.mouthPlus, cp, armJ.mouthMinus, s / JUNCTION_FILLET_STEPS);
        outline.push(pt);
        filletPts.push(pt);
      }
    } else if (armI.roadType !== armJ.roadType && Math.hypot(armI.mouthPlus.x - armJ.mouthMinus.x, armI.mouthPlus.z - armJ.mouthMinus.z) > 0.25) {
      // Gentle transition curve for width changes on collinear roads (e.g. highway -> street).
      const mx = (armI.mouthPlus.x + armJ.mouthMinus.x) * 0.5;
      const mz = (armI.mouthPlus.z + armJ.mouthMinus.z) * 0.5;
      const midCtrl = {
        x: mx + (junction.center.x - mx) * 0.08,
        z: mz + (junction.center.z - mz) * 0.08,
      };
      for (let s = 1; s < 5; s++) {
        const pt = quadBezierXZ(armI.mouthPlus, midCtrl, armJ.mouthMinus, s / 5);
        outline.push(pt);
        filletPts.push(pt);
      }
    }

    filletPts.push({ x: armJ.mouthMinus.x, z: armJ.mouthMinus.z });
    fillets.push({
      points: filletPts,
      armI,
      armJ,
      isCurved: Boolean(corner && corner.isCurved),
    });
  }

  return { outline: dedupeLoop(outline), fillets };
}

/**
 * Pick the dominant asphalt color for a junction (widest connected road wins,
 * matching standard arterial priority when e.g. a street joins a highway).
 */
export function pickJunctionDominantSpec(junction) {
  let dominant = junction.arms[0].spec;
  for (const arm of junction.arms) {
    if (arm.width > dominant.width) dominant = arm.spec;
  }
  return dominant;
}

/**
 * Generate a real triangulated junction deck mesh + grounded outer embankment skirt.
 * Returns { deckGeometry, skirtGeometry, outline, fillets, dominantSpec }.
 */
export function generateJunctionGeometry(junction) {
  const { outline, fillets } = buildJunctionOutline(junction);
  const dominantSpec = pickJunctionDominantSpec(junction);
  if (outline.length < 3) return null;

  // Ensure consistent CCW winding in XZ.
  const loop = signedAreaXZ(outline) >= 0 ? outline : [...outline].reverse();
  const cx = junction.center.x;
  const cz = junction.center.z;

  const contour2D = loop.map((p) => new THREE.Vector2(p.x - cx, p.z - cz));
  const triangles = THREE.ShapeUtils.triangulateShape(contour2D, []);
  if (!triangles.length) return null;

  const positions = new Float32Array(loop.length * 3);
  const normals = new Float32Array(loop.length * 3);
  const uvs = new Float32Array(loop.length * 2);

  for (let i = 0; i < loop.length; i++) {
    const p = loop[i];
    positions[i * 3] = p.x;
    positions[i * 3 + 1] = ROAD_TOP_Y;
    positions[i * 3 + 2] = p.z;
    normals[i * 3] = 0;
    normals[i * 3 + 1] = 1;
    normals[i * 3 + 2] = 0;
    uvs[i * 2] = (p.x - cx) / dominantSpec.width;
    uvs[i * 2 + 1] = (p.z - cz) / dominantSpec.width;
  }

  const indices = new Uint32Array(triangles.length * 3);
  for (let t = 0; t < triangles.length; t++) {
    const [a, b, c] = triangles[t];
    // Guarantee upward +Y winding for every triangle regardless of input orientation.
    const ax = loop[a].x;
    const az = loop[a].z;
    const bx = loop[b].x;
    const bz = loop[b].z;
    const cxp = loop[c].x;
    const czp = loop[c].z;
    const crossY = (bz - az) * (cxp - ax) - (bx - ax) * (czp - az);
    if (crossY >= 0) {
      indices[t * 3] = a;
      indices[t * 3 + 1] = b;
      indices[t * 3 + 2] = c;
    } else {
      indices[t * 3] = a;
      indices[t * 3 + 1] = c;
      indices[t * 3 + 2] = b;
    }
  }

  const deckGeometry = new THREE.BufferGeometry();
  deckGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  deckGeometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  deckGeometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  deckGeometry.setIndex(new THREE.BufferAttribute(indices, 1));

  // Embankment skirt along ONLY the curb fillets (not across arm mouths where roads attach!).
  const skirtPositions = [];
  const skirtUVs = [];
  const skirtIndices = [];
  const shoulderOut = dominantSpec.shoulderExtra;

  for (const fillet of fillets) {
    const pts = fillet.points;
    if (pts.length < 2) continue;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz) || 1;

      // Outward normal points away from junction center.
      let nx = -dz / len;
      let nz = dx / len;
      const midX = (a.x + b.x) * 0.5 - cx;
      const midZ = (a.z + b.z) * 0.5 - cz;
      if (nx * midX + nz * midZ < 0) {
        nx = -nx;
        nz = -nz;
      }

      const base = skirtPositions.length / 3;
      skirtPositions.push(
        a.x,
        ROAD_TOP_Y - 0.002,
        a.z,
        b.x,
        ROAD_TOP_Y - 0.002,
        b.z,
        a.x + nx * shoulderOut,
        ROAD_SKIRT_BOTTOM_Y,
        a.z + nz * shoulderOut,
        b.x + nx * shoulderOut,
        ROAD_SKIRT_BOTTOM_Y,
        b.z + nz * shoulderOut
      );
      skirtUVs.push(0, 0, 1, 0, 0, 1, 1, 1);
      skirtIndices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  let skirtGeometry = null;
  if (skirtIndices.length) {
    skirtGeometry = new THREE.BufferGeometry();
    skirtGeometry.setAttribute('position', new THREE.Float32BufferAttribute(skirtPositions, 3));
    skirtGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(skirtUVs, 2));
    skirtGeometry.setIndex(skirtIndices);
    skirtGeometry.computeVertexNormals();
  }

  return {
    deckGeometry,
    skirtGeometry,
    outline: loop,
    fillets,
    dominantSpec,
  };
}

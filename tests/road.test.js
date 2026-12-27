import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { getRoadSpec, ROAD_TOP_Y } from '../src/road/constants.js';
import {
  buildRoadCurve,
  buildSpanGeometry,
  calculateRoadEdges,
  computeVisibleSpans,
  mergeBufferGeometriesSimple,
  sampleRoadPath,
  sanitizeControlPoints,
  validateRoadCurve,
} from '../src/road/geometry.js';
import {
  detectFourWayJunctions,
  detectRoadIntersections,
  detectTJunctions,
  getZoomAwareSnapTolerance,
  segmentIntersectXZ,
  snapPointToRoad,
} from '../src/road/intersections.js';
import { generateJunctionGeometry } from '../src/road/junctionMesh.js';
import { generateJunctionMarkings } from '../src/road/markings.js';
import { RoadNetwork } from '../src/road/network.js';

function assertValidGeometry(geom, label, checkUpward = false) {
  assert.ok(geom, `${label}: geometry missing`);
  const pos = geom.attributes.position.array;
  const norm = geom.attributes.normal.array;
  const idx = geom.index.array;
  for (let i = 0; i < pos.length; i++) {
    assert.ok(Number.isFinite(pos[i]), `${label}: non-finite position at ${i}`);
  }
  for (let i = 0; i < norm.length; i++) {
    assert.ok(Number.isFinite(norm[i]), `${label}: non-finite normal at ${i}`);
  }
  assert.ok(idx.length >= 3 && idx.length % 3 === 0, `${label}: invalid index count`);
  if (checkUpward) {
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] * 3;
      const b = idx[i + 1] * 3;
      const c = idx[i + 2] * 3;
      const crossY =
        (pos[b + 2] - pos[a + 2]) * (pos[c] - pos[a]) -
        (pos[b] - pos[a]) * (pos[c + 2] - pos[a + 2]);
      assert.ok(crossY >= -1e-6, `${label}: downward triangle crossY=${crossY}`);
    }
  }
}

function assertAllJunctionsFlush(net, label) {
  for (const j of net.junctions) {
    for (const arm of j.arms) {
      const road = net.getRoad(arm.roadId);
      let matched = false;
      for (const span of road.spans) {
        if (Math.abs(span.start - arm.mouthDist) < 0.05) {
          const dL = Math.hypot(span.left[0].x - arm.mouthMinus.x, span.left[0].z - arm.mouthMinus.z);
          const dR = Math.hypot(span.right[0].x - arm.mouthPlus.x, span.right[0].z - arm.mouthPlus.z);
          assert.ok(dL < 0.02 && dR < 0.02, `${label}: start mouth mismatch dL=${dL} dR=${dR}`);
          matched = true;
        }
        if (Math.abs(span.end - arm.mouthDist) < 0.05) {
          const last = span.left.length - 1;
          const dL = Math.hypot(span.left[last].x - arm.mouthPlus.x, span.left[last].z - arm.mouthPlus.z);
          const dR = Math.hypot(span.right[last].x - arm.mouthMinus.x, span.right[last].z - arm.mouthMinus.z);
          assert.ok(dL < 0.02 && dR < 0.02, `${label}: end mouth mismatch dL=${dL} dR=${dR}`);
          matched = true;
        }
      }
      assert.ok(
        matched || arm.maxAvailable - arm.setback < 0.3,
        `${label}: junction arm did not match any road span mouth`
      );
    }
  }
}

test('sanitizeControlPoints drops duplicates and invalid entries', () => {
  const pts = sanitizeControlPoints([
    null,
    { x: NaN, z: 0 },
    { x: 0, z: 0 },
    { x: 0.1, z: 0.1 },
    { x: 10, z: 0 },
    { x: 10.05, z: 0.05 },
    { x: 20, z: 5 },
    { x: Infinity, z: 0 },
  ]);
  assert.equal(pts.length, 3);
  assert.equal(pts[0].x, 0);
  assert.equal(pts[1].x, 10);
  assert.equal(pts[2].x, 20);
});

test('curved roads maintain full width without premature inner pinch', () => {
  const spec = getRoadSpec('avenue');
  const curve = buildRoadCurve(
    [
      { x: -20, z: 0 },
      { x: -5, z: 4 },
      { x: 10, z: -2 },
      { x: 25, z: 8 },
    ],
    'curve'
  );
  const samples = sampleRoadPath(curve, curve.getLength());
  const { left, right } = calculateRoadEdges(samples, spec.width);
  for (let i = 0; i < samples.length; i++) {
    const w = Math.hypot(right[i].x - left[i].x, right[i].z - left[i].z);
    assert.ok(
      Math.abs(w - spec.width) < 0.15,
      `sample ${i}: expected width ~${spec.width}, got ${w.toFixed(3)}`
    );
  }
});

test('polyline roads build valid segments and upward geometry', () => {
  const net = new RoadNetwork(new THREE.Group());
  const r = net.addRoad(
    [
      { x: -20, z: 0 },
      { x: 0, z: 0 },
      { x: 10, z: 12 },
    ],
    'street',
    'road'
  );
  assert.ok(r);
  assert.ok(r.length > 30);
  for (const m of net.roadRenderCache.get(r.id).meshes) {
    assertValidGeometry(m.geometry, 'polyline', !m.userData.isSkirt);
  }
  net.dispose();
});

test('segmentIntersectXZ handles crossing and parallel lines cleanly', () => {
  const hit = segmentIntersectXZ({ x: -10, z: 0 }, { x: 10, z: 0 }, { x: 0, z: -5 }, { x: 0, z: 5 });
  assert.ok(hit);
  assert.ok(Math.abs(hit.x) < 1e-6 && Math.abs(hit.z) < 1e-6);

  const parallel = segmentIntersectXZ({ x: 0, z: 0 }, { x: 10, z: 0 }, { x: 0, z: 5 }, { x: 10, z: 5 });
  assert.equal(parallel, null);
});

test('snapping supports endpoint priority, midroad T-junctions, tolerance, and invalid points', () => {
  const net = new RoadNetwork(new THREE.Group());
  net.addRoad([{ x: -20, z: 0 }, { x: 20, z: 0 }], 'avenue', 'road');
  net.addRoad([{ x: 20, z: 0 }, { x: 20, z: 20 }], 'street', 'road');
  const roads = net.getRoadList();

  const endSnap = snapPointToRoad({ x: 20.6, z: 0.7 }, roads);
  assert.ok(endSnap.snapped && endSnap.type === 'endpoint');

  const midSnap = snapPointToRoad({ x: 0, z: 1.5 }, roads);
  assert.ok(midSnap.snapped && midSnap.type === 'midroad');
  assert.ok(Math.abs(midSnap.point.x) < 0.05 && Math.abs(midSnap.point.z) < 0.05);

  const farSnap = snapPointToRoad({ x: 0, z: 10 }, roads);
  assert.equal(farSnap.snapped, false);

  const invalidSnap = snapPointToRoad({ x: NaN, z: 0 }, roads);
  assert.equal(invalidSnap.snapped, false);

  const zeroTol = snapPointToRoad({ x: 0, z: 0.1 }, roads, { tolerance: 0 });
  assert.equal(zeroTol.snapped, false);
  net.dispose();
});

test('deleting an isolated road clears all studs, markings, meshes, and budget', () => {
  const net = new RoadNetwork(new THREE.Group());
  const r = net.addRoad([{ x: -15, z: 0 }, { x: 15, z: 0 }], 'highway', 'road');
  assert.ok(net.studMesh, 'expected studMesh after adding road');
  assert.ok(net.markingsGroup.children.length > 0);
  assert.ok(net.spent > 0);

  const removed = net.removeRoad(r.id);
  assert.equal(removed, true);
  assert.equal(net.roads.size, 0);
  assert.equal(net.roadGroup.children.length, 0);
  assert.equal(net.junctionGroup.children.length, 0);
  assert.equal(net.markingsGroup.children.length, 0);
  assert.equal(net.studMesh, null);
  assert.equal(net.spent, 0);
  net.dispose();
});

test('deleting one isolated road among two updates instanced studs accurately', () => {
  const net = new RoadNetwork(new THREE.Group());
  const r1 = net.addRoad([{ x: -20, z: -15 }, { x: 20, z: -15 }], 'highway', 'road');
  const r2 = net.addRoad([{ x: -20, z: 15 }, { x: 20, z: 15 }], 'street', 'road');
  const studsBefore = net.studMesh.count;
  const r2Studs = net.roadRenderCache.get(r2.id).studPositions.length;

  net.removeRoad(r1.id);
  assert.ok(net.studMesh, 'remaining road should still have studs');
  assert.equal(net.studMesh.count, r2Studs);
  assert.ok(net.studMesh.count < studsBefore);
  assert.ok(Math.abs(net.spent - r2.cost) < 1e-6);
  net.dispose();
});

test('T-junction, four-way, and multi-way intersections detect, build, and update on delete', () => {
  const net = new RoadNetwork(new THREE.Group());
  const main = net.addRoad([{ x: -25, z: 0 }, { x: 25, z: 0 }], 'highway', 'road');
  const cross = net.addRoad([{ x: 0, z: -20 }, { x: 0, z: 20 }], 'avenue', 'road');

  assert.equal(detectFourWayJunctions(net.junctions).length, 1);
  assertAllJunctionsFlush(net, '4-way');

  // Add a 3rd road diagonally through (0, 0) to form a 6-arm multi-way hub.
  const diag = net.addRoad([{ x: -18, z: -18 }, { x: 18, z: 18 }], 'street', 'road');
  assert.equal(net.junctions.length, 1);
  assert.equal(net.junctions[0].type, 'multi-way');
  assert.equal(net.junctions[0].arms.length, 6);
  assertAllJunctionsFlush(net, 'multi-way');

  for (const j of net.junctions) {
    const jGeom = generateJunctionGeometry(j);
    assertValidGeometry(jGeom.deckGeometry, 'multi-way deck', true);
    const jMark = generateJunctionMarkings(j, jGeom.fillets);
    if (jMark.borderGeometry) assertValidGeometry(jMark.borderGeometry, 'multi-way border', true);
    if (jMark.detailGeometry) assertValidGeometry(jMark.detailGeometry, 'multi-way detail', true);
    jGeom.deckGeometry.dispose();
    if (jGeom.skirtGeometry) jGeom.skirtGeometry.dispose();
    if (jMark.borderGeometry) jMark.borderGeometry.dispose();
    if (jMark.detailGeometry) jMark.detailGeometry.dispose();
  }

  // Delete diagonal -> back to clean 4-way.
  net.removeRoad(diag.id);
  assert.equal(detectFourWayJunctions(net.junctions).length, 1);
  assertAllJunctionsFlush(net, 'back-to-4-way');

  // Replace with side-stem T-junction by deleting cross and snapping stem to middle.
  net.removeRoad(cross.id);
  assert.equal(net.junctions.length, 0);
  const stem = net.addRoad([{ x: 0, z: 0 }, { x: 0, z: 20 }], 'street', 'road');
  assert.equal(detectTJunctions(net.junctions).length, 1);
  assertAllJunctionsFlush(net, 't-junction');

  // Verify T-junction produces stop line + crosswalk detail markings on stem arm.
  const tCached = [...net.junctionRenderCache.values()][0];
  assert.ok(tCached.meshes.length >= 3, 'expected deck, skirt/border, and stop/crosswalk detail meshes');

  // Delete stem -> surviving highway restores full length and exact budget.
  net.removeRoad(stem.id);
  assert.equal(net.junctions.length, 0);
  assert.equal(net.junctionGroup.children.length, 0);
  assert.ok(Math.abs(main.spans[0].end - main.spans[0].start - main.length) < 1e-3);
  assert.ok(Math.abs(net.spent - main.cost) < 1e-6);
  net.dispose();
});

test('undo/redo snapshots preserve roads, junctions, and exact budget', () => {
  const net = new RoadNetwork(new THREE.Group());
  const s0 = net.snapshot();
  net.addRoad([{ x: -20, z: 0 }, { x: 20, z: 0 }], 'avenue', 'road');
  const s1 = net.snapshot();
  const c1 = net.spent;
  net.addRoad([{ x: 0, z: -20 }, { x: 0, z: 20 }], 'street', 'road');
  const s2 = net.snapshot();
  const c2 = net.spent;

  assert.equal(detectFourWayJunctions(net.junctions).length, 1);

  net.restore(s1);
  assert.equal(net.roads.size, 1);
  assert.equal(net.junctions.length, 0);
  assert.ok(Math.abs(net.spent - c1) < 1e-6);

  net.restore(s0);
  assert.equal(net.roads.size, 0);
  assert.equal(net.spent, 0);
  assert.equal(net.studMesh, null);

  net.restore(s2);
  assert.equal(net.roads.size, 2);
  assert.equal(detectFourWayJunctions(net.junctions).length, 1);
  assert.ok(Math.abs(net.spent - c2) < 1e-6);
  assertAllJunctionsFlush(net, 'restored-s2');
  net.dispose();
});

test('mergeBufferGeometriesSimple disposes empty geometries safely', () => {
  let disposed = false;
  const empty = new THREE.BufferGeometry();
  empty.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
  empty.dispose = () => {
    disposed = true;
  };
  const out = mergeBufferGeometriesSimple([empty]);
  assert.equal(out, null);
  assert.equal(disposed, true);
});

test('computeVisibleSpans merges overlapping trims and omits swallowed segments', () => {
  const spans = computeVisibleSpans(20, [
    [5, 10],
    [8, 12],
    [0, 1],
  ]);
  assert.equal(spans.length, 2);
  assert.equal(spans[0].start, 1);
  assert.equal(spans[0].end, 5);
  assert.equal(spans[1].start, 12);
  assert.equal(spans[1].end, 20);
});

test('sharp curved highway produces upward geometry and valid lane routes', () => {
  const net = new RoadNetwork(new THREE.Group());
  const r = net.addRoad(
    [
      { x: -15, z: -10 },
      { x: 0, z: 12 },
      { x: 12, z: -8 },
      { x: 22, z: 4 },
    ],
    'highway',
    'curve'
  );
  for (const m of net.roadRenderCache.get(r.id).meshes) {
    assertValidGeometry(m.geometry, 'sharp-curve', !m.userData.isSkirt);
  }
  const routes = net.getVehicleRoutes();
  assert.equal(routes.length, 2);
  const { junctions } = detectRoadIntersections(net.getRoadList());
  assert.ok(Array.isArray(junctions));
  assert.equal(ROAD_TOP_Y, 0.17);
  net.dispose();
});

test('buildSpanGeometry omits junction mouth end caps to prevent protruding side edges', () => {
  const spec = getRoadSpec('highway');
  const curve = buildRoadCurve([{ x: 0, z: 0 }, { x: 20, z: 0 }], 'road');
  const samples = sampleRoadPath(curve, curve.getLength());

  const openBuilt = buildSpanGeometry(samples, spec, { capStart: true, capEnd: true });
  const connectedBuilt = buildSpanGeometry(samples, spec, { capStart: false, capEnd: false });

  // Removing both end caps removes exactly 2 quads = 8 vertices and 12 indices.
  assert.equal(
    openBuilt.skirtGeometry.attributes.position.count - connectedBuilt.skirtGeometry.attributes.position.count,
    8
  );
  assert.equal(
    openBuilt.skirtGeometry.index.count - connectedBuilt.skirtGeometry.index.count,
    12
  );
  openBuilt.deckGeometry.dispose();
  openBuilt.skirtGeometry.dispose();
  connectedBuilt.deckGeometry.dispose();
  connectedBuilt.skirtGeometry.dispose();
});

test('validateRoadCurve accepts smooth curves and rejects overly sharp bends without modifying network', () => {
  const smooth = validateRoadCurve(
    [{ x: -30, z: 0 }, { x: 0, z: 8 }, { x: 30, z: 0 }],
    'highway',
    'curve'
  );
  assert.equal(smooth.valid, true);

  const sharpCurve = validateRoadCurve(
    [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 0.5, z: 2.5 }],
    'highway',
    'curve'
  );
  assert.equal(sharpCurve.valid, false);
  assert.ok(sharpCurve.reason && sharpCurve.minRadius < sharpCurve.requiredRadius);

  const sharpPolyline = validateRoadCurve(
    [{ x: -10, z: 0 }, { x: 0, z: 0 }, { x: -2, z: 4 }],
    'highway',
    'road'
  );
  assert.equal(sharpPolyline.valid, false);
  assert.ok(sharpPolyline.reason);

  // Confirm rejection guard leaves RoadNetwork untouched.
  const net = new RoadNetwork(new THREE.Group());
  if (sharpCurve.valid) net.addRoad([{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 0.5, z: 2.5 }], 'highway', 'curve');
  assert.equal(net.roads.size, 0);
  assert.equal(net.spent, 0);
  net.dispose();
});

test('snapping regression: nearby midroad beats distant endpoint and zoom tolerance clamps cleanly', () => {
  const net = new RoadNetwork(new THREE.Group());
  net.addRoad([{ x: -20, z: 0 }, { x: 20, z: 0 }], 'avenue', 'road');
  net.addRoad([{ x: 0.9, z: 2 }, { x: 0.9, z: 20 }], 'street', 'road');
  const roads = net.getRoadList();

  // Directly over the avenue centerline (0, 0.05) must snap midroad to avenue, NOT steal to street endpoint (0.9, 2).
  const snap = snapPointToRoad({ x: 0, z: 0.05 }, roads);
  assert.ok(snap.snapped);
  assert.equal(snap.type, 'midroad');
  assert.ok(Math.abs(snap.point.z) < 0.05);

  assert.equal(getZoomAwareSnapTolerance(10), 1.8);
  assert.ok(getZoomAwareSnapTolerance(60) > 2.5 && getZoomAwareSnapTolerance(60) <= 4.2);
  assert.equal(getZoomAwareSnapTolerance(200), 4.2);
  net.dispose();
});

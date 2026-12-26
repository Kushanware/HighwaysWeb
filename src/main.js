import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import './style.css';
import { MIN_POINT_SPACING, PREVIEW_Y, ROAD_TOP_Y, SNAP_TOLERANCE, getRoadSpec } from './road/constants.js';
import { buildRoadCurve, evaluateSampleAtDistance } from './road/geometry.js';
import { snapPointToRoad } from './road/intersections.js';
import { RoadNetwork } from './road/network.js';

const host = document.querySelector('#canvas');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc9b27b);
scene.fog = new THREE.FogExp2(0xc9b27b, 0.0065);

const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 400);
camera.position.set(31, 36, 34);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
host.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxPolarAngle = Math.PI * 0.47;
controls.minDistance = 9;
controls.maxDistance = 115;

scene.add(new THREE.HemisphereLight(0xfff2d5, 0x625c47, 2.0));
const sun = new THREE.DirectionalLight(0xffe8bd, 3.1);
sun.position.set(-32, 55, 28);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -65, right: 65, top: 65, bottom: -65, near: 1, far: 140 });
sun.shadow.bias = -0.00025;
scene.add(sun);

// Procedural terrain texture: sand, soil mottling, dry grass and scattered stones.
function createTerrainTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#c9b77f';
  ctx.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 26000; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const r = Math.random() * 2.2 + 0.3;
    const a = Math.random() * 0.16 + 0.025;
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(104,86,48,${a})` : `rgba(255,239,184,${a})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.7, r, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 230; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const r = 8 + Math.random() * 32;
    ctx.fillStyle = `rgba(151,128,75,${0.025 + Math.random() * 0.045})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.5, r, Math.random() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(5, 5);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const groundMat = new THREE.MeshStandardMaterial({ map: createTerrainTexture(), roughness: 1 });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(180, 180, 1, 1), groundMat);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Shallow irregular lake with layered shoreline.
const waterShape = new THREE.Shape();
waterShape.moveTo(-15, -5);
waterShape.bezierCurveTo(-8, -15, 8, -18, 18, -12);
waterShape.bezierCurveTo(30, -5, 32, 8, 23, 17);
waterShape.bezierCurveTo(15, 25, -2, 20, -12, 13);
waterShape.bezierCurveTo(-22, 7, -22, 0, -15, -5);
const lakeGeom = new THREE.ShapeGeometry(waterShape, 40);

const shore = new THREE.Mesh(
  lakeGeom,
  new THREE.MeshStandardMaterial({ color: 0xb6a16c, roughness: 1 })
);
shore.rotation.x = -Math.PI / 2;
shore.position.set(24, 0.055, 24);
shore.scale.set(1.25, 0.75, 1.25);
scene.add(shore);

const lake = new THREE.Mesh(
  lakeGeom,
  new THREE.MeshPhysicalMaterial({
    color: 0x287b8e,
    roughness: 0.24,
    metalness: 0.08,
    clearcoat: 0.7,
    clearcoatRoughness: 0.18,
  })
);
lake.rotation.x = -Math.PI / 2;
lake.position.set(24, 0.075, 24);
lake.scale.set(1.18, 0.7, 1.18);
scene.add(lake);

// Fields and subtle scrub patches.
const patchGeom = new THREE.CircleGeometry(1, 48);
function addPatch(x, z, sx, sz, color, rot = 0) {
  const m = new THREE.Mesh(
    patchGeom,
    new THREE.MeshStandardMaterial({
      color,
      roughness: 1,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    })
  );
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = rot;
  m.position.set(x, 0.065, z);
  m.scale.set(sx, sz, 1);
  scene.add(m);
}
addPatch(-25, 8, 15, 22, 0x9e8a58, 0.4);
addPatch(3, -28, 19, 12, 0x9c8754, -0.3);
addPatch(35, -15, 16, 11, 0x9b8755, 0.2);
for (let i = 0; i < 14; i++) {
  const x = -43 + Math.random() * 86;
  const z = -42 + Math.random() * 84;
  if (Math.abs(x) < 13 && Math.abs(z) < 13) continue;
  addPatch(x, z, 2 + Math.random() * 5, 1 + Math.random() * 3, 0xa18b58, Math.random() * 3);
}

// Instanced stylized low-poly trees and shrubs for low draw-call overhead.
const foliageColors = [0x75824a, 0x8a914c, 0xa18d4d, 0x687b48, 0xb08c45];
const treeData = [];
for (let i = 0; i < 620; i++) {
  const x = (Math.random() - 0.5) * 115;
  const z = (Math.random() - 0.5) * 110;
  if (Math.abs(x) < 12 && Math.abs(z) < 12) continue;
  if (x > 11 && z > 10) continue;
  const s = 0.35 + Math.random() * 0.6;
  treeData.push({
    x,
    z,
    s,
    color: foliageColors[Math.floor(Math.random() * foliageColors.length)],
  });
}

const trunkGeom = new THREE.CylinderGeometry(0.055, 0.095, 1, 5);
const trunkMat = new THREE.MeshStandardMaterial({ color: 0x796044, roughness: 1 });
const trunks = new THREE.InstancedMesh(trunkGeom, trunkMat, treeData.length);
trunks.castShadow = true;

const crownGeom = new THREE.IcosahedronGeometry(1, 1);
const crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
const crowns = new THREE.InstancedMesh(crownGeom, crownMat, treeData.length);
crowns.castShadow = true;

const dummy = new THREE.Object3D();
const tmpColor = new THREE.Color();
treeData.forEach((t, i) => {
  const h = 0.45 + t.s * 0.4;
  dummy.position.set(t.x, h / 2, t.z);
  dummy.rotation.set(0, 0, 0);
  dummy.scale.set(t.s, h, t.s);
  dummy.updateMatrix();
  trunks.setMatrixAt(i, dummy.matrix);

  dummy.position.set(t.x, h + 0.25 * t.s, t.z);
  dummy.rotation.set(Math.random(), Math.random() * 2, Math.random());
  dummy.scale.set(t.s * 0.55, t.s * 0.65, t.s * 0.55);
  dummy.updateMatrix();
  crowns.setMatrixAt(i, dummy.matrix);
  crowns.setColorAt(i, tmpColor.setHex(t.color));
});
trunks.instanceMatrix.needsUpdate = true;
crowns.instanceMatrix.needsUpdate = true;
if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
scene.add(trunks, crowns);

// Fence/hedgerow fragments with shared geometries and material.
const fenceMat = new THREE.MeshStandardMaterial({ color: 0x927044, roughness: 1 });
const fenceBarGeom = new THREE.BoxGeometry(1, 0.13, 0.16);
const fencePostGeom = new THREE.BoxGeometry(0.12, 0.55, 0.12);
for (let j = 0; j < 28; j++) {
  const x = -44 + Math.random() * 88;
  const z = -42 + Math.random() * 84;
  if (Math.abs(x) < 14 && Math.abs(z) < 14) continue;
  const len = 2 + Math.random() * 5;
  const ang = Math.random() * Math.PI;
  const bar = new THREE.Mesh(fenceBarGeom, fenceMat);
  bar.position.set(x, 0.34, z);
  bar.scale.x = len;
  bar.rotation.y = ang;
  bar.castShadow = true;
  scene.add(bar);
  for (let k = -1; k <= 1; k++) {
    const post = new THREE.Mesh(fencePostGeom, fenceMat);
    post.position.set(x + Math.cos(ang) * k * len * 0.4, 0.28, z - Math.sin(ang) * k * len * 0.4);
    scene.add(post);
  }
}

// Road network, preview overlays, snapping indicator, and vehicle layer.
const networkRoot = new THREE.Group();
scene.add(networkRoot);
const network = new RoadNetwork(networkRoot);

const vehicleGroup = new THREE.Group();
scene.add(vehicleGroup);

const previewGroup = new THREE.Group();
scene.add(previewGroup);

const previewLineMat = new THREE.LineBasicMaterial({ color: 0x1676e5 });
const previewDotGeom = new THREE.SphereGeometry(0.24, 10, 8);
const previewDotMat = new THREE.MeshBasicMaterial({ color: 0x1676e5 });

// Visual snapping indicator (ring + core dot, shifts color for endpoint vs mid-road snap).
const snapGroup = new THREE.Group();
snapGroup.visible = false;
const snapRingMat = new THREE.MeshBasicMaterial({
  color: 0x00d1ff,
  side: THREE.DoubleSide,
  transparent: true,
  opacity: 0.9,
  depthTest: false,
});
const snapDotMat = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  depthTest: false,
});
const snapRing = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.92, 28), snapRingMat);
snapRing.rotation.x = -Math.PI / 2;
const snapCore = new THREE.Mesh(new THREE.CircleGeometry(0.28, 16), snapDotMat);
snapCore.rotation.x = -Math.PI / 2;
snapGroup.add(snapRing, snapCore);
snapGroup.position.y = PREVIEW_Y + 0.04;
snapGroup.renderOrder = 10;
scene.add(snapGroup);

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

const carGeom = new THREE.BoxGeometry(0.62, 0.36, 1.15);
const carColors = [0xb94132, 0xe5e2d7, 0x3b6f9d, 0xd6a33d];
const carHeightCenter = ROAD_TOP_Y + 0.18;

let activeTool = 'select';
let points = [];
let selectedRoadId = null;
let running = false;
let vehicles = [];
let undoStack = [];
let redoStack = [];
let activeSnap = null;

function setStatus(s) {
  document.querySelector('#status').textContent = s;
}

function updateBudget() {
  document.querySelector('#spent').textContent = '$' + Math.round(network.spent).toLocaleString('en-US');
  document.querySelector('#meter').style.width = Math.min(100, (network.spent / 6400) * 100) + '%';
}

function syncRunButton() {
  document.querySelector('#run').textContent = running ? 'Ⅱ Pause traffic' : '▶ Run traffic';
}

function saveUndo() {
  undoStack.push(network.snapshot());
  if (undoStack.length > 40) undoStack.shift();
  redoStack = [];
  syncHistory();
}

function syncHistory() {
  document.querySelector('#undo').disabled = !undoStack.length;
  document.querySelector('#redo').disabled = !redoStack.length;
}

function clearPreview() {
  while (previewGroup.children.length) {
    const child = previewGroup.children.pop();
    if (child.isLine) child.geometry.dispose();
  }
}

function updateSnapIndicator(snap) {
  activeSnap = snap && snap.snapped ? snap : null;
  if (!activeSnap) {
    snapGroup.visible = false;
    return;
  }
  snapGroup.visible = true;
  snapGroup.position.set(activeSnap.point.x, PREVIEW_Y + 0.04, activeSnap.point.z);
  // Distinct color: emerald for endpoint lock, bright cyan for mid-road T-junction snap.
  snapRingMat.color.setHex(activeSnap.type === 'endpoint' ? 0x22e58b : 0x00d1ff);
}

function clearVehicles() {
  for (const v of vehicles) {
    vehicleGroup.remove(v.mesh);
    v.mesh.material.dispose();
  }
  vehicles = [];
}

function spawnVehicles() {
  clearVehicles();
  const routes = network.getVehicleRoutes();
  for (const route of routes) {
    const count = Math.max(1, Math.floor(route.length / 15));
    for (let j = 0; j < count; j++) {
      const laneIdx = j % route.laneOffsets.length;
      const laneOffset = route.laneOffsets[laneIdx] * route.dir;
      const mat = new THREE.MeshStandardMaterial({
        color: carColors[Math.floor(Math.random() * carColors.length)],
        roughness: 0.55,
        metalness: 0.15,
      });
      const car = new THREE.Mesh(carGeom, mat);
      car.castShadow = true;
      vehicleGroup.add(car);
      const vehicle = {
        mesh: car,
        route,
        laneOffset,
        progress: Math.random(),
        speed: (0.0045 + Math.random() * 0.0012) * (route.lanesPerDirection > 1 ? 1.25 : 0.9),
      };
      positionVehicle(vehicle);
      vehicles.push(vehicle);
    }
  }
}

function positionVehicle(v) {
  const { route, laneOffset, progress } = v;
  const dist =
    route.dir > 0
      ? route.startDist + route.length * progress
      : route.endDist - route.length * progress;
  const sample = evaluateSampleAtDistance(route.samples, dist);
  if (!sample) return;

  // Offset perpendicularly into the valid right-hand lane so cars stay inside edges.
  const nx = -sample.tz;
  const nz = sample.tx;
  v.mesh.position.set(sample.x + nx * laneOffset, carHeightCenter, sample.z + nz * laneOffset);

  const tx = sample.tx * route.dir;
  const tz = sample.tz * route.dir;
  v.mesh.rotation.y = Math.atan2(tx, tz);
}

function formatNetworkSummary(prefix = '') {
  const stats = network.getJunctionStats();
  const parts = [];
  if (prefix) parts.push(prefix);
  if (stats.total > 0) {
    parts.push(`${stats.total} junction${stats.total === 1 ? '' : 's'}`);
  }
  return parts.join(' · ');
}

function setPointerFromEvent(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.set(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1
  );
}

function getGroundPoint(e) {
  setPointerFromEvent(e);
  raycaster.setFromCamera(pointer, camera);
  return raycaster.intersectObject(ground)[0]?.point || null;
}

function getSnappedPoint(rawPoint) {
  return snapPointToRoad(rawPoint, network.getRoadList(), { tolerance: SNAP_TOLERANCE });
}

function drawPreview(cursorPoint = null) {
  clearPreview();
  if (!points.length) return;

  const previewPts = cursorPoint
    ? [...points, new THREE.Vector3(cursorPoint.x, 0, cursorPoint.z)]
    : points;

  if (previewPts.length >= 2) {
    const curveMode = activeTool === 'road' ? 'road' : 'curve';
    const curve = buildRoadCurve(previewPts, curveMode);
    if (curve) {
      const len = curve.getLength();
      const sampled = curve.getPoints(Math.max(12, Math.ceil(len * 1.4)));
      const linePts = sampled.map((p) => new THREE.Vector3(p.x, PREVIEW_Y, p.z));
      previewGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(linePts), previewLineMat));
    }
  }

  for (const p of points) {
    const dot = new THREE.Mesh(previewDotGeom, previewDotMat);
    dot.position.set(p.x, PREVIEW_Y, p.z);
    previewGroup.add(dot);
  }
}

function finishRoad() {
  if (points.length >= 2) {
    const prevSnapshot = network.snapshot();
    const type = document.querySelector('#roadType').value;
    const curveMode = activeTool === 'road' ? 'road' : 'curve';
    const road = network.addRoad(points, type, curveMode);
    updateBudget();
    if (road) {
      undoStack.push(prevSnapshot);
      if (undoStack.length > 40) undoStack.shift();
      redoStack = [];
      syncHistory();
      if (running) spawnVehicles();
      setStatus(
        formatNetworkSummary(
          `Built ${getRoadSpec(type).label} (${Math.round(road.length)} m)`
        )
      );
    }
  }
  points = [];
  clearPreview();
  updateSnapIndicator(null);
}

function setTool(t) {
  activeTool = t;
  document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
  if (t !== 'road' && t !== 'curve') updateSnapIndicator(null);
  setStatus(
    t === 'road' || t === 'curve'
      ? 'Click terrain to place points. Snaps to nearby roads. Right-click or Esc to finish.'
      : t === 'delete'
        ? 'Click a road to delete it (junctions update automatically).'
        : 'Select mode: click a road to inspect it.'
  );
}

function restoreSnapshot(snap) {
  network.restore(snap);
  selectedRoadId = null;
  updateBudget();
  if (!network.roads.size) {
    clearVehicles();
    running = false;
    syncRunButton();
  } else if (running) {
    spawnVehicles();
  }
}

document.querySelectorAll('.tool').forEach((b) => {
  b.addEventListener('click', () => {
    finishRoad();
    setTool(b.dataset.tool);
  });
});

document.querySelector('#finish').onclick = finishRoad;
renderer.domElement.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  finishRoad();
});

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;

  if (activeTool === 'road' || activeTool === 'curve') {
    const raw = getGroundPoint(e);
    if (!raw) return;
    const snap = getSnappedPoint(raw);
    const chosen = new THREE.Vector3(snap.point.x, 0, snap.point.z);
    // Reject near-duplicate consecutive clicks so invalid control points never accumulate.
    if (points.length && points[points.length - 1].distanceTo(chosen) < MIN_POINT_SPACING) {
      setStatus('Point too close to the previous point.');
      return;
    }
    points.push(chosen);
    drawPreview(chosen);
    updateSnapIndicator(snap);
    if (snap.snapped) {
      setStatus(
        snap.type === 'endpoint'
          ? 'Snapped to road endpoint. Keep clicking or right-click to finish.'
          : 'Snapped to road centerline (T-junction). Right-click or Esc to finish.'
      );
    }
    return;
  }

  setPointerFromEvent(e);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(network.getSelectableMeshes(), false)[0];
  if (hit) {
    const roadId = hit.object.userData.roadId;
    if (activeTool === 'delete') {
      saveUndo();
      network.removeRoad(roadId);
      if (selectedRoadId === roadId) selectedRoadId = null;
      updateBudget();
      if (!network.roads.size) {
        clearVehicles();
        running = false;
        syncRunButton();
      } else if (running) {
        spawnVehicles();
      }
      setStatus(formatNetworkSummary('Road deleted'));
      return;
    }

    selectedRoadId = roadId;
    const road = network.getRoad(roadId);
    if (road) {
      const jCount = road.connectedJunctionIds.length;
      setStatus(
        `${road.type.toUpperCase()} · ${road.points.length} points · ${Math.round(road.length)} m · ${jCount} junction${jCount === 1 ? '' : 's'}`
      );
    }
  } else {
    selectedRoadId = null;
    if (activeTool === 'select') setStatus('No road selected.');
  }
});

renderer.domElement.addEventListener('pointermove', (e) => {
  if (activeTool !== 'road' && activeTool !== 'curve') {
    if (snapGroup.visible) updateSnapIndicator(null);
    return;
  }
  const raw = getGroundPoint(e);
  if (!raw) {
    updateSnapIndicator(null);
    return;
  }
  const snap = getSnappedPoint(raw);
  updateSnapIndicator(snap);
  if (points.length) {
    drawPreview(snap.point);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') finishRoad();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    undo();
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    redo();
  }
});

function undo() {
  if (!undoStack.length) return;
  redoStack.push(network.snapshot());
  restoreSnapshot(undoStack.pop());
  syncHistory();
  setStatus(formatNetworkSummary('Undid last action'));
}

function redo() {
  if (!redoStack.length) return;
  undoStack.push(network.snapshot());
  restoreSnapshot(redoStack.pop());
  syncHistory();
  setStatus(formatNetworkSummary('Redid action'));
}

document.querySelector('#undo').onclick = undo;
document.querySelector('#redo').onclick = redo;
document.querySelector('#clear').onclick = () => {
  if (!network.roads.size) return;
  saveUndo();
  restoreSnapshot([]);
  setStatus('All roads and junctions cleared.');
};

document.querySelector('#run').onclick = () => {
  if (!running && !network.roads.size) {
    setStatus('Build a road first to run traffic.');
    return;
  }
  running = !running;
  syncRunButton();
  if (running) spawnVehicles();
};

const clock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, clock.getDelta());
  controls.update();

  if (snapGroup.visible) {
    const pulse = 1 + Math.sin(performance.now() * 0.008) * 0.14;
    snapRing.scale.set(pulse, pulse, 1);
  }

  if (running) {
    for (const v of vehicles) {
      const spanLen = Math.max(1, v.route.length);
      v.progress = (v.progress + (v.speed * dt * 60 * 14) / spanLen) % 1;
      positionVehicle(v);
    }
  }
  renderer.render(scene, camera);
}
animate();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

setTool('select');
updateBudget();
syncHistory();

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import './style.css';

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

// Shared road/preview/vehicle assets.
const roadGroup = new THREE.Group();
scene.add(roadGroup);
const previewGroup = new THREE.Group();
scene.add(previewGroup);

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const roadMeshes = [];

const edgeMat = new THREE.LineBasicMaterial({ color: 0xd8d0b8 });
const dashMat = new THREE.LineDashedMaterial({ color: 0xe9dfbd, dashSize: 1.05, gapSize: 0.85 });
const studGeom = new THREE.SphereGeometry(0.055, 5, 4);
const studMat = new THREE.MeshBasicMaterial({ color: 0xe7d9a5 });
const previewLineMat = new THREE.LineBasicMaterial({ color: 0x1676e5 });
const previewDotGeom = new THREE.SphereGeometry(0.22, 10, 8);
const previewDotMat = new THREE.MeshBasicMaterial({ color: 0x1676e5 });
const carGeom = new THREE.BoxGeometry(0.62, 0.36, 1.15);
const carColors = [0xb94132, 0xe5e2d7, 0x3b6f9d, 0xd6a33d];

let activeTool = 'select';
let points = [];
let selected = null;
let running = false;
let vehicles = [];
let spent = 0;
let undoStack = [];
let redoStack = [];

const costPerUnit = { highway: 3, avenue: 2, street: 1.2 };
const widths = { highway: 5.8, avenue: 4.2, street: 3.2 };
const roadColors = { highway: 0x343b46, avenue: 0x414851, street: 0x51575b };

function setStatus(s) {
  document.querySelector('#status').textContent = s;
}

function updateBudget() {
  document.querySelector('#spent').textContent = '$' + Math.round(spent).toLocaleString('en-US');
  document.querySelector('#meter').style.width = Math.min(100, (spent / 6400) * 100) + '%';
}

function syncRunButton() {
  document.querySelector('#run').textContent = running ? 'Ⅱ Pause traffic' : '▶ Run traffic';
}

function snapshot() {
  return roadMeshes.map((m) => ({
    pts: m.userData.points.map((p) => p.clone()),
    type: m.userData.type,
  }));
}

function saveUndo() {
  undoStack.push(snapshot());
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

function disposeRoad(mesh) {
  roadGroup.remove(mesh);
  for (const o of mesh.userData.decor) {
    roadGroup.remove(o);
    if (o.isLine) o.geometry.dispose();
  }
  mesh.geometry.dispose();
  mesh.material.dispose();
}

function clearVehicles() {
  for (const v of vehicles) {
    roadGroup.remove(v.mesh);
    v.mesh.material.dispose();
  }
  vehicles = [];
}

function spawnVehicles() {
  clearVehicles();
  roadMeshes.forEach((m) => {
    const curve = m.userData.curve;
    const count = Math.max(1, Math.floor(curve.getLength() / 13));
    for (let j = 0; j < count; j++) {
      const mat = new THREE.MeshStandardMaterial({
        color: carColors[Math.floor(Math.random() * carColors.length)],
        roughness: 0.55,
        metalness: 0.15,
      });
      const car = new THREE.Mesh(carGeom, mat);
      car.castShadow = true;
      roadGroup.add(car);
      vehicles.push({ mesh: car, curve, t: Math.random() });
    }
  });
}

function clearRoadMeshes() {
  for (const m of roadMeshes) disposeRoad(m);
  roadMeshes.length = 0;
  selected = null;
  clearVehicles();
  spent = 0;
  updateBudget();
}

function rebuild(data) {
  clearRoadMeshes();
  data.forEach((d) => addRoad(d.pts, d.type, false));
  if (!roadMeshes.length) {
    running = false;
    syncRunButton();
  } else if (running) {
    spawnVehicles();
  }
}

function addRoad(pts, type, record = true) {
  if (pts.length < 2) return;
  if (record) saveUndo();

  const curve = new THREE.CatmullRomCurve3(
    pts.map((p) => new THREE.Vector3(p.x, 0.18, p.z)),
    false,
    'centripetal'
  );
  const length = curve.getLength();
  const w = widths[type];
  const n = Math.max(32, Math.ceil(length * 2.2));
  const samples = curve.getPoints(n);
  const pos = [];
  const idx = [];

  for (let i = 0; i < samples.length; i++) {
    const tangent = curve.getTangent(i / n).normalize();
    const side = new THREE.Vector3(-tangent.z, 0, tangent.x).multiplyScalar(w / 2);
    const a = samples[i].clone().add(side);
    const b = samples[i].clone().sub(side);
    pos.push(a.x, 0.17, a.z, b.x, 0.17, b.z);
    if (i < n) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }

  const roadGeom = new THREE.BufferGeometry();
  roadGeom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  roadGeom.setIndex(idx);
  roadGeom.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    color: roadColors[type],
    roughness: 0.94,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(roadGeom, mat);
  mesh.receiveShadow = true;
  mesh.userData = { points: pts.map((p) => p.clone()), type, curve, decor: [] };
  roadGroup.add(mesh);
  roadMeshes.push(mesh);

  const decor = mesh.userData.decor;

  // Continuous edge lines.
  for (const sideSign of [-1, 1]) {
    const edge = samples.map((p, i) => {
      const t = curve.getTangent(i / n);
      return new THREE.Vector3(p.x - t.z * w * 0.44 * sideSign, 0.205, p.z + t.x * w * 0.44 * sideSign);
    });
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(edge), edgeMat);
    roadGroup.add(line);
    decor.push(line);
  }

  // Dashed center line.
  const centerPts = samples.map((p) => new THREE.Vector3(p.x, 0.207, p.z));
  const center = new THREE.Line(new THREE.BufferGeometry().setFromPoints(centerPts), dashMat);
  center.computeLineDistances();
  roadGroup.add(center);
  decor.push(center);

  // Additional lane dashes for multi-lane highway.
  if (type === 'highway') {
    for (const offset of [-0.95, 0.95]) {
      const lane = samples.map((p, i) => {
        const t = curve.getTangent(i / n);
        return new THREE.Vector3(p.x - t.z * offset, 0.209, p.z + t.x * offset);
      });
      const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(lane), dashMat);
      ln.computeLineDistances();
      roadGroup.add(ln);
      decor.push(ln);
    }
  }

  // Reflective road studs along the edges (shared geometry and material).
  const step = Math.max(5, Math.floor(n / 24));
  for (let i = 4; i < samples.length; i += step) {
    const p = samples[i];
    const t = curve.getTangent(i / n);
    for (const s of [-1, 1]) {
      const stud = new THREE.Mesh(studGeom, studMat);
      stud.position.set(p.x - t.z * w * 0.44 * s, 0.23, p.z + t.x * w * 0.44 * s);
      roadGroup.add(stud);
      decor.push(stud);
    }
  }

  spent += length * costPerUnit[type];
  updateBudget();
  if (running && record) spawnVehicles();
}

function removeRoad(mesh) {
  saveUndo();
  disposeRoad(mesh);
  roadMeshes.splice(roadMeshes.indexOf(mesh), 1);
  if (selected === mesh) selected = null;
  spent = Math.max(0, spent - mesh.userData.curve.getLength() * costPerUnit[mesh.userData.type]);
  updateBudget();
  if (!roadMeshes.length) {
    clearVehicles();
    running = false;
    syncRunButton();
  } else if (running) {
    spawnVehicles();
  }
}

function finishRoad() {
  if (points.length >= 2) {
    addRoad(points, document.querySelector('#roadType').value, true);
  }
  points = [];
  clearPreview();
}

function setTool(t) {
  activeTool = t;
  document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('active', b.dataset.tool === t));
  setStatus(
    t === 'road' || t === 'curve'
      ? 'Click terrain to add road points. Right-click or press Esc to finish.'
      : t === 'delete'
        ? 'Click a road to delete it.'
        : 'Select mode: click a road to inspect it.'
  );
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
  return raycaster.intersectObject(ground)[0]?.point;
}

function drawPreview(cursorPoint = null) {
  clearPreview();
  if (!points.length) return;
  const pts = points.map((p) => new THREE.Vector3(p.x, 0.32, p.z));
  const linePts = cursorPoint ? [...pts, new THREE.Vector3(cursorPoint.x, 0.32, cursorPoint.z)] : pts;
  if (linePts.length > 1) {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(linePts), previewLineMat);
    previewGroup.add(line);
  }
  for (const p of pts) {
    const dot = new THREE.Mesh(previewDotGeom, previewDotMat);
    dot.position.copy(p);
    previewGroup.add(dot);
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
    const p = getGroundPoint(e);
    if (!p) return;
    points.push(new THREE.Vector3(p.x, 0, p.z));
    drawPreview(p);
    return;
  }
  setPointerFromEvent(e);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(roadMeshes, false)[0];
  if (hit) {
    const m = hit.object;
    if (activeTool === 'delete') {
      removeRoad(m);
      return;
    }
    selected = m;
    setStatus(
      `${m.userData.type.toUpperCase()} · ${m.userData.points.length} points · ${Math.round(m.userData.curve.getLength())} m`
    );
  } else {
    selected = null;
    if (activeTool === 'select') setStatus('No road selected.');
  }
});

renderer.domElement.addEventListener('pointermove', (e) => {
  if ((activeTool === 'road' || activeTool === 'curve') && points.length) {
    const p = getGroundPoint(e);
    if (p) drawPreview(p);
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
  redoStack.push(snapshot());
  rebuild(undoStack.pop());
  syncHistory();
}

function redo() {
  if (!redoStack.length) return;
  undoStack.push(snapshot());
  rebuild(redoStack.pop());
  syncHistory();
}

document.querySelector('#undo').onclick = undo;
document.querySelector('#redo').onclick = redo;
document.querySelector('#clear').onclick = () => {
  if (!roadMeshes.length) return;
  saveUndo();
  rebuild([]);
};

document.querySelector('#run').onclick = () => {
  if (!running && !roadMeshes.length) {
    setStatus('Build a road first to run traffic.');
    return;
  }
  running = !running;
  syncRunButton();
  if (running && !vehicles.length) spawnVehicles();
};

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  if (running) {
    for (const v of vehicles) {
      v.t = (v.t + 0.00042) % 1;
      const p = v.curve.getPointAt(v.t);
      const t = v.curve.getTangentAt(v.t);
      v.mesh.position.set(p.x, 0.47, p.z);
      v.mesh.rotation.y = Math.atan2(t.x, t.z);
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

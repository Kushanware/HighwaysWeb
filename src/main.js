import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import './style.css';
import { AssetManager } from './assets/AssetManager.js';
import { EnvironmentManager } from './assets/EnvironmentAssets.js';
import {
  createAsphaltTextures,
  createShoulderTexture,
  createTerrainTextures,
  createWaterBumpTexture,
} from './assets/ProceduralTextures.js';
import { VehicleFactory } from './assets/VehicleAssets.js';
import { CameraController } from './camera/CameraController.js';
import { DEFAULT_QUALITY, getGraphicsPreset } from './config/graphics.js';
import { SimulationClock } from './core/clock.js';
import { CommandHistory, createSnapshotCommand } from './core/commands.js';
import { deserializeMap, serializeMap } from './maps/schema.js';
import { listRoadPresets } from './road/catalogue.js';
import { MIN_POINT_SPACING, PREVIEW_Y, getRoadSpec } from './road/constants.js';
import { canJoinRoads, createParallelRoadPoints, joinRoads, splitRoadAtDistance } from './road/editingTools.js';
import { buildRoadCurve, calculateRoadEdges, validateRoadCurve } from './road/geometry.js';
import { getZoomAwareSnapTolerance, snapAngleGuide, snapPointToRoad } from './road/intersections.js';
import { RoadNetwork } from './road/network.js';
import { validateNetwork } from './road/validator.js';
import { TrafficManager } from './traffic/TrafficManager.js';
import { RoadInspector } from './ui/RoadInspector.js';

const MAP_STORAGE_KEY = 'highwaysWeb.savedMap.v1';

const host = document.querySelector('#canvas');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xcab98a);
scene.fog = new THREE.FogExp2(0xcab98a, 0.005);

const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 420);
camera.position.set(31, 36, 34);

let currentPreset = getGraphicsPreset(DEFAULT_QUALITY);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, currentPreset.maxPixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = currentPreset.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
host.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxPolarAngle = Math.PI * 0.47;
controls.minDistance = 8;
controls.maxDistance = 125;

// Keyboard camera navigation (WASD + Q/E + Shift) paired harmoniously with OrbitControls.
const cameraController = new CameraController(camera, controls, {
  baseSpeed: 28,
  boostMultiplier: 2.4,
  verticalSpeed: 19,
});

// Balanced daylight hemisphere + warm directional sun + cool rim bounce.
const hemiLight = new THREE.HemisphereLight(0xfff4dc, 0x5c5c46, 1.9);
scene.add(hemiLight);

const sun = new THREE.DirectionalLight(0xffebc4, 2.9);
sun.position.set(-34, 58, 30);
sun.castShadow = currentPreset.shadows;
sun.shadow.mapSize.set(currentPreset.shadowMapSize, currentPreset.shadowMapSize);
Object.assign(sun.shadow.camera, { left: -68, right: 68, top: 68, bottom: -68, near: 1, far: 150 });
sun.shadow.bias = -0.0003;
sun.shadow.normalBias = 0.025;
scene.add(sun);

const fillLight = new THREE.DirectionalLight(0xaecbe8, 0.48);
fillLight.position.set(42, 26, -34);
scene.add(fillLight);

// Reusable 3D Asset Pipeline (supports GLB/GLTF drop-in + procedural fallbacks).
const assetManager = new AssetManager();
const vehicleFactory = new VehicleFactory();
vehicleFactory.registerWithAssetManager(assetManager);

// Terrain with rich meadow/soil color + roughness textures.
const terrainTextures = createTerrainTextures(currentPreset.terrainTexSize, currentPreset.anisotropy);
assetManager.registerTexture(terrainTextures.map);
assetManager.registerTexture(terrainTextures.roughnessMap);

const groundMat = new THREE.MeshStandardMaterial({
  map: terrainTextures.map,
  roughnessMap: terrainTextures.roughnessMap,
  roughness: 1,
});
const ground = new THREE.Mesh(new THREE.PlaneGeometry(180, 180, 1, 1), groundMat);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Shallow irregular lake with layered wet/dry shoreline and subtle ripple bump map.
const waterShape = new THREE.Shape();
waterShape.moveTo(-15, -5);
waterShape.bezierCurveTo(-8, -15, 8, -18, 18, -12);
waterShape.bezierCurveTo(30, -5, 32, 8, 23, 17);
waterShape.bezierCurveTo(15, 25, -2, 20, -12, 13);
waterShape.bezierCurveTo(-22, 7, -22, 0, -15, -5);
const lakeGeom = new THREE.ShapeGeometry(waterShape, 40);

const shoreOuter = new THREE.Mesh(
  lakeGeom,
  new THREE.MeshStandardMaterial({ color: 0xb7a675, roughness: 0.96 })
);
shoreOuter.rotation.x = -Math.PI / 2;
shoreOuter.position.set(24, 0.045, 24);
shoreOuter.scale.set(1.31, 0.79, 1.31);
shoreOuter.receiveShadow = true;
scene.add(shoreOuter);

const shoreWet = new THREE.Mesh(
  lakeGeom,
  new THREE.MeshStandardMaterial({ color: 0x8d825a, roughness: 0.78 })
);
shoreWet.rotation.x = -Math.PI / 2;
shoreWet.position.set(24, 0.06, 24);
shoreWet.scale.set(1.23, 0.74, 1.23);
shoreWet.receiveShadow = true;
scene.add(shoreWet);

const waterBump = createWaterBumpTexture(256);
assetManager.registerTexture(waterBump);
const lakeMat = new THREE.MeshPhysicalMaterial({
  color: 0x267c91,
  roughness: 0.22,
  metalness: 0.06,
  clearcoat: currentPreset.waterClearcoat,
  clearcoatRoughness: 0.18,
  bumpMap: waterBump,
  bumpScale: 0.03,
});
const lake = new THREE.Mesh(lakeGeom, lakeMat);
lake.rotation.x = -Math.PI / 2;
lake.position.set(24, 0.08, 24);
lake.scale.set(1.18, 0.7, 1.18);
lake.receiveShadow = true;
scene.add(lake);

// Subtle natural field & meadow patches.
const patchGeom = new THREE.CircleGeometry(1, 40);
function addPatch(x, z, sx, sz, color, rot = 0) {
  const m = new THREE.Mesh(
    patchGeom,
    new THREE.MeshStandardMaterial({
      color,
      roughness: 1,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    })
  );
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = rot;
  m.position.set(x, 0.038, z);
  m.scale.set(sx, sz, 1);
  scene.add(m);
}
addPatch(-27, 8, 15, 22, 0x8f9354, 0.4);
addPatch(4, -29, 20, 13, 0x9c8b56, -0.3);
addPatch(36, -15, 16, 11, 0x8a9252, 0.2);
addPatch(-24, -20, 14, 12, 0x9b925a, -0.2);
addPatch(0, 0, 16, 13, 0x9f9964, 0.1);

// Environment manager: instanced vegetation (oak, pine, bush, grass, rock),
// buildings (house, commercial, industrial, warehouse, roadside), lake-safe fences,
// and dynamic roadside props (streetlights, signs, utility poles, visual-only traffic lights).
const envManager = new EnvironmentManager(scene, assetManager);
envManager.populate({ seed: 4207 });
envManager.applyQualityPreset(currentPreset);

// Road network, textured PBR road materials, preview overlays, and vehicles.
const networkRoot = new THREE.Group();
scene.add(networkRoot);
const network = new RoadNetwork(networkRoot);

const asphaltHighway = createAsphaltTextures('#353c47', currentPreset.asphaltTexSize, currentPreset.anisotropy);
const asphaltAvenue = createAsphaltTextures('#424952', currentPreset.asphaltTexSize, currentPreset.anisotropy);
const asphaltStreet = createAsphaltTextures('#52585d', currentPreset.asphaltTexSize, currentPreset.anisotropy);
const shoulderTex = createShoulderTexture(128, currentPreset.anisotropy);
for (const maps of [asphaltHighway, asphaltAvenue, asphaltStreet]) {
  assetManager.registerTexture(maps.map);
  assetManager.registerTexture(maps.bumpMap);
  assetManager.registerTexture(maps.roughnessMap);
}
assetManager.registerTexture(shoulderTex);
network.setRoadTextures(
  {
    highway: asphaltHighway,
    avenue: asphaltAvenue,
    street: asphaltStreet,
  },
  shoulderTex
);

const vehicleGroup = new THREE.Group();
scene.add(vehicleGroup);

const trafficManager = new TrafficManager({
  vehicleGroup,
  assetManager,
  roadNetwork: network,
  seed: 1337,
});

const simClock = new SimulationClock({ fixedDt: 1 / 60, maxFrameDt: 0.05, maxStepsPerFrame: 6 });
const commandHistory = new CommandHistory({ maxDepth: 40 });

const previewGroup = new THREE.Group();
scene.add(previewGroup);

const selectionGroup = new THREE.Group();
scene.add(selectionGroup);
const selectionLineMat = new THREE.LineBasicMaterial({ color: 0x00d1ff, depthTest: false });
selectionGroup.renderOrder = 8;

// Populate the bottom toolbar preset dropdown dynamically from the road catalogue.
const roadTypeSelect = document.querySelector('#roadType');
for (const preset of listRoadPresets()) {
  const opt = document.createElement('option');
  opt.value = preset.id;
  opt.textContent = `${preset.label} · ${preset.defaultForwardLanes}+${preset.defaultReverseLanes}`;
  if (preset.id === 'highway') opt.selected = true;
  roadTypeSelect.appendChild(opt);
}

const previewLineMat = new THREE.LineBasicMaterial({ color: 0x1676e5 });
const previewInvalidLineMat = new THREE.LineBasicMaterial({ color: 0xe53935 });
const previewDotGeom = new THREE.SphereGeometry(0.24, 10, 8);
const previewDotMat = new THREE.MeshBasicMaterial({ color: 0x1676e5 });
const previewInvalidDotMat = new THREE.MeshBasicMaterial({ color: 0xe53935 });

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

let activeTool = 'select';
let points = [];
let selectedRoadId = null;
let activeSnap = null;

function setStatus(s) {
  document.querySelector('#status').textContent = s;
}

function updateBudget() {
  document.querySelector('#spent').textContent = '$' + Math.round(network.spent).toLocaleString('en-US');
  document.querySelector('#meter').style.width = Math.min(100, (network.spent / 6400) * 100) + '%';
}

function syncRunButton() {
  document.querySelector('#run').textContent = trafficManager.running ? 'Ⅱ Pause traffic' : '▶ Run traffic';
}

function syncHistory() {
  document.querySelector('#undo').disabled = !commandHistory.canUndo();
  document.querySelector('#redo').disabled = !commandHistory.canRedo();
}

function syncEnvironmentToNetwork() {
  envManager.updateRoadClearance(network.getRoadList(), network.junctions);
  trafficManager.rebuild();
  simClock.setPaused(!trafficManager.running);
  syncRunButton();
}

function captureNetworkSnapshot() {
  return serializeMap(network, { name: 'Working Map', seed: trafficManager.rng.initialSeed });
}

function findJoinCandidate(road) {
  if (!road) return null;
  for (const other of network.getRoadList()) {
    if (other.id === road.id) continue;
    if (canJoinRoads(road, other).compatible) return other;
  }
  return null;
}

function clearSelectionHighlight() {
  while (selectionGroup.children.length) {
    const child = selectionGroup.children.pop();
    if (child.geometry) child.geometry.dispose();
  }
}

function updateSelectionHighlight() {
  clearSelectionHighlight();
  const road = selectedRoadId ? network.getRoad(selectedRoadId) : null;
  if (!road || !road.samples || road.samples.length < 2) return;
  const width = road.crossSection?.totalWidth ?? getRoadSpec(road.type).width;
  const { left, right } = calculateRoadEdges(road.samples, width + 0.35);
  const y = PREVIEW_Y - 0.04;
  for (const edge of [left, right]) {
    const pts = edge.map((p) => new THREE.Vector3(p.x, y, p.z));
    selectionGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), selectionLineMat));
  }
}

function syncInspector() {
  const road = selectedRoadId ? network.getRoad(selectedRoadId) : null;
  if (!road) {
    selectedRoadId = null;
    roadInspector.hide();
    clearSelectionHighlight();
    return;
  }
  const canJoin = Boolean(findJoinCandidate(road));
  roadInspector.update(road, { canJoin });
  updateSelectionHighlight();
}

const roadInspector = new RoadInspector(document.querySelector('#roadInspector'), {
  onClose: () => {
    selectedRoadId = null;
    syncInspector();
  },
  onChangeProperties: (roadId, patch) => {
    const cmd = createSnapshotCommand(
      `edit:${roadId}`,
      captureNetworkSnapshot,
      applyNetworkSnapshot,
      () => network.updateRoadProperties(roadId, patch)
    );
    if (commandHistory.execute(cmd)) {
      updateBudget();
      syncHistory();
      syncEnvironmentToNetwork();
      syncInspector();
      const updated = network.getRoad(roadId);
      if (updated) {
        setStatus(
          formatNetworkSummary(
            `Updated ${updated.id} → ${getRoadSpec(updated.type).label} (${updated.forwardLanes}+${updated.reverseLanes})`
          )
        );
      }
    }
  },
  onFlip: (roadId) => {
    const cmd = createSnapshotCommand(
      `flip:${roadId}`,
      captureNetworkSnapshot,
      applyNetworkSnapshot,
      () => network.flipRoadDirection(roadId)
    );
    if (commandHistory.execute(cmd)) {
      syncHistory();
      syncEnvironmentToNetwork();
      syncInspector();
      setStatus(`Flipped direction of ${roadId}.`);
    }
  },
  onSplit: (roadId) => {
    const road = network.getRoad(roadId);
    if (!road) return;
    const split = splitRoadAtDistance(road, road.length * 0.5);
    if (!split) {
      setStatus('Road is too short to split.');
      return;
    }
    let firstId = null;
    const cmd = createSnapshotCommand(
      `split:${roadId}`,
      captureNetworkSnapshot,
      applyNetworkSnapshot,
      () => {
        const overrides = {
          forwardLanes: road.forwardLanes,
          reverseLanes: road.reverseLanes,
          laneWidth: road.laneWidth,
        };
        const rType = road.type;
        const rMode = road.curveMode;
        network.removeRoad(roadId);
        const r1 = network.addRoad(split.firstPoints, rType, rMode, null, overrides);
        const r2 = network.addRoad(split.secondPoints, rType, rMode, null, overrides);
        firstId = r1?.id || r2?.id || null;
        return Boolean(r1 && r2);
      }
    );
    if (commandHistory.execute(cmd)) {
      selectedRoadId = firstId;
      updateBudget();
      syncHistory();
      syncEnvironmentToNetwork();
      syncInspector();
      setStatus(`Split ${roadId} into two connected segments.`);
    }
  },
  onJoin: (roadId) => {
    const road = network.getRoad(roadId);
    const other = findJoinCandidate(road);
    if (!road || !other) {
      setStatus('No compatible adjacent road to join.');
      return;
    }
    const merged = joinRoads(road, other);
    if (!merged) {
      setStatus('Could not join selected roads.');
      return;
    }
    let joinedId = null;
    const cmd = createSnapshotCommand(
      `join:${roadId}+${other.id}`,
      captureNetworkSnapshot,
      applyNetworkSnapshot,
      () => {
        network.removeRoad(road.id);
        network.removeRoad(other.id);
        const created = network.addRoad(merged.points, merged.type, merged.curveMode, null, {
          forwardLanes: merged.forwardLanes,
          reverseLanes: merged.reverseLanes,
          laneWidth: merged.laneWidth,
        });
        joinedId = created?.id || null;
        return Boolean(created);
      }
    );
    if (commandHistory.execute(cmd)) {
      selectedRoadId = joinedId;
      updateBudget();
      syncHistory();
      syncEnvironmentToNetwork();
      syncInspector();
      setStatus(`Joined roads into ${joinedId}.`);
    }
  },
  onParallel: (roadId) => {
    const road = network.getRoad(roadId);
    if (!road) return;
    const offset = (road.crossSection?.totalWidth ?? 4.0) + 3.2;
    const parallel = createParallelRoadPoints(road, offset);
    if (!parallel.valid) {
      setStatus(`Parallel road rejected: ${parallel.reason}`);
      return;
    }
    let parallelId = null;
    const cmd = createSnapshotCommand(
      `parallel:${roadId}`,
      captureNetworkSnapshot,
      applyNetworkSnapshot,
      () => {
        const created = network.addRoad(parallel.points, road.type, road.curveMode, null, {
          forwardLanes: road.forwardLanes,
          reverseLanes: road.reverseLanes,
          laneWidth: road.laneWidth,
        });
        parallelId = created?.id || null;
        return Boolean(created);
      }
    );
    if (commandHistory.execute(cmd)) {
      selectedRoadId = parallelId;
      updateBudget();
      syncHistory();
      syncEnvironmentToNetwork();
      syncInspector();
      setStatus(`Created parallel road ${parallelId} (+${offset.toFixed(1)}m).`);
    }
  },
  onDelete: (roadId) => {
    const cmd = createSnapshotCommand(
      `delete:${roadId}`,
      captureNetworkSnapshot,
      applyNetworkSnapshot,
      () => network.removeRoad(roadId)
    );
    if (commandHistory.execute(cmd)) {
      if (selectedRoadId === roadId) selectedRoadId = null;
      updateBudget();
      syncHistory();
      syncEnvironmentToNetwork();
      syncInspector();
      setStatus(formatNetworkSummary('Road deleted'));
    }
  },
});

function applyNetworkSnapshot(mapData) {
  deserializeMap(mapData, network);
  updateBudget();
  syncEnvironmentToNetwork();
  syncInspector();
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
  snapRingMat.color.setHex(activeSnap.type === 'endpoint' ? 0x22e58b : 0x00d1ff);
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
  const camDist = camera.position.distanceTo(controls.target);
  const tolerance = getZoomAwareSnapTolerance(camDist);
  const roadSnap = snapPointToRoad(rawPoint, network.getRoadList(), { tolerance });
  if (roadSnap.snapped || !points.length) return roadSnap;

  const angleSnap = snapAngleGuide(points[points.length - 1], rawPoint, {
    stepDeg: 15,
    toleranceDeg: 4,
  });
  if (angleSnap.snapped) {
    return {
      snapped: false,
      angleSnapped: true,
      angleDeg: angleSnap.angleDeg,
      point: angleSnap.point,
      type: null,
      roadId: null,
      roadDist: 0,
      dist: 0,
    };
  }
  return roadSnap;
}

function drawPreview(cursorPoint = null) {
  clearPreview();
  if (!points.length) return;

  const previewPts = cursorPoint
    ? [...points, new THREE.Vector3(cursorPoint.x, 0, cursorPoint.z)]
    : points;

  const type = document.querySelector('#roadType').value;
  const curveMode = activeTool === 'road' ? 'road' : 'curve';
  const validation = validateRoadCurve(previewPts, type, curveMode);

  if (previewPts.length >= 2) {
    const curve = buildRoadCurve(previewPts, curveMode);
    if (curve) {
      const len = curve.getLength();
      const sampled = curve.getPoints(Math.max(12, Math.ceil(len * 1.4)));
      const linePts = sampled.map((p) => new THREE.Vector3(p.x, PREVIEW_Y, p.z));
      previewGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(linePts),
          validation.valid ? previewLineMat : previewInvalidLineMat
        )
      );
    }
  }

  for (const p of points) {
    const dot = new THREE.Mesh(
      previewDotGeom,
      validation.valid ? previewDotMat : previewInvalidDotMat
    );
    dot.position.set(p.x, PREVIEW_Y, p.z);
    previewGroup.add(dot);
  }

  if (!validation.valid && validation.reason) {
    setStatus(`Invalid curve: ${validation.reason}`);
  }
}

function finishRoad() {
  if (points.length >= 2) {
    const type = document.querySelector('#roadType').value;
    const curveMode = activeTool === 'road' ? 'road' : 'curve';
    const ptsCopy = points.map((p) => p.clone());
    const validation = validateRoadCurve(ptsCopy, type, curveMode);

    if (!validation.valid) {
      setStatus(`Road rejected: ${validation.reason}`);
      points = [];
      clearPreview();
      updateSnapIndicator(null);
      return;
    }

    let createdRoad = null;

    const cmd = createSnapshotCommand(
      `add:${type}`,
      captureNetworkSnapshot,
      applyNetworkSnapshot,
      () => {
        createdRoad = network.addRoad(ptsCopy, type, curveMode);
        return Boolean(createdRoad);
      }
    );

    const applied = commandHistory.execute(cmd);
    if (applied && createdRoad) {
      updateBudget();
      syncHistory();
      syncEnvironmentToNetwork();
      setStatus(
        formatNetworkSummary(`Built ${getRoadSpec(type).label} (${Math.round(createdRoad.length)} m)`)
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

function applyQuality(qualityId) {
  currentPreset = getGraphicsPreset(qualityId);
  renderer.setPixelRatio(Math.min(devicePixelRatio, currentPreset.maxPixelRatio));
  renderer.shadowMap.enabled = currentPreset.shadows;
  sun.castShadow = currentPreset.shadows;
  if (sun.shadow.mapSize.x !== currentPreset.shadowMapSize) {
    sun.shadow.mapSize.set(currentPreset.shadowMapSize, currentPreset.shadowMapSize);
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
  }
  scene.fog.density = currentPreset.fogDensity;
  lakeMat.clearcoat = currentPreset.waterClearcoat;
  envManager.applyQualityPreset(currentPreset);
  setStatus(`Graphics quality set to ${currentPreset.label}.`);
}

document.querySelector('#quality').addEventListener('change', (e) => {
  applyQuality(e.target.value);
});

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
      const cmd = createSnapshotCommand(
        `delete:${roadId}`,
        captureNetworkSnapshot,
        applyNetworkSnapshot,
        () => network.removeRoad(roadId)
      );
      if (commandHistory.execute(cmd)) {
        if (selectedRoadId === roadId) selectedRoadId = null;
        updateBudget();
        syncHistory();
        syncEnvironmentToNetwork();
        syncInspector();
        setStatus(formatNetworkSummary('Road deleted'));
      }
      return;
    }

    selectedRoadId = roadId;
    syncInspector();
    const road = network.getRoad(roadId);
    if (road) {
      const jCount = road.connectedJunctionIds.length;
      setStatus(
        `${road.id} · ${getRoadSpec(road.type).label} (${road.forwardLanes}+${road.reverseLanes}) · ${Math.round(road.length)} m · ${jCount} junction${jCount === 1 ? '' : 's'}`
      );
    }
  } else {
    selectedRoadId = null;
    syncInspector();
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
    if (snap.angleSnapped) {
      setStatus(`Angle guide: ${snap.angleDeg}°`);
    }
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
  if (!commandHistory.undo()) return;
  syncHistory();
  setStatus(formatNetworkSummary('Undid last action'));
}

function redo() {
  if (!commandHistory.redo()) return;
  syncHistory();
  setStatus(formatNetworkSummary('Redid action'));
}

function readSavedRevision() {
  try {
    const raw = localStorage.getItem(MAP_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    return Number.isInteger(parsed?.metadata?.revision) ? parsed.metadata.revision : 0;
  } catch {
    return 0;
  }
}

function saveMapToStorage() {
  try {
    if (points.length >= 2) {
      setStatus('Finish or cancel the active preview road before saving.');
      return false;
    }
    const nextRevision = readSavedRevision() + 1;
    const payload = serializeMap(network, {
      name: 'Saved Map',
      savedAt: new Date().toISOString(),
      revision: nextRevision,
      seed: trafficManager.rng.initialSeed,
    });
    const encoded = JSON.stringify(payload);
    localStorage.setItem(MAP_STORAGE_KEY, encoded);

    // Read-back verification ensures the latest revision actually persisted.
    const verified = JSON.parse(localStorage.getItem(MAP_STORAGE_KEY) || 'null');
    if (!verified || verified.metadata?.revision !== nextRevision) {
      setStatus('Save verification failed — storage did not persist the latest revision.');
      return false;
    }

    setStatus(
      `Saved rev #${nextRevision} (${payload.roads.length} road${payload.roads.length === 1 ? '' : 's'}, $${Math.round(network.spent).toLocaleString('en-US')}).`
    );
    return true;
  } catch (err) {
    setStatus(`Save failed: ${err.message}`);
    return false;
  }
}

function loadMapFromStorage() {
  try {
    const raw = localStorage.getItem(MAP_STORAGE_KEY);
    if (!raw) {
      setStatus('No saved map found in browser storage.');
      return false;
    }
    const parsed = JSON.parse(raw);
    let loadedData = null;
    const cmd = createSnapshotCommand(
      'load-map',
      captureNetworkSnapshot,
      applyNetworkSnapshot,
      () => {
        const res = deserializeMap(parsed, network);
        if (!res.ok) return false;
        loadedData = res.data;
        return true;
      }
    );
    if (!commandHistory.execute(cmd)) {
      setStatus('Saved map is invalid or corrupted.');
      return false;
    }
    points = [];
    clearPreview();
    updateSnapIndicator(null);
    updateBudget();
    syncHistory();
    syncEnvironmentToNetwork();
    const rev = loadedData?.metadata?.revision ?? 1;
    setStatus(
      formatNetworkSummary(`Loaded rev #${rev} (${network.roads.size} road${network.roads.size === 1 ? '' : 's'})`)
    );
    return true;
  } catch (err) {
    setStatus(`Load failed: ${err.message}`);
    return false;
  }
}

document.querySelector('#undo').onclick = undo;
document.querySelector('#redo').onclick = redo;
document.querySelector('#saveMap').onclick = saveMapToStorage;
document.querySelector('#loadMap').onclick = loadMapFromStorage;
document.querySelector('#clear').onclick = () => {
  if (!network.roads.size) return;
  const cmd = createSnapshotCommand(
    'clear',
    captureNetworkSnapshot,
    applyNetworkSnapshot,
    () => {
      network.clear();
      return true;
    }
  );
  if (commandHistory.execute(cmd)) {
    selectedRoadId = null;
    updateBudget();
    syncHistory();
    syncEnvironmentToNetwork();
    syncInspector();
    setStatus('All roads and junctions cleared.');
  }
};

document.querySelector('#run').onclick = () => {
  if (!trafficManager.running && !network.roads.size) {
    setStatus('Build a road first to run traffic.');
    return;
  }
  if (trafficManager.running) {
    trafficManager.pause();
    simClock.setPaused(true);
    setStatus('Traffic paused.');
  } else {
    trafficManager.start();
    simClock.setPaused(false);
    const s = trafficManager.getStats();
    setStatus(`Traffic running · ${s.activeVehicles} vehicles · ${s.junctionsControlled} controlled junctions`);
  }
  syncRunButton();
};

const frameClock = new THREE.Clock();
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, frameClock.getDelta());

  cameraController.update(dt);
  controls.update();

  if (currentPreset.waterAnimated) {
    waterBump.offset.x = (waterBump.offset.x + dt * 0.015) % 1;
    waterBump.offset.y = (waterBump.offset.y + dt * 0.008) % 1;
  }

  if (snapGroup.visible) {
    const pulse = 1 + Math.sin(performance.now() * 0.008) * 0.14;
    snapRing.scale.set(pulse, pulse, 1);
  }

  simClock.advance(dt, (fixedDt) => {
    trafficManager.update(fixedDt);
  });
  renderer.render(scene, camera);
}
animate();

// Expose read-only diagnostics helper for browser inspection without touching internals.
window.__highwaysWeb = {
  getState: () => ({
    roads: network.roads.size,
    junctions: network.junctions.length,
    presetCount: listRoadPresets().length,
    spent: Math.round(network.spent),
    ticks: simClock.tickCount,
    traffic: trafficManager.getStats(),
    validation: validateNetwork(network.getRoadList(), network.junctions, trafficManager.laneManager),
    canUndo: commandHistory.canUndo(),
    canRedo: commandHistory.canRedo(),
  }),
};

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

setTool('select');
updateBudget();
syncHistory();

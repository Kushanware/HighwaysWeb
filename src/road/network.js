import * as THREE from 'three';
import { computeRoadCost, getRoadPreset, listRoadPresets } from './catalogue.js';
import { clampLaneCount } from './crossSection.js';
import {
  CROSSWALK_DEPTH,
  CROSSWALK_GAP,
  STOP_LINE_OFFSET,
  STUD_Y,
  buildRoadSpec,
  getRoadSpec,
} from './constants.js';
import {
  buildRoadCurve,
  buildRoadGeometry,
  sampleRoadPath,
  sanitizeControlPoints,
  validateRoadCurve,
} from './geometry.js';
import {
  detectFourWayJunctions,
  detectRoadIntersections,
  detectTJunctions,
} from './intersections.js';
import { generateJunctionGeometry } from './junctionMesh.js';
import { generateJunctionMarkings, generateRoadMarkings } from './markings.js';

function serializeTrims(trims) {
  if (!trims || !trims.length) return '';
  return trims
    .map(([s, e]) => `${s.toFixed(2)}:${e.toFixed(2)}`)
    .sort()
    .join(',');
}

function serializeJunctionSignature(junction) {
  const armSig = junction.arms
    .map((a) => `${a.roadId}:${a.travelSign}:${a.mouthDist.toFixed(2)}:${a.width}`)
    .sort()
    .join(';');
  return `${junction.type}|${armSig}`;
}

function disposeObjectMeshes(entry) {
  if (!entry) return;
  for (const mesh of entry.meshes) {
    if (mesh.parent) mesh.parent.remove(mesh);
    if (mesh.geometry) mesh.geometry.dispose();
  }
  entry.meshes = [];
}

/**
 * Manages the full road network, incremental intersection/junction rebuilding,
 * shared materials, instanced road studs, undo/redo snapshots, and connected
 * route metadata for vehicles.
 */
export class RoadNetwork {
  constructor(parentGroup) {
    this.root = parentGroup;
    this.roadGroup = new THREE.Group();
    this.junctionGroup = new THREE.Group();
    this.markingsGroup = new THREE.Group();
    this.root.add(this.roadGroup, this.junctionGroup, this.markingsGroup);

    this.roads = new Map(); // roadId -> road record
    this.junctions = [];
    this.roadRenderCache = new Map(); // roadId -> { trimSig, meshes, spans, studPositions }
    this.junctionRenderCache = new Map(); // junctionId -> { sig, meshes }

    this.nextRoadId = 1;
    this.spent = 0;

    // Shared material cache to minimize state switches and draw overhead.
    this.deckMaterials = new Map();
    this.shoulderMaterials = new Map();
    this.edgeMaterials = new Map();
    this.centerMaterials = new Map();

    this.whiteDetailMat = new THREE.MeshStandardMaterial({
      color: 0xf0ece0,
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.laneDashMat = new THREE.MeshStandardMaterial({
      color: 0xe6e2d4,
      roughness: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    // Single InstancedMesh for all reflective road studs across the entire map.
    this.studGeom = new THREE.SphereGeometry(0.055, 5, 4);
    this.studMat = new THREE.MeshBasicMaterial({ color: 0xe7d9a5 });
    this.studMesh = null;
    this.studDummy = new THREE.Object3D();

    this.asphaltTextures = new Map();
    this.shoulderTexture = null;
  }

  /**
   * Apply procedural or loaded PBR textures onto cached road deck and shoulder
   * materials without touching any road geometry or junction topology.
   */
  setRoadTextures(asphaltMapsByType = {}, shoulderMap = null) {
    this.shoulderTexture = shoulderMap;
    for (const [type, maps] of Object.entries(asphaltMapsByType)) {
      this.asphaltTextures.set(type, maps);
    }

    // Apply matching category asphalt & shoulder textures across ALL catalogue presets.
    for (const preset of listRoadPresets()) {
      const maps = this._resolveAsphaltMaps(preset);
      if (maps) {
        const mat = this._getDeckMaterial(preset.id);
        mat.color.setHex(0xffffff);
        mat.map = maps.map || null;
        mat.bumpMap = maps.bumpMap || null;
        mat.bumpScale = 0.025;
        mat.roughnessMap = maps.roughnessMap || null;
        mat.roughness = 0.95;
        mat.needsUpdate = true;
      }
      if (shoulderMap) {
        const sMat = this._getShoulderMaterial(preset.id);
        sMat.map = shoulderMap;
        sMat.roughness = 0.98;
        sMat.needsUpdate = true;
      }
    }
  }

  _resolveAsphaltMaps(preset) {
    if (this.asphaltTextures.has(preset.id)) return this.asphaltTextures.get(preset.id);
    if (preset.category === 'highway') return this.asphaltTextures.get('highway') || null;
    if (preset.category === 'arterial' || preset.category === 'collector') {
      return this.asphaltTextures.get('avenue') || null;
    }
    return this.asphaltTextures.get('street') || null;
  }

  _buildRoadAttributes(type, length, overrides = {}) {
    const preset = getRoadPreset(type);
    const hasFwd = overrides.forwardLanes !== undefined && overrides.forwardLanes !== null;
    const hasRev = overrides.reverseLanes !== undefined && overrides.reverseLanes !== null;
    let forwardLanes = hasFwd ? clampLaneCount(overrides.forwardLanes) : preset.defaultForwardLanes;
    let reverseLanes = hasRev ? clampLaneCount(overrides.reverseLanes) : preset.defaultReverseLanes;
    if (forwardLanes + reverseLanes < 1) forwardLanes = 1;
    const laneWidth =
      Number.isFinite(overrides.laneWidth) && overrides.laneWidth > 0
        ? overrides.laneWidth
        : preset.laneWidth;

    const spec = buildRoadSpec(type, { forwardLanes, reverseLanes, laneWidth });
    return {
      spec,
      crossSection: spec.crossSection,
      forwardLanes: spec.crossSection.forwardLanes,
      reverseLanes: spec.crossSection.reverseLanes,
      laneWidth: spec.crossSection.laneWidth,
      cost: computeRoadCost(preset, length, spec.crossSection.forwardLanes, spec.crossSection.reverseLanes),
    };
  }

  _getDeckMaterial(type) {
    if (!this.deckMaterials.has(type)) {
      const spec = getRoadSpec(type);
      this.deckMaterials.set(
        type,
        new THREE.MeshStandardMaterial({
          color: spec.color,
          roughness: 0.92,
          metalness: 0.02,
        })
      );
    }
    return this.deckMaterials.get(type);
  }

  _getShoulderMaterial(type) {
    if (!this.shoulderMaterials.has(type)) {
      const spec = getRoadSpec(type);
      this.shoulderMaterials.set(
        type,
        new THREE.MeshStandardMaterial({
          color: spec.shoulderColor,
          roughness: 0.98,
        })
      );
    }
    return this.shoulderMaterials.get(type);
  }

  _getEdgeMaterial(type) {
    if (!this.edgeMaterials.has(type)) {
      const spec = getRoadSpec(type);
      this.edgeMaterials.set(
        type,
        new THREE.MeshStandardMaterial({
          color: spec.edgeColor,
          roughness: 0.8,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
    }
    return this.edgeMaterials.get(type);
  }

  _getCenterMaterial(type) {
    if (!this.centerMaterials.has(type)) {
      const spec = getRoadSpec(type);
      this.centerMaterials.set(
        type,
        new THREE.MeshStandardMaterial({
          color: spec.centerColor,
          roughness: 0.78,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
    }
    return this.centerMaterials.get(type);
  }

  recalcSpent() {
    let total = 0;
    for (const road of this.roads.values()) total += road.cost;
    this.spent = total;
  }

  /**
   * Create a road record from control points without rebuilding unrelated roads.
   */
  addRoad(points, type, curveMode = 'curve', explicitId = null, overrides = {}) {
    const cleanPts = sanitizeControlPoints(points);
    if (cleanPts.length < 2) return null;

    const curve = buildRoadCurve(cleanPts, curveMode);
    if (!curve) return null;
    const length = curve.getLength();
    if (length < 0.5) return null;

    const samples = sampleRoadPath(curve, length);
    const id = explicitId || `road_${this.nextRoadId++}`;
    const attrs = this._buildRoadAttributes(type, length, overrides);

    const road = {
      id,
      type,
      curveMode,
      points: cleanPts.map((p) => p.clone()),
      curve,
      length,
      samples,
      elevationLevel: overrides.elevationLevel ?? 0,
      ...attrs,
      spans: [],
      connectedJunctionIds: [],
    };

    this.roads.set(id, road);
    this.recalcSpent();
    this.rebuildAffectedJunctions(new Set([id]), true);
    return road;
  }

  /**
   * Non-destructively update road preset, directional lane counts, or lane width
   * while preserving the stable logical `road.id`.
   */
  updateRoadProperties(roadId, patch = {}) {
    const road = this.roads.get(roadId);
    if (!road || !patch || typeof patch !== 'object') return false;

    const nextType = patch.type ?? road.type;
    const typeChanged = nextType !== road.type;
    const preset = getRoadPreset(nextType);

    let nextFwd =
      patch.forwardLanes !== undefined
        ? clampLaneCount(patch.forwardLanes)
        : typeChanged && patch.reverseLanes === undefined
          ? preset.defaultForwardLanes
          : road.forwardLanes;
    let nextRev =
      patch.reverseLanes !== undefined
        ? clampLaneCount(patch.reverseLanes)
        : typeChanged && patch.forwardLanes === undefined
          ? preset.defaultReverseLanes
          : road.reverseLanes;

    if (nextFwd + nextRev < 1) return false;

    const nextLaneWidth =
      patch.laneWidth !== undefined && Number.isFinite(patch.laneWidth) && patch.laneWidth > 0
        ? patch.laneWidth
        : typeChanged
          ? preset.laneWidth
          : road.laneWidth;

    const noOp =
      nextType === road.type &&
      nextFwd === road.forwardLanes &&
      nextRev === road.reverseLanes &&
      Math.abs(nextLaneWidth - road.laneWidth) < 1e-6;
    if (noOp) return false;

    const attrs = this._buildRoadAttributes(nextType, road.length, {
      forwardLanes: nextFwd,
      reverseLanes: nextRev,
      laneWidth: nextLaneWidth,
    });

    road.type = nextType;
    Object.assign(road, attrs);
    this.recalcSpent();
    this.rebuildAffectedJunctions(new Set([roadId]), true);
    return true;
  }

  /**
   * Non-destructively replace control points/curve mode while preserving `road.id`.
   */
  updateRoadPoints(roadId, nextPoints, curveMode = null) {
    const road = this.roads.get(roadId);
    if (!road) return false;
    const mode = curveMode ?? road.curveMode;
    const cleanPts = sanitizeControlPoints(nextPoints);
    if (cleanPts.length < 2) return false;

    const validation = validateRoadCurve(cleanPts, road.type, mode, road);
    if (!validation.valid) return false;

    const curve = buildRoadCurve(cleanPts, mode);
    if (!curve) return false;
    const length = curve.getLength();
    if (length < 0.5) return false;

    const samples = sampleRoadPath(curve, length);
    const attrs = this._buildRoadAttributes(road.type, length, {
      forwardLanes: road.forwardLanes,
      reverseLanes: road.reverseLanes,
      laneWidth: road.laneWidth,
    });

    road.curveMode = mode;
    road.points = cleanPts.map((p) => p.clone());
    road.curve = curve;
    road.length = length;
    road.samples = samples;
    Object.assign(road, attrs);
    this.recalcSpent();
    this.rebuildAffectedJunctions(new Set([roadId]), true);
    return true;
  }

  /**
   * Flip directional flow of a road while preserving `road.id`.
   * Swaps forward/reverse lane counts for asymmetric & one-way roads.
   */
  flipRoadDirection(roadId) {
    const road = this.roads.get(roadId);
    if (!road) return false;
    const nextFwd = road.reverseLanes;
    const nextRev = road.forwardLanes;
    if (nextFwd === road.forwardLanes && nextRev === road.reverseLanes) {
      // For symmetric two-way roads, reverse control-point order in place.
      const reversed = [...road.points].reverse();
      return this.updateRoadPoints(roadId, reversed, road.curveMode);
    }
    return this.updateRoadProperties(roadId, {
      forwardLanes: nextFwd,
      reverseLanes: nextRev,
    });
  }

  removeRoad(roadId) {
    const road = this.roads.get(roadId);
    if (!road) return false;
    this.roads.delete(roadId);
    this.recalcSpent();

    const cached = this.roadRenderCache.get(roadId);
    if (cached) {
      disposeObjectMeshes(cached);
      this.roadRenderCache.delete(roadId);
    }

    // Always mark studs dirty when a road is removed so isolated road studs never linger.
    this.rebuildAffectedJunctions(new Set([roadId]), true);
    return true;
  }

  /**
   * Re-detect intersections and incrementally dispose/rebuild ONLY roads and
   * junctions whose topology, trims, or geometry changed.
   */
  rebuildAffectedJunctions(forceRoadIds = new Set(), forceStudsDirty = false) {
    const roadList = [...this.roads.values()];
    const { junctions, trimMap } = detectRoadIntersections(roadList);
    this.junctions = junctions;

    // Reset adjacency refs for clean connected-graph exports.
    for (const road of roadList) road.connectedJunctionIds = [];
    for (const j of junctions) {
      for (const rId of j.roadIds) {
        const road = this.roads.get(rId);
        if (road) road.connectedJunctionIds.push(j.id);
      }
    }

    // Track per-road span-endpoint clearance so lane markings stop before crosswalks/stop lines.
    const clearanceMap = new Map();
    for (const road of roadList) clearanceMap.set(road.id, []);

    for (const j of junctions) {
      const isIntersection = j.arms.length >= 3;
      for (const arm of j.arms) {
        const list = clearanceMap.get(arm.roadId);
        if (!list) continue;
        const clearance = isIntersection
          ? (arm.spec.hasCrosswalk ? CROSSWALK_DEPTH + CROSSWALK_GAP + STOP_LINE_OFFSET + 0.55 : STOP_LINE_OFFSET + 0.45)
          : 0;
        list.push({ dist: arm.mouthDist, clearance, junctionType: j.type });
      }
    }

    // 1. Rebuild only roads whose trim signature or endpoint clearances changed.
    let studsDirty = forceStudsDirty;
    for (const road of roadList) {
      const trims = trimMap.get(road.id) || [];
      const flags = clearanceMap.get(road.id) || [];
      const flagSig = flags
        .map((f) => `${f.dist.toFixed(2)}=${f.clearance.toFixed(2)}`)
        .sort()
        .join(';');
      const specSig = `${road.type}:${road.forwardLanes}+${road.reverseLanes}@${road.laneWidth}`;
      const trimSig = `${specSig}|${serializeTrims(trims)}#${flagSig}`;

      const prev = this.roadRenderCache.get(road.id);
      if (prev && prev.trimSig === trimSig && !forceRoadIds.has(road.id)) {
        continue;
      }

      disposeObjectMeshes(prev);
      const junctionMouthDists = flags.map((f) => f.dist);
      const built = buildRoadGeometry(road, trims, junctionMouthDists);
      const markings = generateRoadMarkings(road, built.spans, flags);
      const meshes = [];

      if (built.deckGeometry) {
        const deckMesh = new THREE.Mesh(built.deckGeometry, this._getDeckMaterial(road.type));
        deckMesh.receiveShadow = true;
        deckMesh.userData = { roadId: road.id, roadType: road.type };
        this.roadGroup.add(deckMesh);
        meshes.push(deckMesh);
      }
      if (built.skirtGeometry) {
        const skirtMesh = new THREE.Mesh(built.skirtGeometry, this._getShoulderMaterial(road.type));
        skirtMesh.receiveShadow = true;
        skirtMesh.userData = { roadId: road.id, roadType: road.type, isSkirt: true };
        this.roadGroup.add(skirtMesh);
        meshes.push(skirtMesh);
      }
      if (markings.edgeGeometry) {
        const edgeMesh = new THREE.Mesh(markings.edgeGeometry, this._getEdgeMaterial(road.type));
        edgeMesh.receiveShadow = true;
        this.markingsGroup.add(edgeMesh);
        meshes.push(edgeMesh);
      }
      if (markings.centerGeometry) {
        const centerMesh = new THREE.Mesh(markings.centerGeometry, this._getCenterMaterial(road.type));
        centerMesh.receiveShadow = true;
        this.markingsGroup.add(centerMesh);
        meshes.push(centerMesh);
      }
      if (markings.laneGeometry) {
        const laneMesh = new THREE.Mesh(markings.laneGeometry, this.laneDashMat);
        laneMesh.receiveShadow = true;
        this.markingsGroup.add(laneMesh);
        meshes.push(laneMesh);
      }

      road.spans = built.spans;
      this.roadRenderCache.set(road.id, {
        trimSig,
        meshes,
        spans: built.spans,
        studPositions: markings.studPositions,
      });
      studsDirty = true;
    }

    // 2. Remove stale junction caches that no longer exist.
    const nextJunctionIds = new Set(junctions.map((j) => j.id));
    for (const [jId, cached] of this.junctionRenderCache.entries()) {
      if (!nextJunctionIds.has(jId)) {
        disposeObjectMeshes(cached);
        this.junctionRenderCache.delete(jId);
      }
    }

    // 3. Rebuild only junctions whose signature changed.
    for (const junction of junctions) {
      const sig = serializeJunctionSignature(junction);
      const prev = this.junctionRenderCache.get(junction.id);
      if (prev && prev.sig === sig) continue;

      disposeObjectMeshes(prev);
      const jGeom = generateJunctionGeometry(junction);
      const meshes = [];

      if (jGeom) {
        const domType = jGeom.dominantSpec.id;
        const deckMesh = new THREE.Mesh(jGeom.deckGeometry, this._getDeckMaterial(domType));
        deckMesh.receiveShadow = true;
        deckMesh.userData = { junctionId: junction.id, junctionType: junction.type };
        this.junctionGroup.add(deckMesh);
        meshes.push(deckMesh);

        if (jGeom.skirtGeometry) {
          const skirtMesh = new THREE.Mesh(jGeom.skirtGeometry, this._getShoulderMaterial(domType));
          skirtMesh.receiveShadow = true;
          this.junctionGroup.add(skirtMesh);
          meshes.push(skirtMesh);
        }

        const jMarkings = generateJunctionMarkings(junction, jGeom.fillets);
        if (jMarkings.borderGeometry) {
          const borderMesh = new THREE.Mesh(jMarkings.borderGeometry, this._getEdgeMaterial(domType));
          borderMesh.receiveShadow = true;
          this.markingsGroup.add(borderMesh);
          meshes.push(borderMesh);
        }
        if (jMarkings.detailGeometry) {
          const detailMesh = new THREE.Mesh(jMarkings.detailGeometry, this.whiteDetailMat);
          detailMesh.receiveShadow = true;
          this.markingsGroup.add(detailMesh);
          meshes.push(detailMesh);
        }
      }

      this.junctionRenderCache.set(junction.id, { sig, meshes });
    }

    if (studsDirty || !this.studMesh) {
      this._rebuildStudInstances();
    }
  }

  _rebuildStudInstances() {
    if (this.studMesh) {
      this.markingsGroup.remove(this.studMesh);
      this.studMesh.dispose();
      this.studMesh = null;
    }

    const allStuds = [];
    for (const cached of this.roadRenderCache.values()) {
      for (const p of cached.studPositions) allStuds.push(p);
    }
    if (!allStuds.length) return;

    const mesh = new THREE.InstancedMesh(this.studGeom, this.studMat, allStuds.length);
    for (let i = 0; i < allStuds.length; i++) {
      this.studDummy.position.set(allStuds[i].x, STUD_Y, allStuds[i].z);
      this.studDummy.updateMatrix();
      mesh.setMatrixAt(i, this.studDummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    this.markingsGroup.add(mesh);
    this.studMesh = mesh;
  }

  getSelectableMeshes() {
    const meshes = [];
    for (const cached of this.roadRenderCache.values()) {
      for (const m of cached.meshes) {
        if (m.userData && m.userData.roadId && !m.userData.isSkirt) {
          meshes.push(m);
        }
      }
    }
    return meshes;
  }

  getRoad(roadId) {
    return this.roads.get(roadId) || null;
  }

  getRoadList() {
    return [...this.roads.values()];
  }

  getJunctionStats() {
    return {
      total: this.junctions.length,
      tJunctions: detectTJunctions(this.junctions).length,
      fourWay: detectFourWayJunctions(this.junctions).length,
    };
  }

  /**
   * Expose clean node/edge topology ready for future connected-road traffic routing.
   */
  getConnectedGraph() {
    const nodes = this.junctions.map((j) => ({
      id: j.id,
      type: j.type,
      position: { ...j.center },
      arms: j.arms.map((a) => ({
        roadId: a.roadId,
        travelSign: a.travelSign,
        mouthDist: a.mouthDist,
        dir: { x: a.dx, z: a.dz },
      })),
    }));

    const edges = [];
    for (const road of this.roads.values()) {
      for (const span of road.spans) {
        edges.push({
          roadId: road.id,
          type: road.type,
          startDist: span.start,
          endDist: span.end,
          length: span.end - span.start,
        });
      }
    }

    return { nodes, edges };
  }

  /**
   * Build vehicle routes strictly along visible road spans offset into valid lanes
   * so cars stay inside road boundaries and follow curvature accurately.
   */
  getVehicleRoutes() {
    const routes = [];
    for (const road of this.roads.values()) {
      const spec = road.spec || getRoadSpec(road.type, road);
      const cs = spec.crossSection;
      for (const span of road.spans) {
        if (span.samples.length < 2 || span.end - span.start < 3.5) continue;
        if (cs.forwardLanes > 0) {
          routes.push({
            roadId: road.id,
            samples: span.samples,
            length: span.end - span.start,
            startDist: span.start,
            endDist: span.end,
            dir: +1,
            laneOffset: cs.forwardOffsets[0],
            lanesPerDirection: cs.forwardLanes,
            laneOffsets: [...cs.forwardOffsets],
          });
        }
        if (cs.reverseLanes > 0) {
          routes.push({
            roadId: road.id,
            samples: span.samples,
            length: span.end - span.start,
            startDist: span.start,
            endDist: span.end,
            dir: -1,
            laneOffset: -cs.reverseOffsets[0],
            lanesPerDirection: cs.reverseLanes,
            laneOffsets: [...cs.reverseOffsets],
          });
        }
      }
    }
    return routes;
  }

  snapshot() {
    return [...this.roads.values()].map((r) => ({
      id: r.id,
      type: r.type,
      curveMode: r.curveMode,
      elevationLevel: r.elevationLevel ?? 0,
      forwardLanes: r.forwardLanes,
      reverseLanes: r.reverseLanes,
      laneWidth: r.laneWidth,
      points: r.points.map((p) => ({ x: p.x, z: p.z })),
    }));
  }

  clear() {
    for (const cached of this.roadRenderCache.values()) disposeObjectMeshes(cached);
    this.roadRenderCache.clear();
    for (const cached of this.junctionRenderCache.values()) disposeObjectMeshes(cached);
    this.junctionRenderCache.clear();
    if (this.studMesh) {
      this.markingsGroup.remove(this.studMesh);
      this.studMesh.dispose();
      this.studMesh = null;
    }
    this.roads.clear();
    this.junctions = [];
    this.spent = 0;
  }

  restore(data) {
    this.clear();
    let maxNumeric = 0;
    for (const d of data) {
      const match = typeof d.id === 'string' ? d.id.match(/^road_(\d+)$/) : null;
      if (match) maxNumeric = Math.max(maxNumeric, Number(match[1]));
      const cleanPts = sanitizeControlPoints(d.points);
      if (cleanPts.length < 2) continue;
      const curve = buildRoadCurve(cleanPts, d.curveMode || 'curve');
      if (!curve) continue;
      const length = curve.getLength();
      if (length < 0.5) continue;
      const samples = sampleRoadPath(curve, length);
      const id = d.id || `road_${++maxNumeric}`;
      const attrs = this._buildRoadAttributes(d.type, length, {
        forwardLanes: d.forwardLanes,
        reverseLanes: d.reverseLanes,
        laneWidth: d.laneWidth,
      });
      this.roads.set(id, {
        id,
        type: d.type,
        curveMode: d.curveMode || 'curve',
        points: cleanPts.map((p) => p.clone()),
        curve,
        length,
        samples,
        elevationLevel: d.elevationLevel ?? 0,
        ...attrs,
        spans: [],
        connectedJunctionIds: [],
      });
      this.spent += attrs.cost;
    }
    this.nextRoadId = Math.max(this.nextRoadId, maxNumeric + 1);
    this.recalcSpent();
    this.rebuildAffectedJunctions(new Set(this.roads.keys()), true);
  }

  dispose() {
    this.clear();
    for (const mat of this.deckMaterials.values()) mat.dispose();
    for (const mat of this.shoulderMaterials.values()) mat.dispose();
    for (const mat of this.edgeMaterials.values()) mat.dispose();
    for (const mat of this.centerMaterials.values()) mat.dispose();
    this.deckMaterials.clear();
    this.shoulderMaterials.clear();
    this.edgeMaterials.clear();
    this.centerMaterials.clear();
    this.whiteDetailMat.dispose();
    this.laneDashMat.dispose();
    this.studGeom.dispose();
    this.studMat.dispose();
  }
}

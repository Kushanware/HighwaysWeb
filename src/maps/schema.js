import { hasRoadPreset, getRoadPreset } from '../road/catalogue.js';

export const MAP_SCHEMA_VERSION = 1;
const VALID_CURVE_MODES = new Set(['road', 'curve']);

/**
 * Serialize logical road network state into a clean, versioned JSON object
 * containing NO Three.js meshes, Vector3 instances, or transient render data.
 * Compatible with v1 saves while preserving optional Phase 2 lane overrides.
 */
export function serializeMap(roadNetwork, metadata = {}) {
  const roads = roadNetwork.getRoadList().map((road) => {
    const preset = getRoadPreset(road.type);
    return {
      id: road.id,
      type: road.type,
      curveMode: road.curveMode === 'road' ? 'road' : 'curve',
      elevationLevel: road.elevationLevel ?? 0,
      forwardLanes: road.forwardLanes ?? preset.defaultForwardLanes,
      reverseLanes: road.reverseLanes ?? preset.defaultReverseLanes,
      laneWidth: road.laneWidth ?? preset.laneWidth,
      points: road.points.map((p) => ({
        x: Number(p.x.toFixed(4)),
        z: Number(p.z.toFixed(4)),
      })),
    };
  });

  return {
    schemaVersion: MAP_SCHEMA_VERSION,
    metadata: {
      name: typeof metadata.name === 'string' && metadata.name.trim() ? metadata.name.trim() : 'Untitled Map',
      createdAt: metadata.createdAt || new Date().toISOString(),
      savedAt: metadata.savedAt || new Date().toISOString(),
      revision: Number.isInteger(metadata.revision) && metadata.revision >= 0 ? metadata.revision : 1,
      budgetLimit: Number.isFinite(metadata.budgetLimit) ? metadata.budgetLimit : 6400,
      seed: Number.isFinite(metadata.seed) ? metadata.seed >>> 0 : 1337,
    },
    roads,
    junctionOverrides: metadata.junctionOverrides || {},
  };
}

/**
 * Validate a parsed map payload strictly before applying it to RoadNetwork.
 * Missing optional lane fields from legacy v1 saves fall back cleanly to preset defaults.
 */
export function validateMapData(raw) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, errors: ['Map payload must be a JSON object'], normalized: null };
  }

  if (raw.schemaVersion !== MAP_SCHEMA_VERSION) {
    errors.push(
      `Unsupported schemaVersion: ${raw.schemaVersion} (expected ${MAP_SCHEMA_VERSION})`
    );
  }

  if (!Array.isArray(raw.roads)) {
    errors.push('Map payload must include a roads array');
    return { valid: false, errors, normalized: null };
  }

  const seenIds = new Set();
  const normalizedRoads = [];

  for (let i = 0; i < raw.roads.length; i++) {
    const r = raw.roads[i];
    if (!r || typeof r !== 'object') {
      errors.push(`Road entry ${i} is not an object`);
      continue;
    }
    if (typeof r.id !== 'string' || !r.id.trim()) {
      errors.push(`Road entry ${i} missing valid id`);
      continue;
    }
    if (seenIds.has(r.id)) {
      errors.push(`Duplicate road id in map: ${r.id}`);
      continue;
    }
    seenIds.add(r.id);

    if (!hasRoadPreset(r.type)) {
      errors.push(`Road ${r.id} has invalid type: ${r.type}`);
      continue;
    }
    const preset = getRoadPreset(r.type);

    const curveMode = VALID_CURVE_MODES.has(r.curveMode) ? r.curveMode : 'curve';
    if (!Array.isArray(r.points) || r.points.length < 2) {
      errors.push(`Road ${r.id} must have at least 2 points`);
      continue;
    }

    const cleanPoints = [];
    let pointsValid = true;
    for (let pi = 0; pi < r.points.length; pi++) {
      const p = r.points[pi];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) {
        errors.push(`Road ${r.id} point ${pi} must have finite x and z coordinates`);
        pointsValid = false;
        break;
      }
      cleanPoints.push({ x: Number(p.x), z: Number(p.z) });
    }
    if (!pointsValid) continue;

    const fwd = Number.isInteger(r.forwardLanes) ? r.forwardLanes : preset.defaultForwardLanes;
    const rev = Number.isInteger(r.reverseLanes) ? r.reverseLanes : preset.defaultReverseLanes;
    if (fwd < 0 || rev < 0 || fwd + rev < 1) {
      errors.push(`Road ${r.id} has invalid lane counts: ${fwd}+${rev}`);
      continue;
    }

    normalizedRoads.push({
      id: r.id,
      type: r.type,
      curveMode,
      elevationLevel: Number.isInteger(r.elevationLevel) ? r.elevationLevel : 0,
      forwardLanes: fwd,
      reverseLanes: rev,
      laneWidth: Number.isFinite(r.laneWidth) && r.laneWidth > 0 ? r.laneWidth : preset.laneWidth,
      points: cleanPoints,
    });
  }

  if (errors.length) {
    return { valid: false, errors, normalized: null };
  }

  return {
    valid: true,
    errors: [],
    normalized: {
      schemaVersion: MAP_SCHEMA_VERSION,
      metadata: {
        name: typeof raw.metadata?.name === 'string' ? raw.metadata.name : 'Untitled Map',
        createdAt: typeof raw.metadata?.createdAt === 'string' ? raw.metadata.createdAt : new Date().toISOString(),
        savedAt: typeof raw.metadata?.savedAt === 'string' ? raw.metadata.savedAt : new Date().toISOString(),
        revision: Number.isInteger(raw.metadata?.revision) && raw.metadata.revision >= 0 ? raw.metadata.revision : 1,
        budgetLimit: Number.isFinite(raw.metadata?.budgetLimit) ? raw.metadata.budgetLimit : 6400,
        seed: Number.isFinite(raw.metadata?.seed) ? raw.metadata.seed >>> 0 : 1337,
      },
      roads: normalizedRoads,
      junctionOverrides:
        raw.junctionOverrides && typeof raw.junctionOverrides === 'object'
          ? { ...raw.junctionOverrides }
          : {},
    },
  };
}

export function deserializeMap(rawOrJson, roadNetwork) {
  let parsed = rawOrJson;
  if (typeof rawOrJson === 'string') {
    try {
      parsed = JSON.parse(rawOrJson);
    } catch (err) {
      return { ok: false, errors: [`Invalid JSON: ${err.message}`], data: null };
    }
  }

  const check = validateMapData(parsed);
  if (!check.valid) {
    return { ok: false, errors: check.errors, data: null };
  }

  roadNetwork.restore(check.normalized.roads);
  return { ok: true, errors: [], data: check.normalized };
}

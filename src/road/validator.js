import { hasRoadPreset } from './catalogue.js';
import { MIN_SPAN_LENGTH } from './constants.js';

const MIN_ROUTABLE_SPAN = 2.2;

/**
 * Validate logical road, junction, and optional lane-manager invariants.
 * Returns `{ valid, errors, warnings }`.
 * Pure JS — testable in Node without WebGL.
 */
export function validateNetwork(roads, junctions = [], laneManager = null) {
  const errors = [];
  const warnings = [];
  const roadIds = new Set();

  if (!Array.isArray(roads)) {
    return { valid: false, errors: ['roads must be an array'], warnings };
  }

  // 1. Road ID uniqueness, geometry validity, and short-span warnings.
  for (const road of roads) {
    if (!road || typeof road.id !== 'string' || !road.id.trim()) {
      errors.push('Road missing valid logical string id');
      continue;
    }
    if (roadIds.has(road.id)) {
      errors.push(`Duplicate road id: ${road.id}`);
    } else {
      roadIds.add(road.id);
    }

    if (!Array.isArray(road.points) || road.points.length < 2) {
      errors.push(`Road ${road.id} has fewer than 2 control points`);
    } else {
      for (let i = 0; i < road.points.length; i++) {
        const p = road.points[i];
        if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) {
          errors.push(`Road ${road.id} has non-finite control point at index ${i}`);
        }
      }
    }

    if (!Number.isFinite(road.length) || road.length <= 0) {
      errors.push(`Road ${road.id} has invalid length: ${road.length}`);
    }

    if (road.type && !hasRoadPreset(road.type)) {
      errors.push(`Road ${road.id} has unknown preset type: ${road.type}`);
    }

    if (road.forwardLanes !== undefined || road.reverseLanes !== undefined) {
      const f = road.forwardLanes ?? 0;
      const r = road.reverseLanes ?? 0;
      if (f < 0 || r < 0 || f + r < 1) {
        errors.push(`Road ${road.id} has invalid directional lane counts: ${f}+${r}`);
      }
    }

    for (let si = 0; si < (road.spans || []).length; si++) {
      const span = road.spans[si];
      const len = span.end - span.start;
      if (!Number.isFinite(len) || len < MIN_SPAN_LENGTH - 1e-4) {
        errors.push(`Road ${road.id} span ${si} has invalid length: ${len}`);
      } else if (len < MIN_ROUTABLE_SPAN) {
        warnings.push(
          `Road ${road.id} span ${si} is shorter than routable threshold (${len.toFixed(2)} < ${MIN_ROUTABLE_SPAN})`
        );
      }
    }
  }

  // 2. Junction arm reference integrity and duplicate arm ID checks.
  const junctionIds = new Set();
  for (const j of junctions || []) {
    if (!j || typeof j.id !== 'string' || !j.id) {
      errors.push('Junction missing valid string id');
      continue;
    }
    if (junctionIds.has(j.id)) {
      errors.push(`Duplicate junction id: ${j.id}`);
    } else {
      junctionIds.add(j.id);
    }

    const armIds = new Set();
    for (const arm of j.arms || []) {
      if (!roadIds.has(arm.roadId)) {
        errors.push(`Junction ${j.id} references missing road id: ${arm.roadId}`);
      }
      if (armIds.has(arm.id)) {
        errors.push(`Junction ${j.id} contains duplicate arm id: ${arm.id}`);
      } else {
        armIds.add(arm.id);
      }
      if (!Number.isFinite(arm.mouthDist) || arm.mouthDist < -1e-4) {
        errors.push(`Junction ${j.id} arm ${arm.id} has invalid mouthDist: ${arm.mouthDist}`);
      }
    }
  }

  // 3. Optional lane/connector checks when LaneManager is supplied.
  if (laneManager) {
    for (const conn of laneManager.connectors || []) {
      if (!laneManager.getSegment(conn.fromLaneId)) {
        errors.push(`Connector ${conn.id} references missing fromLaneId: ${conn.fromLaneId}`);
      }
      if (!laneManager.getSegment(conn.toLaneId)) {
        errors.push(`Connector ${conn.id} references missing toLaneId: ${conn.toLaneId}`);
      }
      if (!Number.isFinite(conn.length) || conn.length <= 0) {
        errors.push(`Connector ${conn.id} has invalid length: ${conn.length}`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

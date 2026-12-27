import { ROAD_PRESETS, getRoadPreset } from './catalogue.js';
import { buildCrossSection } from './crossSection.js';

// Shared dimensions, elevations, colors, and tolerances for the road engine.
export const ROAD_TOP_Y = 0.17;
export const ROAD_SKIRT_BOTTOM_Y = -0.02;
export const MARKING_Y = 0.19;
export const DETAIL_MARKING_Y = 0.196;
export const STUD_Y = 0.21;
export const PREVIEW_Y = 0.32;

export const SNAP_TOLERANCE = 2.8;
export const ENDPOINT_SNAP_BONUS = 0.45;
export const MIN_POINT_SPACING = 0.35;
export const MIN_SPAN_LENGTH = 0.25;
export const MAX_MITER_SCALE = 2.6;

export const JUNCTION_MIN_SETBACK_PAD = 0.45;
export const JUNCTION_FILLET_STEPS = 8;
export const STOP_LINE_OFFSET = 0.55;
export const CROSSWALK_DEPTH = 1.45;
export const CROSSWALK_GAP = 0.32;

/**
 * Derive a backward-compatible road spec view from a preset plus optional lane overrides.
 */
export function buildRoadSpec(type, overrides = {}) {
  const preset = getRoadPreset(type);
  const crossSection = buildCrossSection({
    forwardLanes: overrides.forwardLanes ?? preset.defaultForwardLanes,
    reverseLanes: overrides.reverseLanes ?? preset.defaultReverseLanes,
    laneWidth: overrides.laneWidth ?? preset.laneWidth,
    edgeMargin: preset.edgeMargin,
    medianWidth: preset.medianWidth,
    shoulderExtra: preset.shoulderExtra,
  });

  return {
    ...preset,
    width: crossSection.totalWidth,
    halfWidth: crossSection.halfWidth,
    shoulderExtra: crossSection.shoulderExtra,
    lanesPerDirection: Math.max(crossSection.forwardLanes, crossSection.reverseLanes),
    forwardLanes: crossSection.forwardLanes,
    reverseLanes: crossSection.reverseLanes,
    laneOffsets:
      crossSection.forwardOffsets.length > 0
        ? crossSection.forwardOffsets
        : crossSection.reverseOffsets,
    hasLaneDividers: crossSection.laneDividerOffsets.length > 0,
    centerStyle: crossSection.isOneWay ? 'none' : preset.centerStyle,
    crossSection,
  };
}

// Backward-compatible map of all catalogue presets derived dynamically.
export const ROAD_TYPES = Object.freeze(
  Object.fromEntries(Object.keys(ROAD_PRESETS).map((id) => [id, buildRoadSpec(id)]))
);

export function getRoadSpec(type, overrides = null) {
  if (overrides) return buildRoadSpec(type, overrides);
  return ROAD_TYPES[type] || ROAD_TYPES.street;
}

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

export const ROAD_TYPES = {
  highway: {
    id: 'highway',
    label: 'Highway',
    width: 5.8,
    shoulderExtra: 0.55,
    minTurnRadius: 10.0,
    costPerUnit: 3.0,
    color: 0x343b46,
    shoulderColor: 0x4b4e4c,
    lanesPerDirection: 2,
    laneOffsets: [0.78, 2.02], // offset from centerline per side
    centerStyle: 'double-yellow',
    hasLaneDividers: true,
    hasCrosswalk: false,
    edgeLineWidth: 0.16,
    centerLineWidth: 0.13,
    dashLength: 1.5,
    dashGap: 1.25,
    studSpacing: 4.5,
    edgeColor: 0xe4dcc4,
    centerColor: 0xe8c45e,
    laneColor: 0xe6e2d4,
  },
  avenue: {
    id: 'avenue',
    label: 'Avenue',
    width: 4.2,
    shoulderExtra: 0.42,
    minTurnRadius: 6.5,
    costPerUnit: 2.0,
    color: 0x414851,
    shoulderColor: 0x575852,
    lanesPerDirection: 1,
    laneOffsets: [1.05],
    centerStyle: 'solid-yellow',
    hasLaneDividers: false,
    hasCrosswalk: true,
    edgeLineWidth: 0.14,
    centerLineWidth: 0.12,
    dashLength: 1.2,
    dashGap: 1.0,
    studSpacing: 5.2,
    edgeColor: 0xdcd4bc,
    centerColor: 0xe4c25e,
    laneColor: 0xe6e2d4,
  },
  street: {
    id: 'street',
    label: 'Street',
    width: 3.2,
    shoulderExtra: 0.32,
    minTurnRadius: 4.5,
    costPerUnit: 1.2,
    color: 0x51575b,
    shoulderColor: 0x67655c,
    lanesPerDirection: 1,
    laneOffsets: [0.8],
    centerStyle: 'dashed-cream',
    hasLaneDividers: false,
    hasCrosswalk: true,
    edgeLineWidth: 0.11,
    centerLineWidth: 0.1,
    dashLength: 1.0,
    dashGap: 0.95,
    studSpacing: 6.0,
    edgeColor: 0xd5cdb4,
    centerColor: 0xe8dfbd,
    laneColor: 0xe6e2d4,
  },
};

export function getRoadSpec(type) {
  return ROAD_TYPES[type] || ROAD_TYPES.street;
}

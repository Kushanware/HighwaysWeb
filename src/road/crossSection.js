export const MAX_LANES_PER_DIRECTION = 5;

export function clampLaneCount(count) {
  const n = Math.round(Number(count));
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(MAX_LANES_PER_DIRECTION, n));
}

/**
 * Pure-JS cross-section generator deriving road width, shoulders, centerline
 * divider shift, within-carriageway lane dashes, and exact directional lane
 * offsets from one single definition.
 *
 * Right-hand coordinate convention for a road facing +tangent (tx, tz):
 *   right normal r = (-tz, tx)
 *   - Reverse carriageway (-1) occupies [-halfWidth + edgeMargin .. dividerLeft]
 *   - Median occupies [dividerLeft .. dividerRight] (only when both directions exist)
 *   - Forward carriageway (+1) occupies [dividerRight .. +halfWidth - edgeMargin]
 *
 * `forwardOffsets` are expressed in the +1 frame (along +r).
 * `reverseOffsets` are expressed in the -1 frame (along -r), so reverse lane
 * world coordinates match exact lane positions on the left/north side.
 */
export function buildCrossSection({
  forwardLanes = 1,
  reverseLanes = 1,
  laneWidth = 1.36,
  edgeMargin = 0.24,
  medianWidth = 0,
  shoulderExtra = 0.35,
} = {}) {
  let fwd = clampLaneCount(forwardLanes);
  let rev = clampLaneCount(reverseLanes);
  if (fwd + rev < 1) fwd = 1;

  const isTwoWay = fwd > 0 && rev > 0;
  const activeMedian = isTwoWay ? Math.max(0, medianWidth) : 0;
  const revSpan = rev * laneWidth;
  const fwdSpan = fwd * laneWidth;
  const totalWidth = edgeMargin * 2 + revSpan + activeMedian + fwdSpan;
  const halfWidth = totalWidth * 0.5;

  const revStart = -halfWidth + edgeMargin;
  const dividerLeft = revStart + revSpan;
  const dividerRight = dividerLeft + activeMedian;

  // Forward lane offsets (+r direction), ordered inner (closest to center) -> outer (shoulder).
  const forwardOffsets = [];
  for (let i = 0; i < fwd; i++) {
    forwardOffsets.push(Number((dividerRight + (i + 0.5) * laneWidth).toFixed(4)));
  }

  // Reverse lane offsets (-r direction), ordered inner (closest to center) -> outer (shoulder).
  const reverseOffsets = [];
  for (let i = 0; i < rev; i++) {
    const worldLat = dividerLeft - (i + 0.5) * laneWidth;
    reverseOffsets.push(Number((-worldLat).toFixed(4)));
  }

  // Divider between opposing carriageways (null on one-way roads).
  const centerDividerOffset = isTwoWay ? Number(((dividerLeft + dividerRight) * 0.5).toFixed(4)) : null;

  // Dashed lane divider lines within each carriageway (expressed in +r world frame).
  const laneDividerOffsets = [];
  for (let i = 1; i < fwd; i++) {
    laneDividerOffsets.push(Number((dividerRight + i * laneWidth).toFixed(4)));
  }
  for (let i = 1; i < rev; i++) {
    laneDividerOffsets.push(Number((revStart + i * laneWidth).toFixed(4)));
  }

  const directionMode =
    isTwoWay ? 'two-way' : fwd > 0 ? 'one-way-fwd' : 'one-way-rev';

  return {
    forwardLanes: fwd,
    reverseLanes: rev,
    totalLanes: fwd + rev,
    laneWidth,
    edgeMargin,
    medianWidth: activeMedian,
    shoulderExtra,
    totalWidth: Number(totalWidth.toFixed(4)),
    halfWidth: Number(halfWidth.toFixed(4)),
    forwardOffsets,
    reverseOffsets,
    centerDividerOffset,
    laneDividerOffsets,
    isTwoWay,
    isOneWay: !isTwoWay,
    isAsymmetric: isTwoWay && fwd !== rev,
    directionMode,
  };
}

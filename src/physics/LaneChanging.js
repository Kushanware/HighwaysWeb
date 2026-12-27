/**
 * MOBIL-inspired safe lane-change decision helper for multi-lane roads.
 *
 * Guarantees:
 * - Never changes lanes inside a junction or too close to a junction entrance.
 * - Checks exact front/rear safety gaps (including vehicles changing INTO target lane).
 * - Never moves a vehicle into a lane that cannot execute its planned next turn.
 */
export function evaluateLaneChange(vehicle, seg, allVehicles, options = {}) {
  if (!seg || seg.kind !== 'lane' || seg.laneOffsets.length < 2) return null;
  if (vehicle.laneChangeCooldown > 0) return null;
  if (vehicle.targetLaneIndex !== vehicle.laneIndex) return null;

  const remaining = seg.length - vehicle.s;
  const nextSeg = typeof vehicle.getNextSegment === 'function' ? vehicle.getNextSegment() : null;

  // Never change lanes right before entering a junction or shortly after exiting one.
  if (remaining < 7.5 || vehicle.s < 3.5) return null;

  // Stay locked in the required approach lane once committed to an upcoming junction turn.
  if (nextSeg && nextSeg.kind === 'connector' && remaining < 14.0) {
    return null;
  }

  const spatialIndex = options.spatialIndex || null;
  const laneManager = options.laneManager || null;
  const candidates = [];
  const currentIdx = vehicle.laneIndex;

  if (currentIdx + 1 < seg.laneOffsets.length) candidates.push(currentIdx + 1);
  if (currentIdx - 1 >= 0) candidates.push(currentIdx - 1);

  const nearby = spatialIndex ? spatialIndex.bySegment.get(seg.id) || [] : allVehicles;

  for (const targetIdx of candidates) {
    // Respect lane-specific junction connectivity: reject if target lane cannot reach planned next road.
    if (nextSeg && nextSeg.kind === 'connector' && laneManager) {
      const targetConns = laneManager.getOutgoingConnectors(seg.id, targetIdx);
      const canReachNext = targetConns.some((c) => c.toLaneId === nextSeg.toLaneId);
      if (!canReachNext) continue;
    }

    const targetOffset = seg.laneOffsets[targetIdx];
    let frontGap = Infinity;
    let rearGap = Infinity;
    let frontSpeed = vehicle.props.maxSpeed;
    let rearSpeed = 0;

    for (const other of nearby) {
      if (other === vehicle || other.finished) continue;
      const oSeg = other.getCurrentSegment();
      if (!oSeg || oSeg.id !== seg.id) continue;

      const otherTargetOffset =
        other.targetLaneIndex !== undefined && oSeg.laneOffsets[other.targetLaneIndex] !== undefined
          ? oSeg.laneOffsets[other.targetLaneIndex]
          : other.lateralOffset;

      const occupiesCurrent = Math.abs(other.lateralOffset - targetOffset) <= 0.78;
      const occupyingTarget = Math.abs(otherTargetOffset - targetOffset) <= 0.78;
      if (!occupiesCurrent && !occupyingTarget) continue;

      const deltaS = other.s - vehicle.s;
      const halfSum = (vehicle.props.length + other.props.length) * 0.5;
      if (deltaS >= 0) {
        const g = deltaS - halfSum;
        if (g < frontGap) {
          frontGap = g;
          frontSpeed = other.speed;
        }
      } else {
        const g = -deltaS - halfSum;
        if (g < rearGap) {
          rearGap = g;
          rearSpeed = other.speed;
        }
      }
    }

    const minFront = vehicle.props.minGap + 1.9;
    const minRear = vehicle.props.minGap + 1.8 + Math.max(0, rearSpeed - vehicle.speed) * 0.65;
    if (frontGap < minFront || rearGap < minRear) continue;

    // 1. Overtake / move into faster open lane when slowed down.
    const slowedDown = vehicle.speed < Math.min(seg.speedLimit, vehicle.props.maxSpeed) * 0.84;
    if (slowedDown && frontSpeed > vehicle.speed + 1.2) {
      return targetIdx;
    }

    // 2. Smoothly return right to outer cruising lane when open.
    if (targetIdx > currentIdx && frontGap > 12 && vehicle.s > 8) {
      return targetIdx;
    }
  }

  return null;
}

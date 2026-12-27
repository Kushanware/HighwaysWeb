/**
 * MOBIL-inspired safe lane-change decision helper for multi-lane roads (e.g. Highway).
 * Ensures the target lane offers a meaningful speed advantage AND safe front/rear gaps.
 */
export function evaluateLaneChange(vehicle, seg, allVehicles) {
  if (!seg || seg.kind !== 'lane' || seg.laneOffsets.length < 2) return null;
  if (vehicle.laneChangeCooldown > 0) return null;
  if (vehicle.targetLaneIndex !== vehicle.laneIndex) return null;
  // Don't start a lane change right before exiting into a junction.
  if (seg.length - vehicle.s < 6.5 || vehicle.s < 3.5) return null;

  const currentIdx = vehicle.laneIndex;
  const candidates = [];
  if (currentIdx + 1 < seg.laneOffsets.length) candidates.push(currentIdx + 1);
  if (currentIdx - 1 >= 0) candidates.push(currentIdx - 1);

  for (const targetIdx of candidates) {
    const targetOffset = seg.laneOffsets[targetIdx];
    let frontGap = Infinity;
    let rearGap = Infinity;
    let frontSpeed = vehicle.props.maxSpeed;
    let rearSpeed = 0;

    for (const other of allVehicles) {
      if (other === vehicle || other.finished) continue;
      const oSeg = other.getCurrentSegment();
      if (!oSeg || oSeg.id !== seg.id) continue;
      if (Math.abs(other.lateralOffset - targetOffset) > 0.72) continue;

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

    const minFront = vehicle.props.minGap + 1.8;
    const minRear = vehicle.props.minGap + 1.6 + Math.max(0, rearSpeed - vehicle.speed) * 0.6;
    if (frontGap < minFront || rearGap < minRear) continue;

    // Prefer faster/open lane when slowed down, or gently drift right into outer cruising lane.
    const slowedDown = vehicle.speed < Math.min(seg.speedLimit, vehicle.props.maxSpeed) * 0.82;
    if (slowedDown && frontSpeed > vehicle.speed + 1.2) {
      return targetIdx;
    }
    if (targetIdx > currentIdx && frontGap > 12 && vehicle.s > 8) {
      return targetIdx;
    }
  }

  return null;
}

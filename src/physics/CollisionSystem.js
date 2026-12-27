/**
 * Spatial headway & conflict collision checker for vehicles sharing a lane or
 * crossing inside a junction.
 */
export class CollisionSystem {
  /**
   * Find the closest leading vehicle ahead of `vehicle` on the exact same segment
   * and target lane. Returns { vehicle, gap } or null.
   */
  findLeaderOnSegment(vehicle, allVehicles) {
    const seg = vehicle.getCurrentSegment();
    if (!seg) return null;

    let bestLeader = null;
    let bestGap = Infinity;

    for (const other of allVehicles) {
      if (other === vehicle || other.finished) continue;
      const otherSeg = other.getCurrentSegment();
      if (!otherSeg || otherSeg.id !== seg.id) continue;

      // On multi-lane segments, check lane overlap (including during active lane changes).
      if (seg.kind === 'lane') {
        const lateralDiff = Math.abs(vehicle.lateralOffset - other.lateralOffset);
        const minLateralClear = (vehicle.props.width + other.props.width) * 0.55;
        if (lateralDiff > minLateralClear) continue;
      }

      const centerDist = other.s - vehicle.s;
      if (centerDist <= 0.01) continue;

      const bumperGap = centerDist - (vehicle.props.length + other.props.length) * 0.5;
      if (bumperGap < bestGap) {
        bestGap = bumperGap;
        bestLeader = other;
      }
    }

    return bestLeader ? { vehicle: bestLeader, gap: bestGap } : null;
  }

  /**
   * Check whether `vehicle` is close behind a vehicle that has already entered
   * the immediate next segment (prevents bumper clipping right across junction mouths).
   */
  findLeaderOnNextSegment(vehicle, allVehicles) {
    const seg = vehicle.getCurrentSegment();
    const nextSeg = vehicle.getNextSegment();
    if (!seg || !nextSeg) return null;

    const remaining = seg.length - vehicle.s;
    if (remaining > 10) return null;

    let bestLeader = null;
    let bestGap = Infinity;

    for (const other of allVehicles) {
      if (other === vehicle || other.finished) continue;
      const otherSeg = other.getCurrentSegment();
      if (!otherSeg || otherSeg.id !== nextSeg.id) continue;

      if (nextSeg.kind === 'lane' && seg.kind === 'lane') {
        if (other.laneIndex !== vehicle.laneIndex && other.targetLaneIndex !== vehicle.laneIndex) {
          continue;
        }
      }

      const centerDist = remaining + other.s;
      const bumperGap = centerDist - (vehicle.props.length + other.props.length) * 0.5;
      if (bumperGap < bestGap) {
        bestGap = bumperGap;
        bestLeader = other;
      }
    }

    return bestLeader ? { vehicle: bestLeader, gap: bestGap } : null;
  }

  /**
   * Proximity check inside a junction box for crossing vehicles so two turning
   * vehicles don't pass directly through each other.
   */
  findJunctionConflictAhead(vehicle, allVehicles) {
    const seg = vehicle.getCurrentSegment();
    if (!seg || seg.kind !== 'connector') return null;

    const fx = Math.sin(vehicle.yaw);
    const fz = Math.cos(vehicle.yaw);

    for (const other of allVehicles) {
      if (other === vehicle || other.finished) continue;
      const otherSeg = other.getCurrentSegment();
      if (!otherSeg || otherSeg.kind !== 'connector') continue;
      if (otherSeg.junctionId !== seg.junctionId) continue;

      const dx = other.x - vehicle.x;
      const dz = other.z - vehicle.z;
      const dist = Math.hypot(dx, dz);
      const safeRadius = (vehicle.props.length + other.props.length) * 0.65;
      if (dist > safeRadius * 1.45) continue;

      const forwardProj = dx * fx + dz * fz;
      if (forwardProj <= 0.15) continue;

      // Higher ID yields on symmetric ties to prevent mutual deadlocks.
      if (other.speed > 0.3 || other.id < vehicle.id) {
        const gap = Math.max(0.1, dist - safeRadius);
        return { vehicle: other, gap };
      }
    }
    return null;
  }

  /**
   * Check whether a spawn position on a lane segment is clear of existing vehicles.
   */
  isSpawnClear(seg, spawnS, laneOffset, vehicleLength, allVehicles, minClearance = 3.2) {
    for (const v of allVehicles) {
      if (v.finished) continue;
      const vSeg = v.getCurrentSegment();
      if (!vSeg || vSeg.id !== seg.id) continue;
      if (Math.abs(v.lateralOffset - laneOffset) > 0.8) continue;
      const required = (vehicleLength + v.props.length) * 0.5 + minClearance;
      if (Math.abs(v.s - spawnS) < required) return false;
    }
    return true;
  }
}

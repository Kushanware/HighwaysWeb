/**
 * Spatial headway & conflict collision checker with lightweight per-segment
 * broad-phase indexing for fast checks across dozens of active vehicles.
 */
export class CollisionSystem {
  /**
   * Build a per-segment lookup map once per tick to avoid O(N^2) scans.
   */
  buildSpatialIndex(allVehicles) {
    const bySegment = new Map();
    const byJunction = new Map();

    for (const v of allVehicles) {
      if (v.finished) continue;
      const seg = v.getCurrentSegment();
      if (!seg) continue;

      if (!bySegment.has(seg.id)) bySegment.set(seg.id, []);
      bySegment.get(seg.id).push(v);

      if (seg.kind === 'connector') {
        if (!byJunction.has(seg.junctionId)) byJunction.set(seg.junctionId, []);
        byJunction.get(seg.junctionId).push(v);
      }
    }

    return { bySegment, byJunction };
  }

  /**
   * Find the closest leading vehicle ahead of `vehicle` on the same segment,
   * accounting for active lane changes and exact body width/length.
   */
  findLeaderOnSegment(vehicle, allVehicles, spatialIndex = null) {
    const seg = vehicle.getCurrentSegment();
    if (!seg) return null;

    const candidates = spatialIndex ? spatialIndex.bySegment.get(seg.id) || [] : allVehicles;
    let bestLeader = null;
    let bestGap = Infinity;

    for (const other of candidates) {
      if (other === vehicle || other.finished) continue;
      const otherSeg = other.getCurrentSegment();
      if (!otherSeg || otherSeg.id !== seg.id) continue;

      if (seg.kind === 'lane') {
        const lateralDiff = Math.abs(vehicle.lateralOffset - other.lateralOffset);
        const minLateralClear = (vehicle.props.width + other.props.width) * 0.58;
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
   * Check whether `vehicle` is close behind a vehicle already on the immediate
   * next segment (handles both lane -> connector and connector -> lane merges).
   */
  findLeaderOnNextSegment(vehicle, allVehicles, spatialIndex = null) {
    const seg = vehicle.getCurrentSegment();
    const nextSeg = vehicle.getNextSegment();
    if (!seg || !nextSeg) return null;

    const remaining = seg.length - vehicle.s;
    if (remaining > 10) return null;

    const candidates = spatialIndex ? spatialIndex.bySegment.get(nextSeg.id) || [] : allVehicles;
    let bestLeader = null;
    let bestGap = Infinity;

    for (const other of candidates) {
      if (other === vehicle || other.finished) continue;
      const otherSeg = other.getCurrentSegment();
      if (!otherSeg || otherSeg.id !== nextSeg.id) continue;

      if (nextSeg.kind === 'lane' && seg.kind === 'connector') {
        if (other.laneIndex !== seg.toLaneIndex && other.targetLaneIndex !== seg.toLaneIndex) {
          continue;
        }
      } else if (nextSeg.kind === 'lane' && seg.kind === 'lane') {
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
   * Proximity check inside a junction box for crossing/merging vehicles.
   */
  findJunctionConflictAhead(vehicle, allVehicles, spatialIndex = null) {
    const seg = vehicle.getCurrentSegment();
    if (!seg || seg.kind !== 'connector') return null;

    const candidates = spatialIndex ? spatialIndex.byJunction.get(seg.junctionId) || [] : allVehicles;
    const fx = Math.sin(vehicle.yaw);
    const fz = Math.cos(vehicle.yaw);

    for (const other of candidates) {
      if (other === vehicle || other.finished) continue;
      const otherSeg = other.getCurrentSegment();
      if (!otherSeg || otherSeg.kind !== 'connector') continue;
      if (otherSeg.junctionId !== seg.junctionId) continue;

      const dx = other.x - vehicle.x;
      const dz = other.z - vehicle.z;
      const dist = Math.hypot(dx, dz);
      const safeRadius = (vehicle.props.length + other.props.length) * 0.62;
      if (dist > safeRadius * 1.5) continue;

      const forwardProj = dx * fx + dz * fz;
      if (forwardProj <= 0.12) continue;

      // Deterministic tie-breaker prevents mutual deadlocks.
      if (other.speed > 0.3 || other.id < vehicle.id) {
        const gap = Math.max(0.08, dist - safeRadius);
        return { vehicle: other, gap };
      }
    }
    return null;
  }

  isSpawnClear(seg, spawnS, laneOffset, vehicleLength, allVehicles, minClearance = 3.0) {
    for (const v of allVehicles) {
      if (v.finished) continue;
      const vSeg = v.getCurrentSegment();
      if (!vSeg || vSeg.id !== seg.id) continue;
      if (Math.abs(v.lateralOffset - laneOffset) > 0.85) continue;
      const required = (vehicleLength + v.props.length) * 0.5 + minClearance;
      if (Math.abs(v.s - spawnS) < required) return false;
    }
    return true;
  }
}

/**
 * Manages junction right-of-way, signal cycles, and per-movement conflict
 * reservations so compatible movements proceed simultaneously while crossing
 * or merging movements never collide or deadlock.
 */
export class JunctionController {
  constructor() {
    this.states = new Map(); // junctionId -> control state
    this.greenDuration = 7.5;
    this.amberDuration = 1.6;
    this.allRedDuration = 0.8;
    this.starvationTimeout = 4.5;
  }

  _groupArmPhases(arms) {
    if (arms.length <= 2) return [arms.map((a) => a.id)];
    const phases = [];
    const used = new Set();

    for (let i = 0; i < arms.length; i++) {
      if (used.has(arms[i].id)) continue;
      const group = [arms[i].id];
      used.add(arms[i].id);

      let bestOpp = null;
      let bestDot = -0.5;
      for (let j = i + 1; j < arms.length; j++) {
        if (used.has(arms[j].id)) continue;
        const dot = arms[i].dx * arms[j].dx + arms[i].dz * arms[j].dz;
        if (dot < bestDot) {
          bestDot = dot;
          bestOpp = arms[j];
        }
      }
      if (bestOpp) {
        group.push(bestOpp.id);
        used.add(bestOpp.id);
      }
      phases.push(group);
    }

    return phases;
  }

  _findTJunctionStemArmId(arms) {
    if (arms.length !== 3) return null;
    let bestDot = 1;
    let stemIdx = 0;
    for (let i = 0; i < 3; i++) {
      const a = arms[(i + 1) % 3];
      const b = arms[(i + 2) % 3];
      const dot = a.dx * b.dx + a.dz * b.dz;
      if (dot < bestDot) {
        bestDot = dot;
        stemIdx = i;
      }
    }
    return arms[stemIdx].id;
  }

  rebuild(junctions, rng = Math.random) {
    const nextStates = new Map();
    for (const j of junctions) {
      const prev = this.states.get(j.id);
      const phases = this._groupArmPhases(j.arms);
      const isSignalized = j.type === 'four-way' || j.type === 'multi-way';
      const stemArmId = j.type === 't-junction' ? this._findTJunctionStemArmId(j.arms) : null;

      nextStates.set(j.id, {
        id: j.id,
        type: j.type,
        isSignalized,
        phases,
        phaseIndex: prev ? prev.phaseIndex % phases.length : 0,
        stage: prev ? prev.stage : 'green', // 'green' | 'amber' | 'all-red'
        timer: prev ? prev.timer : rng() * 3.0,
        stemArmId,
        occupants: new Set(), // vehicleId inside junction box
        reservations: new Map(), // connectorId -> Set<vehicleId>
        vehicleLocks: new Map(), // vehicleId -> connectorId
      });
    }
    this.states = nextStates;
  }

  update(dt) {
    for (const st of this.states.values()) {
      if (!st.isSignalized || st.phases.length < 2) continue;
      st.timer += dt;

      if (st.stage === 'green' && st.timer >= this.greenDuration) {
        st.stage = 'amber';
        st.timer = 0;
      } else if (st.stage === 'amber' && st.timer >= this.amberDuration) {
        st.stage = 'all-red';
        st.timer = 0;
      } else if (st.stage === 'all-red' && st.timer >= this.allRedDuration) {
        st.stage = 'green';
        st.timer = 0;
        st.phaseIndex = (st.phaseIndex + 1) % st.phases.length;
      }
    }
  }

  getArmSignal(junctionId, armId) {
    const st = this.states.get(junctionId);
    if (!st || !st.isSignalized) return 'green';
    const activeArms = st.phases[st.phaseIndex];
    if (!activeArms.includes(armId)) return 'red';
    return st.stage === 'amber' ? 'amber' : st.stage === 'all-red' ? 'red' : 'green';
  }

  _hasConflictingReservation(st, connector, vehicleId) {
    if (!connector || !connector.conflicts || !connector.conflicts.length) return false;
    for (const conflictId of connector.conflicts) {
      const holders = st.reservations.get(conflictId);
      if (!holders || !holders.size) continue;
      for (const holderId of holders) {
        if (holderId !== vehicleId) return true;
      }
    }
    return false;
  }

  /**
   * Check whether `vehicle` may safely enter `connector` at `junctionId`.
   * Backwards-compatible when `connector` is passed as null/string.
   */
  canEnterJunction(junctionId, inArmId, vehicle, distanceToMouth, connector = null) {
    const st = this.states.get(junctionId);
    if (!st) return true;

    // Vehicles already holding a reservation / inside the junction keep priority to clear it.
    if (st.vehicleLocks.has(vehicle.id) || st.occupants.has(vehicle.id)) {
      return true;
    }

    // 1. Signal phase check for four-way / multi-way intersections.
    if (st.isSignalized) {
      const sig = this.getArmSignal(junctionId, inArmId);
      if (sig === 'red') return false;
      if (sig === 'amber' && distanceToMouth > 2.2) return false;
    }

    // 2. Movement conflict reservation check (compatible non-crossing movements proceed together!).
    if (connector && this._hasConflictingReservation(st, connector, vehicle.id)) {
      return false;
    }

    // 3. T-junction stem yielding (with starvation timeout so side streets never lock up).
    if (st.type === 't-junction' && inArmId === st.stemArmId) {
      if (st.occupants.size > 0 && (vehicle.waitTime || 0) < this.starvationTimeout) {
        return false;
      }
      if (distanceToMouth < 3.0 && vehicle.speed > 0.6 && (vehicle.waitTime || 0) < 0.35) {
        return false;
      }
    }

    return true;
  }

  reserve(junctionId, connector, vehicleId) {
    const st = this.states.get(junctionId);
    if (!st || !connector) return false;
    if (st.vehicleLocks.get(vehicleId) === connector.id) return true;
    if (this._hasConflictingReservation(st, connector, vehicleId)) return false;

    // Release any stale lock held by this vehicle at this junction first.
    if (st.vehicleLocks.has(vehicleId)) {
      this.release(junctionId, vehicleId);
    }

    if (!st.reservations.has(connector.id)) {
      st.reservations.set(connector.id, new Set());
    }
    st.reservations.get(connector.id).add(vehicleId);
    st.vehicleLocks.set(vehicleId, connector.id);
    st.occupants.add(vehicleId);
    return true;
  }

  release(junctionId, vehicleId) {
    const st = this.states.get(junctionId);
    if (!st) return;
    st.occupants.delete(vehicleId);
    const connId = st.vehicleLocks.get(vehicleId);
    if (connId) {
      st.vehicleLocks.delete(vehicleId);
      const holders = st.reservations.get(connId);
      if (holders) {
        holders.delete(vehicleId);
        if (!holders.size) st.reservations.delete(connId);
      }
    }
  }

  notifyEnter(junctionId, vehicleId, connector = null) {
    const st = this.states.get(junctionId);
    if (!st) return;
    st.occupants.add(vehicleId);
    if (connector) {
      this.reserve(junctionId, connector, vehicleId);
    }
  }

  notifyExit(junctionId, vehicleId) {
    this.release(junctionId, vehicleId);
  }

  getActiveReservationCount(junctionId) {
    const st = this.states.get(junctionId);
    return st ? st.vehicleLocks.size : 0;
  }

  getControlledCount() {
    let count = 0;
    for (const st of this.states.values()) {
      if (st.type !== 'connector') count++;
    }
    return count;
  }
}

/**
 * Controls right-of-way and lightweight signal cycles at junctions:
 * - `connector` (2 arms): free flow.
 * - `t-junction` (3 arms): through-road priority; side-street stem stops/yields.
 * - `four-way` / `multi-way`: alternating opposing-arm signal cycle
 *   (green -> amber -> all-red clearance -> next phase).
 */
export class JunctionController {
  constructor() {
    this.states = new Map(); // junctionId -> control state
    this.greenDuration = 7.5;
    this.amberDuration = 1.6;
    this.allRedDuration = 0.8;
  }

  /**
   * Group junction arms into opposing pairs (roughly collinear directions) so
   * N/S moves together while E/W waits cleanly.
   */
  _groupArmPhases(arms) {
    if (arms.length <= 2) return [arms.map((a) => a.id)];
    const phases = [];
    const used = new Set();

    for (let i = 0; i < arms.length; i++) {
      if (used.has(arms[i].id)) continue;
      const group = [arms[i].id];
      used.add(arms[i].id);

      // Pair with the most opposite unassigned arm (dot product nearest -1).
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

  rebuild(junctions) {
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
        timer: prev ? prev.timer : Math.random() * 3.0,
        stemArmId,
        occupants: new Set(),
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

  canEnterJunction(junctionId, inArmId, vehicle, distanceToMouth) {
    const st = this.states.get(junctionId);
    if (!st) return true;

    // 2-arm connectors always flow freely.
    if (st.type === 'connector') return true;

    // Signalized 4-way / multi-way intersections.
    if (st.isSignalized) {
      const sig = this.getArmSignal(junctionId, inArmId);
      if (sig === 'red') return false;
      if (sig === 'amber' && distanceToMouth > 2.2) return false;
      return true;
    }

    // T-junction: through-road has priority; stem yields when junction is occupied.
    if (st.type === 't-junction' && inArmId === st.stemArmId) {
      if (st.occupants.size > 0 && !st.occupants.has(vehicle.id)) return false;
      // Brief pause/yield check before merging onto through road.
      if (distanceToMouth < 3.0 && vehicle.speed > 0.6 && vehicle.waitTime < 0.35) {
        return false;
      }
      return true;
    }

    return true;
  }

  notifyEnter(junctionId, vehicleId) {
    const st = this.states.get(junctionId);
    if (st) st.occupants.add(vehicleId);
  }

  notifyExit(junctionId, vehicleId) {
    const st = this.states.get(junctionId);
    if (st) st.occupants.delete(vehicleId);
  }

  getControlledCount() {
    let count = 0;
    for (const st of this.states.values()) {
      if (st.type !== 'connector') count++;
    }
    return count;
  }
}

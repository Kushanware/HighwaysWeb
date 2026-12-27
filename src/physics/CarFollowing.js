/**
 * Intelligent Driver Model (IDM) longitudinal car-following controller.
 * Computes smooth acceleration in response to a free-road target speed,
 * a leading vehicle ahead in the same lane, or a virtual stop-line barrier.
 */
export function computeIDMAcceleration(params) {
  const {
    speed,
    desiredSpeed,
    maxAccel,
    comfortableDecel,
    maxBrake,
    minGap,
    timeHeadway,
    leaderGap = Infinity,
    leaderSpeed = speed,
  } = params;

  const v = Math.max(0, speed);
  const v0 = Math.max(0.1, desiredSpeed);
  const a = Math.max(0.1, maxAccel);
  const b = Math.max(0.1, comfortableDecel);

  // Free-road acceleration term.
  const freeTerm = 1 - Math.pow(v / v0, 4);

  let interactionTerm = 0;
  if (Number.isFinite(leaderGap)) {
    const gap = Math.max(0.05, leaderGap);
    const deltaV = v - Math.max(0, leaderSpeed);
    const desiredGap = minGap + Math.max(0, v * timeHeadway + (v * deltaV) / (2 * Math.sqrt(a * b)));
    interactionTerm = Math.pow(desiredGap / gap, 2);
  }

  let accel = a * (freeTerm - interactionTerm);

  // Clamp braking within physical bounds.
  if (accel < -maxBrake) accel = -maxBrake;
  if (accel > a) accel = a;

  // Hard stop cushion when right up against a barrier/leader bumper.
  if (Number.isFinite(leaderGap) && leaderGap <= minGap * 0.45 && v > 0.05) {
    accel = -maxBrake;
  }

  return accel;
}

/**
 * Helper converting a stopping-distance barrier (e.g. red signal stop line) into
 * IDM acceleration by treating it as a stationary leader vehicle.
 */
export function computeBarrierAcceleration(speed, desiredSpeed, props, distanceToStopLine) {
  if (!Number.isFinite(distanceToStopLine)) return Infinity;
  return computeIDMAcceleration({
    speed,
    desiredSpeed,
    maxAccel: props.maxAccel,
    comfortableDecel: props.comfortableDecel,
    maxBrake: props.maxBrake,
    minGap: Math.max(0.35, props.minGap * 0.45),
    timeHeadway: props.timeHeadway * 0.75,
    leaderGap: distanceToStopLine,
    leaderSpeed: 0,
  });
}

/**
 * Longitudinal vehicle motion integrator.
 * Updates speed, arc-length step distance, and subtle suspension pitch/roll hints.
 */
export function integrateVehicleDynamics(state, accel, dt, maxSpeed, maxTurnRate = 0) {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  const clampedAccel = Number.isFinite(accel) ? accel : 0;

  let nextSpeed = state.speed + clampedAccel * safeDt;
  if (nextSpeed < 0) nextSpeed = 0;
  if (nextSpeed > maxSpeed) nextSpeed = maxSpeed;

  // Snap near-zero crawl to crisp standstill so stopped vehicles don't creep past stop lines.
  if (nextSpeed < 0.04 && clampedAccel <= 0) nextSpeed = 0;

  const distanceStep = ((state.speed + nextSpeed) * 0.5) * safeDt;

  // Subtle body pitch (dive under braking, squat under acceleration) & turn roll.
  const targetPitch = Math.max(-0.045, Math.min(0.035, clampedAccel * 0.0045));
  const targetRoll = Math.max(-0.055, Math.min(0.055, maxTurnRate * nextSpeed * 0.0022));
  const smooth = 1 - Math.exp(-10 * safeDt);

  state.accel = clampedAccel;
  state.speed = nextSpeed;
  state.pitch = (state.pitch || 0) + (targetPitch - (state.pitch || 0)) * smooth;
  state.roll = (state.roll || 0) + (targetRoll - (state.roll || 0)) * smooth;

  return distanceStep;
}

/**
 * Normalize angle difference into [-PI, PI].
 */
export function wrapAngleDelta(delta) {
  let d = delta % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Smooth yaw steering system that rotates a vehicle toward a target tangent
 * heading while respecting its maximum steering rate (no instant snapping).
 */
export function computeSteeringYaw(currentYaw, targetX, targetZ, currentX, currentZ, maxSteerRate, dt, speed) {
  const dx = targetX - currentX;
  const dz = targetZ - currentZ;
  if (dx * dx + dz * dz < 1e-6) {
    return { yaw: currentYaw, angularVelocity: 0 };
  }

  const targetYaw = Math.atan2(dx, dz);
  const delta = wrapAngleDelta(targetYaw - currentYaw);

  // Allow crisp alignment when stationary/spawning; smoothly rate-limit when moving.
  if (speed < 0.1 || !Number.isFinite(currentYaw)) {
    return { yaw: targetYaw, angularVelocity: 0 };
  }

  const maxStep = Math.max(0.5, maxSteerRate) * Math.max(0.001, dt);
  const step = Math.max(-maxStep, Math.min(maxStep, delta));
  const angularVelocity = step / Math.max(0.001, dt);
  return { yaw: currentYaw + step, angularVelocity };
}

/**
 * Smooth lateral lane-offset interpolation (used during highway lane changes).
 */
export function stepLateralOffset(currentOffset, targetOffset, changeSpeed, dt) {
  const diff = targetOffset - currentOffset;
  if (Math.abs(diff) <= 1e-3) return targetOffset;
  const maxStep = Math.max(0.2, changeSpeed) * Math.max(0, dt);
  if (Math.abs(diff) <= maxStep) return targetOffset;
  return currentOffset + Math.sign(diff) * maxStep;
}

/**
 * Fixed-timestep simulation clock with spiral-of-death clamping, pause/resume,
 * speed multiplier (e.g. 1x, 2x, 4x), and single-step execution.
 */
export const DEFAULT_FIXED_DT = 1 / 60;

export class SimulationClock {
  constructor({ fixedDt = DEFAULT_FIXED_DT, maxFrameDt = 0.05, maxStepsPerFrame = 8 } = {}) {
    this.fixedDt = fixedDt;
    this.maxFrameDt = maxFrameDt;
    this.maxStepsPerFrame = maxStepsPerFrame;
    this.accumulator = 0;
    this.tickCount = 0;
    this.simTime = 0;
    this.paused = false;
    this.speedMultiplier = 1;
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
    if (this.paused) this.accumulator = 0;
  }

  setSpeedMultiplier(multiplier) {
    const val = Number(multiplier);
    if (Number.isFinite(val) && val > 0) {
      this.speedMultiplier = Math.min(8, Math.max(0.25, val));
    }
  }

  /**
   * Consume real frame elapsed seconds and invoke `stepFn(fixedDt, tickCount)`
   * once per fixed simulation step. Returns the number of steps executed.
   */
  advance(realDt, stepFn) {
    if (this.paused || !Number.isFinite(realDt) || realDt <= 0) return 0;

    const clamped = Math.min(this.maxFrameDt, realDt) * this.speedMultiplier;
    this.accumulator += clamped;

    let steps = 0;
    while (this.accumulator >= this.fixedDt && steps < this.maxStepsPerFrame) {
      this.accumulator -= this.fixedDt;
      this.tickCount += 1;
      this.simTime += this.fixedDt;
      steps += 1;
      if (stepFn) stepFn(this.fixedDt, this.tickCount);
    }

    // Drop excess leftover time if frame fell far behind to avoid spiral-of-death.
    if (steps === this.maxStepsPerFrame && this.accumulator > this.fixedDt) {
      this.accumulator = 0;
    }

    return steps;
  }

  /**
   * Advance exactly one fixed step (works even while paused).
   */
  stepOnce(stepFn) {
    this.tickCount += 1;
    this.simTime += this.fixedDt;
    if (stepFn) stepFn(this.fixedDt, this.tickCount);
    return 1;
  }

  reset() {
    this.accumulator = 0;
    this.tickCount = 0;
    this.simTime = 0;
  }
}

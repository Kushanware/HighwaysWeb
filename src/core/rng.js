/**
 * Seeded deterministic pseudo-random number generator (Mulberry32).
 * Enables reproducible traffic spawning, signal offsets, and replay testing.
 */
export class SeededRNG {
  constructor(seed = 1337) {
    this.initialSeed = seed >>> 0;
    this.state = this.initialSeed;
  }

  /**
   * Return a deterministic float in [0, 1).
   */
  next() {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min, max) {
    return min + (max - min) * this.next();
  }

  int(min, maxInclusive) {
    return Math.floor(this.range(min, maxInclusive + 1));
  }

  pick(array) {
    if (!array || !array.length) return undefined;
    return array[Math.floor(this.next() * array.length)];
  }

  getState() {
    return this.state >>> 0;
  }

  setState(state) {
    this.state = state >>> 0;
  }

  reset(seed = this.initialSeed) {
    this.initialSeed = seed >>> 0;
    this.state = this.initialSeed;
  }
}

export function createSeededFn(seed = 1337) {
  const rng = new SeededRNG(seed);
  const fn = () => rng.next();
  fn.rng = rng;
  return fn;
}

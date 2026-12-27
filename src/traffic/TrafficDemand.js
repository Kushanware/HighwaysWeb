export const DENSITY_MULTIPLIERS = Object.freeze({
  low: 0.55,
  normal: 1.0,
  high: 1.65,
});

/**
 * Estimates desired traffic volume and spawn pacing from road network size,
 * road hierarchy (highways attract more vehicles), and chosen density preset.
 */
export class TrafficDemand {
  constructor(density = 'normal') {
    this.density = density in DENSITY_MULTIPLIERS ? density : 'normal';
    this.maxVehicles = 90;
  }

  setDensity(density) {
    if (density in DENSITY_MULTIPLIERS) {
      this.density = density;
    }
  }

  getTargetVehicleCount(roads) {
    if (!roads || !roads.length) return 0;
    let weightedLength = 0;
    for (const road of roads) {
      const factor = road.type === 'highway' ? 0.24 : road.type === 'avenue' ? 0.18 : 0.13;
      weightedLength += road.length * factor;
    }
    const mult = DENSITY_MULTIPLIERS[this.density];
    const target = Math.round(weightedLength * mult);
    return Math.max(roads.length > 0 ? 2 : 0, Math.min(this.maxVehicles, target));
  }

  getSpawnInterval(activeCount, targetCount) {
    if (targetCount <= 0 || activeCount >= targetCount) return Infinity;
    const deficitRatio = Math.max(0.15, (targetCount - activeCount) / targetCount);
    const mult = DENSITY_MULTIPLIERS[this.density];
    return Math.max(0.32, (1.1 / mult) * (1 - deficitRatio * 0.55));
  }
}

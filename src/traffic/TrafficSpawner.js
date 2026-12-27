import { pickVehicleCategory } from '../assets/VehicleAssets.js';

/**
 * Spawns vehicles onto clear open entry lanes (or clear road spans when all
 * roads form a closed loop), assigning each a connected multi-hop route.
 */
export class TrafficSpawner {
  constructor({ laneManager, routePlanner, collisionSystem, vehicleFactory }) {
    this.laneManager = laneManager;
    this.routePlanner = routePlanner;
    this.collisionSystem = collisionSystem;
    this.vehicleFactory = vehicleFactory;
  }

  trySpawn(activeVehicles, { initialScatter = false, rng = Math.random } = {}) {
    const entryPool = this.laneManager.entryLanes;
    const allPool = this.laneManager.laneSegments;
    const pool = !initialScatter && entryPool.length ? entryPool : allPool;
    if (!pool.length) return null;

    // Shuffle a few random attempts so spawns spread naturally across the map.
    const maxAttempts = Math.min(10, pool.length * 2);
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const startLane = pool[Math.floor(rng() * pool.length)];
      if (!startLane || startLane.length < 3.5) continue;

      const laneIndex = Math.floor(rng() * startLane.laneOffsets.length);
      const laneOffset = startLane.laneOffsets[laneIndex];
      const spawnS = initialScatter
        ? Math.min(startLane.length - 2.0, Math.max(1.2, rng() * startLane.length * 0.8))
        : 0.8;

      const category = pickVehicleCategory(rng);
      const clear = this.collisionSystem.isSpawnClear(
        startLane,
        spawnS,
        laneOffset,
        category.length,
        activeVehicles,
        2.6
      );
      if (!clear) continue;

      const route = this.routePlanner.planTrip(startLane, { maxHops: 6, rng });
      if (!route.length) continue;

      const initialSpeed = initialScatter
        ? startLane.speedLimit * (0.45 + rng() * 0.35)
        : startLane.speedLimit * 0.55;

      return this.vehicleFactory.createVehicle({
        route,
        laneIndex,
        startS: spawnS,
        initialSpeed,
        categoryId: category.id,
        rng,
      });
    }

    return null;
  }
}

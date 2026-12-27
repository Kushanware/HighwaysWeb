import { EventBus } from '../core/events.js';
import { SeededRNG } from '../core/rng.js';
import { CollisionSystem } from '../physics/CollisionSystem.js';
import { TrafficVehicleFactory } from '../vehicles/VehicleFactory.js';
import { JunctionController } from './JunctionController.js';
import { LaneManager } from './LaneManager.js';
import { RoutePlanner } from './RoutePlanner.js';
import { TrafficDemand } from './TrafficDemand.js';
import { TrafficSpawner } from './TrafficSpawner.js';

/**
 * Top-level deterministic traffic simulation orchestrator.
 * Owns lane graph, route planner, junction signals/priority, demand pacing,
 * seeded RNG, event bus, collision checks, and active VehicleController instances.
 */
export class TrafficManager {
  constructor({ vehicleGroup, assetManager, roadNetwork, seed = 1337 }) {
    this.vehicleGroup = vehicleGroup;
    this.roadNetwork = roadNetwork;

    this.rng = new SeededRNG(seed);
    this._rngFn = () => this.rng.next();
    this.events = new EventBus();

    this.laneManager = new LaneManager();
    this.routePlanner = new RoutePlanner(this.laneManager);
    this.junctionController = new JunctionController();
    this.collisionSystem = new CollisionSystem();
    this.demand = new TrafficDemand('normal');
    this.vehicleFactory = new TrafficVehicleFactory(assetManager);
    this.spawner = new TrafficSpawner({
      laneManager: this.laneManager,
      routePlanner: this.routePlanner,
      collisionSystem: this.collisionSystem,
      vehicleFactory: this.vehicleFactory,
    });

    this.vehicles = [];
    this.running = false;
    this.spawnTimer = 0;
    this.totalSpawned = 0;
    this.totalCompleted = 0;
    this.lastRebuildStats = { retained: 0, replanned: 0, removed: 0 };
  }

  setSeed(seed) {
    this.rng.reset(seed);
  }

  /**
   * Rebuild the directed lane graph and junction controllers whenever roads change.
   * Preserves unaffected vehicles whose current segments remain valid, replans
   * vehicles whose downstream routes changed, and cleanly removes only impacted ones.
   */
  rebuild() {
    const roads = this.roadNetwork.getRoadList();
    const junctions = this.roadNetwork.junctions;

    this.laneManager.build(roads, junctions);
    this.junctionController.rebuild(junctions, this._rngFn);

    if (!roads.length) {
      const removed = this.vehicles.length;
      this.clearVehicles();
      this.running = false;
      this.lastRebuildStats = { retained: 0, replanned: 0, removed };
      this.events.emit('rebuild', this.lastRebuildStats);
      return this.lastRebuildStats;
    }

    let retained = 0;
    let replanned = 0;
    let removed = 0;

    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      const curSeg = v.getCurrentSegment();
      const freshCur = curSeg ? this.laneManager.getSegment(curSeg.id) : null;

      // Remove only if current segment disappeared, changed length, or vehicle is past end.
      if (
        !freshCur ||
        Math.abs(freshCur.length - curSeg.length) > 0.05 ||
        v.s >= freshCur.length - 1e-4
      ) {
        this._removeVehicleAt(i);
        removed += 1;
        continue;
      }

      // Check whether the rest of the vehicle's planned route is still valid & unchanged.
      const remainingRoute = v.route.slice(v.segmentIndex);
      let routeIntact = true;
      const reboundRoute = [];
      for (const seg of remainingRoute) {
        const fresh = this.laneManager.getSegment(seg.id);
        if (!fresh || Math.abs(fresh.length - seg.length) > 0.05) {
          routeIntact = false;
          break;
        }
        reboundRoute.push(fresh);
      }

      if (routeIntact) {
        v.route = reboundRoute;
        v.segmentIndex = 0;
        if (freshCur.kind === 'lane') {
          const maxIdx = Math.max(0, freshCur.laneOffsets.length - 1);
          v.laneIndex = Math.min(v.laneIndex, maxIdx);
          v.targetLaneIndex = Math.min(v.targetLaneIndex, maxIdx);
          v.lateralOffset = freshCur.laneOffsets[v.laneIndex] ?? 0;
        }
        if (freshCur.kind === 'connector') {
          this.junctionController.reserve(freshCur.junctionId, freshCur, v.id);
        }
        retained += 1;
        continue;
      }

      // If vehicle is on an untouched lane segment, replan downstream without losing position.
      if (freshCur.kind === 'lane') {
        const newRoute = this.routePlanner.planTrip(freshCur, v.targetLaneIndex, {
          maxHops: 6,
          rng: this._rngFn,
        });
        if (newRoute.length) {
          v.route = newRoute;
          v.segmentIndex = 0;
          replanned += 1;
          continue;
        }
      }

      // Otherwise remove cleanly so no vehicle stalls on an invalid connector.
      this._removeVehicleAt(i);
      removed += 1;
    }

    if (this.running && this.vehicles.length === 0) {
      this.seedInitialTraffic();
    }

    this.lastRebuildStats = { retained, replanned, removed };
    this.events.emit('rebuild', this.lastRebuildStats);
    return this.lastRebuildStats;
  }

  seedInitialTraffic() {
    const target = this.demand.getTargetVehicleCount(this.roadNetwork.getRoadList());
    const initialCount = Math.min(target, Math.max(2, Math.ceil(target * 0.65)));
    for (let i = 0; i < initialCount; i++) {
      const v = this.spawner.trySpawn(this.vehicles, { initialScatter: true, rng: this._rngFn });
      if (!v) break;
      this._registerVehicle(v);
    }
    this.spawnTimer = 0;
  }

  _registerVehicle(vehicle) {
    if (vehicle.mesh && this.vehicleGroup) {
      this.vehicleGroup.add(vehicle.mesh);
    }
    this.vehicles.push(vehicle);
    this.totalSpawned += 1;
  }

  _removeVehicleAt(index) {
    const v = this.vehicles[index];
    const seg = v.getCurrentSegment();
    if (seg && seg.kind === 'connector') {
      this.junctionController.release(seg.junctionId, v.id);
    }
    const nextSeg = v.getNextSegment();
    if (nextSeg && nextSeg.kind === 'connector') {
      this.junctionController.release(nextSeg.junctionId, v.id);
    }
    if (v.mesh && this.vehicleGroup) {
      this.vehicleGroup.remove(v.mesh);
    }
    this.vehicles.splice(index, 1);
  }

  clearVehicles() {
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      this._removeVehicleAt(i);
    }
    this.spawnTimer = 0;
  }

  start() {
    if (!this.roadNetwork.getRoadList().length) return false;
    this.running = true;
    if (!this.vehicles.length) {
      this.rebuild();
    }
    return true;
  }

  pause() {
    this.running = false;
  }

  reset(seed = this.rng.initialSeed) {
    this.running = false;
    this.clearVehicles();
    this.rng.reset(seed);
    this.vehicleFactory.nextId = 1;
    this.totalSpawned = 0;
    this.totalCompleted = 0;
    this.lastRebuildStats = { retained: 0, replanned: 0, removed: 0 };
  }

  setDensity(density) {
    this.demand.setDensity(density);
  }

  update(dt) {
    if (!this.running || dt <= 0) return;
    const safeDt = Math.min(0.05, dt);

    // 1. Advance junction signals.
    this.junctionController.update(safeDt);

    // 2. Spawn new vehicles to match demand.
    const roads = this.roadNetwork.getRoadList();
    const targetCount = this.demand.getTargetVehicleCount(roads);
    const interval = this.demand.getSpawnInterval(this.vehicles.length, targetCount);
    if (Number.isFinite(interval)) {
      this.spawnTimer += safeDt;
      if (this.spawnTimer >= interval) {
        const spawned = this.spawner.trySpawn(this.vehicles, {
          initialScatter: false,
          rng: this._rngFn,
        });
        if (spawned) {
          this._registerVehicle(spawned);
        }
        this.spawnTimer = 0;
      }
    }

    // 3. Advance physics and steering for every vehicle with broad-phase spatial index.
    const spatialIndex = this.collisionSystem.buildSpatialIndex(this.vehicles);
    const context = {
      allVehicles: this.vehicles,
      collisionSystem: this.collisionSystem,
      junctionController: this.junctionController,
      spatialIndex,
      laneManager: this.laneManager,
    };

    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      v.update(safeDt, context);
      if (v.finished) {
        this._removeVehicleAt(i);
        this.totalCompleted += 1;
      }
    }
  }

  getStats() {
    let waiting = 0;
    let speedSum = 0;
    for (const v of this.vehicles) {
      if (v.state === 'waiting') waiting += 1;
      speedSum += v.speed;
    }
    return {
      running: this.running,
      seed: this.rng.initialSeed,
      activeVehicles: this.vehicles.length,
      waitingAtJunctions: waiting,
      avgSpeed: this.vehicles.length ? speedSum / this.vehicles.length : 0,
      junctionsControlled: this.junctionController.getControlledCount(),
      totalSpawned: this.totalSpawned,
      totalCompleted: this.totalCompleted,
      laneSegments: this.laneManager.laneSegments.length,
      connectors: this.laneManager.connectors.length,
      lastRebuildStats: { ...this.lastRebuildStats },
    };
  }
}

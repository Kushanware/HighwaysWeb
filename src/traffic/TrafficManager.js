import { CollisionSystem } from '../physics/CollisionSystem.js';
import { TrafficVehicleFactory } from '../vehicles/VehicleFactory.js';
import { JunctionController } from './JunctionController.js';
import { LaneManager } from './LaneManager.js';
import { RoutePlanner } from './RoutePlanner.js';
import { TrafficDemand } from './TrafficDemand.js';
import { TrafficSpawner } from './TrafficSpawner.js';

/**
 * Top-level traffic simulation orchestrator.
 * Owns lane graph, route planner, junction signals/priority, demand pacing,
 * spawner, collision checks, and active VehicleController instances.
 */
export class TrafficManager {
  constructor({ vehicleGroup, assetManager, roadNetwork }) {
    this.vehicleGroup = vehicleGroup;
    this.roadNetwork = roadNetwork;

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
  }

  /**
   * Rebuild the directed lane graph and junction controllers whenever the
   * player adds, deletes, undoes, redoes, or clears roads.
   */
  rebuild() {
    const roads = this.roadNetwork.getRoadList();
    const junctions = this.roadNetwork.junctions;

    this.laneManager.build(roads, junctions);
    this.junctionController.rebuild(junctions);

    // Clear existing vehicles cleanly so none drive on removed/stale spans.
    this.clearVehicles();
    if (!roads.length) {
      this.running = false;
      return;
    }

    if (this.running) {
      this.seedInitialTraffic();
    }
  }

  seedInitialTraffic() {
    const target = this.demand.getTargetVehicleCount(this.roadNetwork.getRoadList());
    const initialCount = Math.min(target, Math.max(2, Math.ceil(target * 0.65)));
    for (let i = 0; i < initialCount; i++) {
      const v = this.spawner.trySpawn(this.vehicles, { initialScatter: true });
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

  reset() {
    this.running = false;
    this.clearVehicles();
    this.totalSpawned = 0;
    this.totalCompleted = 0;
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
        const spawned = this.spawner.trySpawn(this.vehicles, { initialScatter: false });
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
      activeVehicles: this.vehicles.length,
      waitingAtJunctions: waiting,
      avgSpeed: this.vehicles.length ? speedSum / this.vehicles.length : 0,
      junctionsControlled: this.junctionController.getControlledCount(),
      totalSpawned: this.totalSpawned,
      totalCompleted: this.totalCompleted,
      laneSegments: this.laneManager.laneSegments.length,
      connectors: this.laneManager.connectors.length,
    };
  }
}

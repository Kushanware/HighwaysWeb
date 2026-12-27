import { pickVehicleCategory } from '../assets/VehicleAssets.js';
import { getVehicleProperties } from '../physics/VehicleProperties.js';
import { VehicleController } from './VehicleController.js';

/**
 * Simulation-level vehicle factory bridging the Task 02 AssetManager (GLB or
 * procedural fallback models) with physical driving profiles and VehicleController.
 */
export class TrafficVehicleFactory {
  constructor(assetManager) {
    this.assetManager = assetManager;
    this.nextId = 1;
  }

  createVehicle({ route, laneIndex = 0, startS = 0, initialSpeed = 0, categoryId = null, rng = Math.random }) {
    const category = categoryId ? { id: categoryId, assetId: `vehicle.${categoryId}` } : pickVehicleCategory(rng);
    const props = getVehicleProperties(category.id);
    const mesh = this.assetManager ? this.assetManager.instantiate(category.assetId) : null;

    return new VehicleController({
      id: this.nextId++,
      category: category.id,
      props,
      mesh,
      route,
      laneIndex,
      startS,
      initialSpeed,
      rng,
    });
  }
}

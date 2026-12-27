import { VEHICLE_CATEGORIES } from '../assets/VehicleAssets.js';
import { ROAD_PRESETS, getRoadPreset } from '../road/catalogue.js';

/**
 * Physical driving parameters per vehicle category (world units / seconds).
 * Tuned so vehicles feel weighty, readable, and realistic at game camera scale.
 */
export const VEHICLE_PHYSICS_PROFILES = Object.freeze({
  car: {
    id: 'car',
    maxSpeed: 11.5,
    maxAccel: 4.2,
    comfortableDecel: 4.6,
    maxBrake: 9.0,
    minGap: 1.35,
    timeHeadway: 0.9,
    wheelbase: 1.15,
    maxSteerRate: 4.5,
    laneChangeSpeed: 2.2,
    laneChangeCooldown: 2.4,
    turnSpeedFactor: 0.62,
    length: VEHICLE_CATEGORIES.car.length,
    width: VEHICLE_CATEGORIES.car.width,
  },
  suv: {
    id: 'suv',
    maxSpeed: 10.8,
    maxAccel: 3.7,
    comfortableDecel: 4.2,
    maxBrake: 8.4,
    minGap: 1.5,
    timeHeadway: 0.98,
    wheelbase: 1.25,
    maxSteerRate: 4.1,
    laneChangeSpeed: 2.0,
    laneChangeCooldown: 2.8,
    turnSpeedFactor: 0.58,
    length: VEHICLE_CATEGORIES.suv.length,
    width: VEHICLE_CATEGORIES.suv.width,
  },
  van: {
    id: 'van',
    maxSpeed: 9.6,
    maxAccel: 3.1,
    comfortableDecel: 3.8,
    maxBrake: 7.6,
    minGap: 1.65,
    timeHeadway: 1.08,
    wheelbase: 1.35,
    maxSteerRate: 3.7,
    laneChangeSpeed: 1.75,
    laneChangeCooldown: 3.2,
    turnSpeedFactor: 0.54,
    length: VEHICLE_CATEGORIES.van.length,
    width: VEHICLE_CATEGORIES.van.width,
  },
  delivery: {
    id: 'delivery',
    maxSpeed: 8.8,
    maxAccel: 2.5,
    comfortableDecel: 3.4,
    maxBrake: 7.0,
    minGap: 1.9,
    timeHeadway: 1.2,
    wheelbase: 1.55,
    maxSteerRate: 3.2,
    laneChangeSpeed: 1.45,
    laneChangeCooldown: 3.8,
    turnSpeedFactor: 0.5,
    length: VEHICLE_CATEGORIES.delivery.length,
    width: VEHICLE_CATEGORIES.delivery.width,
  },
  bus: {
    id: 'bus',
    maxSpeed: 8.0,
    maxAccel: 2.0,
    comfortableDecel: 2.9,
    maxBrake: 6.2,
    minGap: 2.2,
    timeHeadway: 1.35,
    wheelbase: 2.15,
    maxSteerRate: 2.6,
    laneChangeSpeed: 1.2,
    laneChangeCooldown: 4.5,
    turnSpeedFactor: 0.46,
    length: VEHICLE_CATEGORIES.bus.length,
    width: VEHICLE_CATEGORIES.bus.width,
  },
  truck: {
    id: 'truck',
    maxSpeed: 7.6,
    maxAccel: 1.8,
    comfortableDecel: 2.6,
    maxBrake: 5.8,
    minGap: 2.4,
    timeHeadway: 1.45,
    wheelbase: 2.25,
    maxSteerRate: 2.4,
    laneChangeSpeed: 1.1,
    laneChangeCooldown: 5.0,
    turnSpeedFactor: 0.44,
    length: VEHICLE_CATEGORIES.truck.length,
    width: VEHICLE_CATEGORIES.truck.width,
  },
});

export const ROAD_SPEED_LIMITS = Object.freeze(
  Object.fromEntries(Object.entries(ROAD_PRESETS).map(([id, p]) => [id, p.speedLimit]))
);

export function getVehicleProperties(categoryId) {
  return VEHICLE_PHYSICS_PROFILES[categoryId] || VEHICLE_PHYSICS_PROFILES.car;
}

export function getRoadSpeedLimit(roadType) {
  return ROAD_SPEED_LIMITS[roadType] ?? getRoadPreset(roadType).speedLimit;
}

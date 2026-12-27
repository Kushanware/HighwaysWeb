import * as THREE from 'three';

/**
 * Catalog metadata for all 6 vehicle categories. Pure data so tests can inspect
 * proportions, speeds, and colors without needing WebGL.
 */
export const VEHICLE_CATEGORIES = Object.freeze({
  car: {
    id: 'car',
    assetId: 'vehicle.car',
    length: 1.55,
    width: 0.78,
    wheelRadius: 0.14,
    speedFactor: 1.05,
    weight: 42,
    colors: [0xc44332, 0xeae7dc, 0x366ea6, 0xddab3d, 0x4b7f64, 0x5c6470],
  },
  suv: {
    id: 'suv',
    assetId: 'vehicle.suv',
    length: 1.72,
    width: 0.86,
    wheelRadius: 0.17,
    speedFactor: 0.98,
    weight: 22,
    colors: [0x2e4c6b, 0x4f6152, 0xe3dfd5, 0x8b4636, 0x42474f],
  },
  van: {
    id: 'van',
    assetId: 'vehicle.van',
    length: 1.88,
    width: 0.86,
    wheelRadius: 0.16,
    speedFactor: 0.88,
    weight: 14,
    colors: [0xedece4, 0xd4d9df, 0x3d6386, 0xc77d34],
  },
  delivery: {
    id: 'delivery',
    assetId: 'vehicle.delivery',
    length: 2.25,
    width: 0.92,
    wheelRadius: 0.18,
    speedFactor: 0.78,
    weight: 10,
    colors: [0xf1efe7, 0xd8a33a, 0x3a6a9c],
  },
  bus: {
    id: 'bus',
    assetId: 'vehicle.bus',
    length: 3.1,
    width: 0.98,
    wheelRadius: 0.19,
    speedFactor: 0.68,
    weight: 6,
    colors: [0xd99b2e, 0x2f6fa3, 0xc94a38, 0x4d8768],
  },
  truck: {
    id: 'truck',
    assetId: 'vehicle.truck',
    length: 3.2,
    width: 1.0,
    wheelRadius: 0.2,
    speedFactor: 0.64,
    weight: 6,
    colors: [0x9e3e34, 0x3c5f80, 0x5c685e, 0xc49034],
  },
});

export function pickVehicleCategory(rng = Math.random) {
  const entries = Object.values(VEHICLE_CATEGORIES);
  const total = entries.reduce((sum, e) => sum + e.weight, 0);
  let r = rng() * total;
  for (const e of entries) {
    r -= e.weight;
    if (r <= 0) return e;
  }
  return VEHICLE_CATEGORIES.car;
}

/**
 * Shared low-poly procedural vehicle factory.
 * Reuses tire, rim, window, headlight, taillight, and body-material caches so
 * dozens of vehicles render with minimal memory and shader switches.
 * Every vehicle faces +Z with its wheel bottoms flush on y = 0.
 */
export class VehicleFactory {
  constructor() {
    this.unitBox = new THREE.BoxGeometry(1, 1, 1);
    this.wheelGeom = new THREE.CylinderGeometry(1, 1, 1, 10);
    this.wheelGeom.rotateZ(Math.PI / 2);

    this.tireMat = new THREE.MeshStandardMaterial({ color: 0x232528, roughness: 0.92 });
    this.rimMat = new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.4, metalness: 0.45 });
    this.glassMat = new THREE.MeshStandardMaterial({ color: 0x2a455a, roughness: 0.18, metalness: 0.35 });
    this.headlightMat = new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xffe094,
      emissiveIntensity: 0.65,
      roughness: 0.2,
    });
    this.taillightMat = new THREE.MeshStandardMaterial({
      color: 0xc82b24,
      emissive: 0x8f1a16,
      emissiveIntensity: 0.55,
      roughness: 0.3,
    });
    this.cargoMat = new THREE.MeshStandardMaterial({ color: 0xeae8e0, roughness: 0.68, metalness: 0.05 });
    this.darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x2f3338, roughness: 0.85 });

    this.bodyMats = new Map(); // hex -> MeshStandardMaterial
  }

  _getBodyMat(hex) {
    if (!this.bodyMats.has(hex)) {
      this.bodyMats.set(
        hex,
        new THREE.MeshStandardMaterial({ color: hex, roughness: 0.48, metalness: 0.18 })
      );
    }
    return this.bodyMats.get(hex);
  }

  _addBox(group, w, h, l, x, y, z, mat, castShadow = true) {
    const m = new THREE.Mesh(this.unitBox, mat);
    m.scale.set(w, h, l);
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    m.userData.sharedGeometry = true;
    m.userData.sharedMaterial = true;
    group.add(m);
    return m;
  }

  _addWheelPair(group, halfTrack, radius, width, z) {
    for (const sign of [-1, 1]) {
      const tire = new THREE.Mesh(this.wheelGeom, this.tireMat);
      tire.scale.set(width, radius, radius);
      tire.position.set(sign * halfTrack, radius, z);
      tire.castShadow = true;
      tire.userData.sharedGeometry = true;
      tire.userData.sharedMaterial = true;
      group.add(tire);

      const rim = new THREE.Mesh(this.wheelGeom, this.rimMat);
      rim.scale.set(width * 1.06, radius * 0.52, radius * 0.52);
      rim.position.set(sign * halfTrack, radius, z);
      rim.userData.sharedGeometry = true;
      rim.userData.sharedMaterial = true;
      group.add(rim);
    }
  }

  _addLights(group, width, bodyY, frontZ, rearZ) {
    const lx = width * 0.34;
    for (const sign of [-1, 1]) {
      this._addBox(group, 0.13, 0.08, 0.04, sign * lx, bodyY, frontZ, this.headlightMat, false);
      this._addBox(group, 0.15, 0.075, 0.04, sign * lx, bodyY, rearZ, this.taillightMat, false);
    }
  }

  buildVehicle(categoryId, colorHex = null) {
    const spec = VEHICLE_CATEGORIES[categoryId] || VEHICLE_CATEGORIES.car;
    const chosenColor = colorHex ?? spec.colors[Math.floor(Math.random() * spec.colors.length)];
    const bodyMat = this._getBodyMat(chosenColor);
    const g = new THREE.Group();
    g.userData.vehicleType = spec.id;

    switch (spec.id) {
      case 'suv': {
        this._addBox(g, 0.86, 0.32, 1.72, 0, 0.32, 0, bodyMat);
        this._addBox(g, 0.78, 0.3, 1.1, 0, 0.62, -0.1, bodyMat);
        this._addBox(g, 0.8, 0.2, 0.98, 0, 0.61, -0.09, this.glassMat, false);
        this._addBox(g, 0.62, 0.03, 0.78, 0, 0.785, -0.12, this.darkTrimMat, false);
        this._addWheelPair(g, 0.42, spec.wheelRadius, 0.12, 0.54);
        this._addWheelPair(g, 0.42, spec.wheelRadius, 0.12, -0.52);
        this._addLights(g, 0.86, 0.33, 0.86, -0.86);
        break;
      }
      case 'van': {
        this._addBox(g, 0.86, 0.62, 1.86, 0, 0.46, 0, bodyMat);
        this._addBox(g, 0.8, 0.23, 0.56, 0, 0.56, 0.67, this.glassMat, false);
        this._addBox(g, 0.88, 0.08, 0.1, 0, 0.2, 0.91, this.darkTrimMat, false);
        this._addWheelPair(g, 0.42, spec.wheelRadius, 0.11, 0.58);
        this._addWheelPair(g, 0.42, spec.wheelRadius, 0.11, -0.58);
        this._addLights(g, 0.86, 0.32, 0.93, -0.93);
        break;
      }
      case 'delivery': {
        // Separate cab + tall white cargo box.
        this._addBox(g, 0.84, 0.48, 0.7, 0, 0.42, 0.74, bodyMat);
        this._addBox(g, 0.78, 0.22, 0.38, 0, 0.54, 0.93, this.glassMat, false);
        this._addBox(g, 0.92, 0.82, 1.48, 0, 0.64, -0.36, this.cargoMat);
        this._addBox(g, 0.94, 0.1, 2.1, 0, 0.22, 0, this.darkTrimMat, false);
        this._addWheelPair(g, 0.43, spec.wheelRadius, 0.12, 0.74);
        this._addWheelPair(g, 0.43, spec.wheelRadius, 0.12, -0.68);
        this._addLights(g, 0.84, 0.3, 1.09, -1.1);
        break;
      }
      case 'bus': {
        this._addBox(g, 0.98, 0.86, 3.1, 0, 0.61, 0, bodyMat);
        this._addBox(g, 1.0, 0.28, 2.75, 0, 0.72, 0.08, this.glassMat, false);
        this._addBox(g, 0.92, 0.26, 0.06, 0, 0.72, 1.54, this.glassMat, false);
        this._addBox(g, 0.54, 0.1, 0.7, 0, 1.08, 0.45, this.cargoMat, false);
        this._addBox(g, 0.54, 0.1, 0.58, 0, 1.08, -0.62, this.cargoMat, false);
        this._addWheelPair(g, 0.47, spec.wheelRadius, 0.13, 0.95);
        this._addWheelPair(g, 0.47, spec.wheelRadius, 0.13, -0.95);
        this._addLights(g, 0.98, 0.34, 1.55, -1.55);
        break;
      }
      case 'truck': {
        // Heavy truck cab + long cargo trailer with dual rear axles.
        this._addBox(g, 0.94, 0.7, 0.78, 0, 0.55, 1.15, bodyMat);
        this._addBox(g, 0.86, 0.26, 0.34, 0, 0.7, 1.4, this.glassMat, false);
        this._addBox(g, 1.0, 0.14, 3.05, 0, 0.27, -0.05, this.darkTrimMat, false);
        this._addBox(g, 1.0, 0.96, 2.28, 0, 0.82, -0.44, this.cargoMat);
        this._addWheelPair(g, 0.47, spec.wheelRadius, 0.13, 1.12);
        this._addWheelPair(g, 0.47, spec.wheelRadius, 0.13, -0.68);
        this._addWheelPair(g, 0.47, spec.wheelRadius, 0.13, -1.16);
        this._addLights(g, 0.94, 0.34, 1.54, -1.58);
        break;
      }
      case 'car':
      default: {
        // Classic sedan silhouette.
        this._addBox(g, 0.78, 0.24, 1.55, 0, 0.26, 0, bodyMat);
        this._addBox(g, 0.68, 0.23, 0.82, 0, 0.48, -0.06, bodyMat);
        this._addBox(g, 0.7, 0.16, 0.72, 0, 0.47, -0.06, this.glassMat, false);
        this._addWheelPair(g, 0.38, spec.wheelRadius, 0.1, 0.46);
        this._addWheelPair(g, 0.38, spec.wheelRadius, 0.1, -0.46);
        this._addLights(g, 0.78, 0.27, 0.78, -0.78);
        break;
      }
    }

    return g;
  }

  registerWithAssetManager(assetManager) {
    for (const spec of Object.values(VEHICLE_CATEGORIES)) {
      assetManager.registerFallback(spec.assetId, (opts = {}) =>
        this.buildVehicle(spec.id, opts.color ?? null)
      );
    }
  }

  dispose() {
    this.unitBox.dispose();
    this.wheelGeom.dispose();
    this.tireMat.dispose();
    this.rimMat.dispose();
    this.glassMat.dispose();
    this.headlightMat.dispose();
    this.taillightMat.dispose();
    this.cargoMat.dispose();
    this.darkTrimMat.dispose();
    for (const m of this.bodyMats.values()) m.dispose();
    this.bodyMats.clear();
  }
}

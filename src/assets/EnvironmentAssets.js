import * as THREE from 'three';

// Shared lake geometry transform constants (kept synced with terrain in main.js).
export const LAKE_CENTER = { x: 24, z: 24 };
export const LAKE_SCALE = { x: 1.25, z: 0.75 };

// Pre-sampled convex-ish polygon approximating the bezier lake shoreline in world XZ.
const LAKE_LOCAL_POLY = [
  [-15, -5], [-9, -12], [0, -15], [10, -15], [19, -11],
  [27, -4], [30, 5], [27, 13], [19, 19], [9, 22],
  [-2, 19], [-12, 13], [-19, 6], [-20, -1],
];

/**
 * Pure point-in-polygon lake exclusion test with configurable shoreline buffer.
 * Works identically in Node tests and the browser.
 */
export function isInsideLake(x, z, buffer = 2.0) {
  const lx = (x - LAKE_CENTER.x) / (LAKE_SCALE.x + buffer * 0.04);
  const lz = -(z - LAKE_CENTER.z) / (LAKE_SCALE.z + buffer * 0.04);

  let inside = false;
  for (let i = 0, j = LAKE_LOCAL_POLY.length - 1; i < LAKE_LOCAL_POLY.length; j = i++) {
    const xi = LAKE_LOCAL_POLY[i][0];
    const zi = LAKE_LOCAL_POLY[i][1];
    const xj = LAKE_LOCAL_POLY[j][0];
    const zj = LAKE_LOCAL_POLY[j][1];
    const intersect = zi > lz !== zj > lz && lx < ((xj - xi) * (lz - zi)) / (zj - zi + 1e-8) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Compute minimum squared XZ distance from point (x, z) to any road centerline segment.
 */
export function isNearAnyRoad(x, z, roads, extraMargin = 0) {
  for (const road of roads) {
    const samples = road.samples;
    if (!samples || samples.length < 2) continue;
    const widthPad =
      (road.type === 'highway' ? 2.9 : road.type === 'avenue' ? 2.1 : 1.6) + extraMargin;
    const maxDistSq = widthPad * widthPad;

    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];
      const abx = b.x - a.x;
      const abz = b.z - a.z;
      const lenSq = abx * abx + abz * abz;
      let t = 0;
      if (lenSq > 1e-6) {
        t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / lenSq));
      }
      const dx = x - (a.x + abx * t);
      const dz = z - (a.z + abz * t);
      if (dx * dx + dz * dz <= maxDistSq) return true;
    }
  }
  return false;
}

/**
 * Deterministic PRNG so scenery stays consistent across reloads.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Manages procedural vegetation (instanced), buildings, and roadside props.
 * Supports assetManager fallback registration, quality scaling, and dynamic
 * road clearance so nothing pokes through roads or sits inside the lake.
 */
export class EnvironmentManager {
  constructor(scene, assetManager) {
    this.scene = scene;
    this.assetManager = assetManager;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.sharedGeoms = [];
    this.sharedMats = [];

    this.instancedBatches = []; // { mesh, items: [{ x, z, baseMatrix, margin }] }
    this.buildings = []; // { obj, x, z, margin }
    this.props = []; // { obj, x, z, margin }
    this.roadsideDecorGroup = new THREE.Group();
    this.group.add(this.roadsideDecorGroup);

    this._initSharedAssets();
    this._registerFallbacks();
  }

  _trackGeom(g) {
    this.sharedGeoms.push(g);
    return g;
  }

  _trackMat(m) {
    this.sharedMats.push(m);
    return m;
  }

  _initSharedAssets() {
    this.boxGeom = this._trackGeom(new THREE.BoxGeometry(1, 1, 1));
    this.trunkGeom = this._trackGeom(new THREE.CylinderGeometry(0.06, 0.11, 1, 6));
    this.oakCrownGeom = this._trackGeom(new THREE.IcosahedronGeometry(1, 1));
    this.pineConeGeom = this._trackGeom(new THREE.ConeGeometry(1, 2.2, 6));
    this.bushGeom = this._trackGeom(new THREE.DodecahedronGeometry(0.55, 0));
    this.rockGeom = this._trackGeom(new THREE.DodecahedronGeometry(0.5, 0));
    this.grassGeom = this._trackGeom(new THREE.ConeGeometry(0.16, 0.42, 4));
    this.poleGeom = this._trackGeom(new THREE.CylinderGeometry(0.055, 0.08, 1, 6));

    this.trunkMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x73593e, roughness: 1 }));
    this.whiteFoliageMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96 }));
    this.rockMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x85837c, roughness: 0.96 }));
    this.grassMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x7f8e4e, roughness: 1 }));
    this.metalDarkMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.55, metalness: 0.5 }));
    this.concreteMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xbcbab0, roughness: 0.9 }));
    this.woodMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x8c6b42, roughness: 0.98 }));
    this.windowMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x35536b, roughness: 0.25, metalness: 0.3 }));
    this.lampGlowMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffe296, emissiveIntensity: 0.7 }));
    this.signRedMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xc2382f, roughness: 0.6 }));
    this.signalGreenMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0x36b562, emissive: 0x208f46, emissiveIntensity: 0.45 }));
    this.signalAmberMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xe3b136, roughness: 0.4 }));
    this.signalRedMat = this._trackMat(new THREE.MeshStandardMaterial({ color: 0xc8372e, roughness: 0.4 }));
  }

  _mesh(geom, mat, w, h, d, x, y, z, castShadow = true) {
    const m = new THREE.Mesh(geom, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    m.userData.sharedGeometry = true;
    m.userData.sharedMaterial = true;
    return m;
  }

  buildBuilding(type, rng = Math.random) {
    const g = new THREE.Group();
    const sidingPalette = [0xe4dcc8, 0xd8c8b2, 0xcbd4d8, 0xd9bfb0, 0xdfd9cf];
    const roofPalette = [0x8b4c3b, 0x5c646d, 0x6f5842, 0x4b5c63];
    const wallMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: sidingPalette[Math.floor(rng() * sidingPalette.length)],
        roughness: 0.9,
      })
    );
    const roofMat = this._trackMat(
      new THREE.MeshStandardMaterial({
        color: roofPalette[Math.floor(rng() * roofPalette.length)],
        roughness: 0.88,
      })
    );

    switch (type) {
      case 'commercial': {
        const w = 3.2 + rng() * 1.4;
        const d = 2.8 + rng() * 1.2;
        const h = 3.8 + rng() * 3.2;
        g.add(this._mesh(this.boxGeom, wallMat, w, h, d, 0, h / 2, 0));
        g.add(this._mesh(this.boxGeom, roofMat, w + 0.25, 0.28, d + 0.25, 0, h + 0.14, 0));
        // Window bands on front & back facades.
        const floors = Math.max(2, Math.floor(h / 1.15));
        for (let f = 0; f < floors; f++) {
          const wy = 0.85 + f * 1.05;
          if (wy > h - 0.5) break;
          g.add(this._mesh(this.boxGeom, this.windowMat, w * 0.78, 0.36, d + 0.06, 0, wy, 0, false));
        }
        // Entrance awning.
        g.add(this._mesh(this.boxGeom, roofMat, w * 0.55, 0.12, 0.55, 0, 0.82, d / 2 + 0.26, false));
        break;
      }
      case 'industrial': {
        const w = 4.6 + rng() * 1.5;
        const d = 3.4 + rng() * 1.0;
        const h = 2.6 + rng() * 0.8;
        g.add(this._mesh(this.boxGeom, this.concreteMat, w, h, d, 0, h / 2, 0));
        // Sawtooth roof ridges.
        for (let k = -1; k <= 1; k++) {
          const ridge = this._mesh(this.boxGeom, roofMat, w * 0.32, 0.55, d * 0.96, k * w * 0.3, h + 0.22, 0);
          ridge.rotation.z = 0.24;
          g.add(ridge);
        }
        // Smokestack.
        const stack = this._mesh(this.poleGeom, this.concreteMat, 6.2, 5.2, 6.2, w * 0.32, 2.6, -d * 0.3);
        g.add(stack);
        // Loading bay door.
        g.add(this._mesh(this.boxGeom, this.metalDarkMat, 1.4, 1.45, 0.1, -w * 0.2, 0.73, d / 2 + 0.04, false));
        break;
      }
      case 'warehouse': {
        const w = 5.4 + rng() * 1.8;
        const d = 3.6 + rng() * 1.0;
        const h = 2.2 + rng() * 0.6;
        g.add(this._mesh(this.boxGeom, wallMat, w, h, d, 0, h / 2, 0));
        g.add(this._mesh(this.boxGeom, roofMat, w + 0.2, 0.22, d + 0.2, 0, h + 0.11, 0));
        for (let k = -1; k <= 1; k++) {
          g.add(this._mesh(this.boxGeom, this.metalDarkMat, 1.1, 1.25, 0.08, k * 1.5, 0.63, d / 2 + 0.04, false));
        }
        break;
      }
      case 'roadside': {
        // Small roadside canopy / kiosk structure.
        g.add(this._mesh(this.boxGeom, wallMat, 1.8, 1.15, 1.4, 0, 0.58, -0.35));
        g.add(this._mesh(this.boxGeom, roofMat, 2.9, 0.18, 2.4, 0, 1.65, 0.2));
        for (const sx of [-1.1, 1.1]) {
          g.add(this._mesh(this.boxGeom, this.metalDarkMat, 0.12, 1.65, 0.12, sx, 0.82, 1.1));
        }
        g.add(this._mesh(this.boxGeom, this.windowMat, 1.2, 0.42, 0.06, 0, 0.68, 0.35, false));
        break;
      }
      case 'house':
      default: {
        const w = 2.1 + rng() * 0.9;
        const d = 1.9 + rng() * 0.8;
        const h = 1.45 + rng() * 0.45;
        g.add(this._mesh(this.boxGeom, wallMat, w, h, d, 0, h / 2, 0));
        // Pitched gable roof built from a rotated 4-sided pyramid/prism approximation.
        const roof = new THREE.Mesh(this.pineConeGeom, roofMat);
        roof.scale.set(Math.max(w, d) * 0.68, 0.55, Math.max(w, d) * 0.68);
        roof.rotation.y = Math.PI / 4;
        roof.position.set(0, h + 0.58, 0);
        roof.castShadow = true;
        roof.userData.sharedGeometry = true;
        roof.userData.sharedMaterial = true;
        g.add(roof);
        g.add(this._mesh(this.boxGeom, this.concreteMat, 0.28, 0.72, 0.28, w * 0.22, h + 0.72, -d * 0.18));
        g.add(this._mesh(this.boxGeom, this.windowMat, 0.42, 0.4, 0.06, -w * 0.22, 0.78, d / 2 + 0.03, false));
        g.add(this._mesh(this.boxGeom, this.windowMat, 0.42, 0.4, 0.06, w * 0.22, 0.78, d / 2 + 0.03, false));
        g.add(this._mesh(this.boxGeom, this.woodMat, 0.36, 0.72, 0.06, 0, 0.36, d / 2 + 0.03, false));
        break;
      }
    }

    return g;
  }

  buildProp(type) {
    const g = new THREE.Group();
    switch (type) {
      case 'streetlight': {
        g.add(this._mesh(this.poleGeom, this.metalDarkMat, 0.85, 3.2, 0.85, 0, 1.6, 0));
        g.add(this._mesh(this.boxGeom, this.metalDarkMat, 0.08, 0.08, 0.85, 0, 3.15, 0.38));
        g.add(this._mesh(this.boxGeom, this.lampGlowMat, 0.22, 0.07, 0.34, 0, 3.09, 0.72, false));
        break;
      }
      case 'sign': {
        g.add(this._mesh(this.poleGeom, this.metalDarkMat, 0.6, 1.75, 0.6, 0, 0.88, 0));
        g.add(this._mesh(this.boxGeom, this.signRedMat, 0.42, 0.42, 0.05, 0, 1.75, 0, false));
        break;
      }
      case 'barrier': {
        g.add(this._mesh(this.boxGeom, this.concreteMat, 1.8, 0.48, 0.32, 0, 0.24, 0));
        break;
      }
      case 'utilityPole': {
        g.add(this._mesh(this.poleGeom, this.woodMat, 1.1, 4.4, 1.1, 0, 2.2, 0));
        g.add(this._mesh(this.boxGeom, this.woodMat, 1.45, 0.1, 0.1, 0, 3.9, 0));
        break;
      }
      case 'trafficLight': {
        // Visual-only prop (no working signal-control logic in Task 02).
        g.add(this._mesh(this.poleGeom, this.metalDarkMat, 0.9, 3.1, 0.9, 0, 1.55, 0));
        g.add(this._mesh(this.boxGeom, this.metalDarkMat, 0.28, 0.78, 0.22, 0, 2.85, 0.14));
        g.add(this._mesh(this.boxGeom, this.signalRedMat, 0.14, 0.14, 0.04, 0, 3.08, 0.26, false));
        g.add(this._mesh(this.boxGeom, this.signalAmberMat, 0.14, 0.14, 0.04, 0, 2.85, 0.26, false));
        g.add(this._mesh(this.boxGeom, this.signalGreenMat, 0.14, 0.14, 0.04, 0, 2.62, 0.26, false));
        break;
      }
      default:
        break;
    }
    return g;
  }

  _registerFallbacks() {
    for (const type of ['house', 'commercial', 'industrial', 'warehouse', 'roadside']) {
      this.assetManager.registerFallback(`building.${type}`, () => this.buildBuilding(type));
    }
    for (const type of ['streetlight', 'sign', 'barrier', 'utilityPole', 'trafficLight']) {
      this.assetManager.registerFallback(`prop.${type}`, () => this.buildProp(type));
    }
  }

  /**
   * Populate the entire landscape using deterministic placement that avoids
   * the lake, shoreline, and central starter road area.
   */
  populate(options = {}) {
    const rng = mulberry32(options.seed ?? 4207);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    const foliagePalette = [0x6e8042, 0x83914b, 0x9b8e49, 0x5d7443, 0xab8a44];
    const pinePalette = [0x47613d, 0x516b41, 0x3e5938, 0x5b7047];

    // 1. Oak & Pine trees (instanced — only 4 draw calls total!).
    const oaks = [];
    const pines = [];
    for (let i = 0; i < 420; i++) {
      const x = (rng() - 0.5) * 124;
      const z = (rng() - 0.5) * 120;
      if (Math.abs(x) < 10 && Math.abs(z) < 10) continue;
      if (isInsideLake(x, z, 3.5)) continue;
      const s = 0.4 + rng() * 0.65;
      const col = rng() > 0.36
        ? foliagePalette[Math.floor(rng() * foliagePalette.length)]
        : pinePalette[Math.floor(rng() * pinePalette.length)];
      if (rng() > 0.36) oaks.push({ x, z, s, color: col, rot: rng() * Math.PI * 2 });
      else pines.push({ x, z, s, color: col, rot: rng() * Math.PI * 2 });
    }

    this._createInstancedPair(
      oaks,
      this.trunkGeom,
      this.trunkMat,
      this.oakCrownGeom,
      this.whiteFoliageMat,
      (t, d) => {
        const h = 0.5 + t.s * 0.48;
        d.position.set(t.x, h / 2, t.z);
        d.rotation.set(0, 0, 0);
        d.scale.set(t.s, h, t.s);
      },
      (t, d) => {
        const h = 0.5 + t.s * 0.48;
        d.position.set(t.x, h + 0.32 * t.s, t.z);
        d.rotation.set(0.15, t.rot, 0.1);
        d.scale.set(t.s * 0.62, t.s * 0.72, t.s * 0.62);
      },
      1.2
    );

    this._createInstancedPair(
      pines,
      this.trunkGeom,
      this.trunkMat,
      this.pineConeGeom,
      this.whiteFoliageMat,
      (t, d) => {
        const h = 0.5 + t.s * 0.45;
        d.position.set(t.x, h / 2, t.z);
        d.rotation.set(0, 0, 0);
        d.scale.set(t.s * 0.85, h, t.s * 0.85);
      },
      (t, d) => {
        const h = 0.5 + t.s * 0.45;
        d.position.set(t.x, h + 0.85 * t.s, t.z);
        d.rotation.set(0, t.rot, 0);
        d.scale.set(t.s * 0.62, t.s * 0.92, t.s * 0.62);
      },
      1.1
    );

    // 2. Bushes, grass tufts, and angular low-poly rocks (instanced).
    const bushes = [];
    const rocks = [];
    const grasses = [];
    for (let i = 0; i < 180; i++) {
      const x = (rng() - 0.5) * 116;
      const z = (rng() - 0.5) * 112;
      if (isInsideLake(x, z, 2.5)) continue;
      bushes.push({ x, z, s: 0.45 + rng() * 0.6, color: foliagePalette[Math.floor(rng() * foliagePalette.length)], rot: rng() * 6 });
    }
    for (let i = 0; i < 75; i++) {
      const x = (rng() - 0.5) * 118;
      const z = (rng() - 0.5) * 114;
      if (isInsideLake(x, z, 1.8)) continue;
      rocks.push({ x, z, s: 0.35 + rng() * 0.85, rot: rng() * 6 });
    }
    for (let i = 0; i < 240; i++) {
      const x = (rng() - 0.5) * 110;
      const z = (rng() - 0.5) * 108;
      if (isInsideLake(x, z, 2.2)) continue;
      grasses.push({ x, z, s: 0.55 + rng() * 0.7, rot: rng() * 6 });
    }

    this._createSingleInstanced(bushes, this.bushGeom, this.whiteFoliageMat, (t, d) => {
      d.position.set(t.x, 0.22 * t.s, t.z);
      d.rotation.set(0, t.rot, 0);
      d.scale.set(t.s * 1.15, t.s * 0.72, t.s);
    }, 0.9, true);

    this._createSingleInstanced(rocks, this.rockGeom, this.rockMat, (t, d) => {
      d.position.set(t.x, 0.14 * t.s, t.z);
      d.rotation.set(t.rot * 0.2, t.rot, t.rot * 0.15);
      d.scale.set(t.s * 1.35, t.s * 0.62, t.s);
    }, 0.9, false);

    this._createSingleInstanced(grasses, this.grassGeom, this.grassMat, (t, d) => {
      d.position.set(t.x, 0.16 * t.s, t.z);
      d.rotation.set(0, t.rot, 0);
      d.scale.set(t.s, t.s, t.s);
    }, 0.5, false);

    // 3. Wooden fence segments (kept completely off lake & shoreline!).
    const fenceBars = [];
    const fencePosts = [];
    let placedFences = 0;
    let attempts = 0;
    while (placedFences < 20 && attempts < 140) {
      attempts++;
      const x = -46 + rng() * 92;
      const z = -44 + rng() * 88;
      if (Math.abs(x) < 15 && Math.abs(z) < 15) continue;
      if (isInsideLake(x, z, 5.5)) continue;
      const len = 2.4 + rng() * 3.6;
      const ang = rng() * Math.PI;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      if (isInsideLake(x + cos * len * 0.5, z - sin * len * 0.5, 4.5)) continue;
      if (isInsideLake(x - cos * len * 0.5, z + sin * len * 0.5, 4.5)) continue;
      fenceBars.push({ x, z, len, ang });
      for (let k = -1; k <= 1; k++) {
        fencePosts.push({ x: x + cos * k * len * 0.4, z: z - sin * k * len * 0.4 });
      }
      placedFences++;
    }
    this._createSingleInstanced(fenceBars, this.boxGeom, this.woodMat, (f, d) => {
      d.position.set(f.x, 0.34, f.z);
      d.rotation.set(0, f.ang, 0);
      d.scale.set(f.len, 0.12, 0.14);
    }, 1.8, false);
    this._createSingleInstanced(fencePosts, this.boxGeom, this.woodMat, (f, d) => {
      d.position.set(f.x, 0.28, f.z);
      d.rotation.set(0, 0, 0);
      d.scale.set(0.12, 0.56, 0.12);
    }, 1.0, false);

    // 4. Stylized buildings clustered loosely in small neighborhoods outside the lake.
    const districts = [
      { cx: -28, cz: -18, radius: 13, types: ['house', 'house', 'roadside'], count: 6 },
      { cx: -26, cz: 20, radius: 12, types: ['industrial', 'warehouse', 'warehouse'], count: 4 },
      { cx: 18, cz: -24, radius: 14, types: ['commercial', 'commercial', 'house', 'roadside'], count: 5 },
      { cx: 40, cz: -10, radius: 10, types: ['house', 'house', 'roadside'], count: 3 },
    ];
    for (const dist of districts) {
      let placed = 0;
      let tries = 0;
      while (placed < dist.count && tries < 40) {
        tries++;
        const x = dist.cx + (rng() - 0.5) * dist.radius * 2;
        const z = dist.cz + (rng() - 0.5) * dist.radius * 2;
        if (isInsideLake(x, z, 6)) continue;
        if (this.buildings.some((b) => Math.hypot(b.x - x, b.z - z) < 7.2)) continue;
        const bType = dist.types[Math.floor(rng() * dist.types.length)];
        const obj = this.assetManager.instantiate(`building.${bType}`, {
          position: { x, y: 0, z },
          rotationY: Math.floor(rng() * 4) * (Math.PI / 2) + (rng() - 0.5) * 0.2,
        });
        if (!obj) continue;
        this.group.add(obj);
        this.buildings.push({ obj, x, z, margin: bType === 'warehouse' || bType === 'industrial' ? 3.8 : 2.8 });
        placed++;
      }
    }

    // Re-apply dummy/color references unused warning avoidance.
    void dummy;
    void color;
  }

  _createInstancedPair(items, trunkGeom, trunkMat, crownGeom, crownMat, trunkPose, crownPose, margin) {
    if (!items.length) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    const trunks = new THREE.InstancedMesh(trunkGeom, trunkMat, items.length);
    trunks.castShadow = true;
    const crowns = new THREE.InstancedMesh(crownGeom, crownMat, items.length);
    crowns.castShadow = true;
    crowns.receiveShadow = true;

    const trunkEntries = [];
    const crownEntries = [];
    for (let i = 0; i < items.length; i++) {
      const t = items[i];
      trunkPose(t, dummy);
      dummy.updateMatrix();
      const tm = dummy.matrix.clone();
      trunks.setMatrixAt(i, tm);
      trunkEntries.push({ x: t.x, z: t.z, baseMatrix: tm, margin });

      crownPose(t, dummy);
      dummy.updateMatrix();
      const cm = dummy.matrix.clone();
      crowns.setMatrixAt(i, cm);
      crowns.setColorAt(i, color.setHex(t.color));
      crownEntries.push({ x: t.x, z: t.z, baseMatrix: cm, margin });
    }
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;

    this.group.add(trunks, crowns);
    this.instancedBatches.push({ mesh: trunks, items: trunkEntries, kind: 'tree' });
    this.instancedBatches.push({ mesh: crowns, items: crownEntries, kind: 'tree' });
  }

  _createSingleInstanced(items, geom, mat, poseFn, margin, useColors) {
    if (!items.length) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const mesh = new THREE.InstancedMesh(geom, mat, items.length);
    mesh.castShadow = geom !== this.grassGeom;
    mesh.receiveShadow = true;
    const entries = [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      poseFn(item, dummy);
      dummy.updateMatrix();
      const m = dummy.matrix.clone();
      mesh.setMatrixAt(i, m);
      if (useColors && item.color) {
        mesh.setColorAt(i, color.setHex(item.color));
      }
      entries.push({ x: item.x, z: item.z, baseMatrix: m, margin });
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (useColors && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.group.add(mesh);
    this.instancedBatches.push({ mesh, items: entries, kind: 'decor' });
  }

  /**
   * Toggle visibility of vegetation, rocks, fences, and buildings that overlap
   * built roads/junctions, and refresh tasteful roadside props (streetlights,
   * signs, barriers, utility poles, visual-only traffic lights).
   */
  updateRoadClearance(roads, junctions = []) {
    const hiddenMatrix = new THREE.Matrix4().makeScale(0, 0, 0);

    for (const batch of this.instancedBatches) {
      let changed = false;
      for (let i = 0; i < batch.items.length; i++) {
        const it = batch.items[i];
        const blocked = roads.length > 0 && isNearAnyRoad(it.x, it.z, roads, it.margin);
        batch.mesh.setMatrixAt(i, blocked ? hiddenMatrix : it.baseMatrix);
        changed = true;
      }
      if (changed) batch.mesh.instanceMatrix.needsUpdate = true;
    }

    for (const b of this.buildings) {
      b.obj.visible = !(roads.length > 0 && isNearAnyRoad(b.x, b.z, roads, b.margin));
    }

    this._rebuildRoadsideProps(roads, junctions);
  }

  _clearRoadsideProps() {
    while (this.roadsideDecorGroup.children.length) {
      const child = this.roadsideDecorGroup.children.pop();
      this.roadsideDecorGroup.remove(child);
    }
    this.props = [];
  }

  _rebuildRoadsideProps(roads, junctions) {
    this._clearRoadsideProps();
    if (!roads.length) return;

    // Place streetlights & occasional utility poles cleanly along road shoulders
    // while keeping them completely out of the lake, other roads, and junction mouths.
    const isNearJunction = (px, pz, pad = 2.8) =>
      junctions.some((j) => Math.hypot(px - j.center.x, pz - j.center.z) < (j.arms?.[0]?.width || 4) * 0.9 + pad);

    for (const road of roads) {
      const otherRoads = roads.filter((r) => r.id !== road.id);
      const halfW = road.type === 'highway' ? 2.9 : road.type === 'avenue' ? 2.1 : 1.6;
      const offset = halfW + 1.05;
      const step = road.type === 'highway' ? 14 : road.type === 'avenue' ? 16 : 20;

      for (const span of road.spans || []) {
        if (!span.samples || span.end - span.start < 10) continue;
        let d = span.start + 4.5;
        let toggle = 0;
        while (d < span.end - 4.5) {
          const idx = span.samples.findIndex((s) => s.dist >= d);
          const s = span.samples[Math.max(0, idx)];
          const side = toggle % 2 === 0 ? 1 : -1;
          const nx = -s.tz;
          const nz = s.tx;
          const px = s.x + nx * offset * side;
          const pz = s.z + nz * offset * side;

          if (
            !isInsideLake(px, pz, 1.5) &&
            !isNearJunction(px, pz, 1.8) &&
            !isNearAnyRoad(px, pz, otherRoads, 1.1)
          ) {
            const propId =
              road.type === 'street' && toggle % 3 === 0 ? 'prop.utilityPole' : 'prop.streetlight';
            const rotY = Math.atan2(-nx * side, -nz * side);
            const prop = this.assetManager.instantiate(propId, {
              position: { x: px, y: 0, z: pz },
              rotationY: rotY,
            });
            if (prop) {
              this.roadsideDecorGroup.add(prop);
              this.props.push(prop);
            }
          }
          toggle++;
          d += step;
        }
      }
    }

    // Place visual-only traffic light props (4-way/multi-way) & stop signs (T-junctions).
    for (const j of junctions) {
      if (!j.arms || j.arms.length < 3) continue;
      for (let i = 0; i < j.arms.length; i++) {
        const arm = j.arms[i];
        if (!arm.mouthCenter || !arm.mouthDir) continue;
        const { dx, dz } = arm.mouthDir;
        const mNx = dz;
        const mNz = -dx;
        const px = arm.mouthCenter.x + dx * 0.9 + mNx * (arm.halfWidth + 0.95);
        const pz = arm.mouthCenter.z + dz * 0.9 + mNz * (arm.halfWidth + 0.95);
        if (isInsideLake(px, pz, 1.2)) continue;

        const propId = j.type === 't-junction' ? 'prop.sign' : 'prop.trafficLight';
        if (j.type === 't-junction' && i > 0) continue; // Keep T-junctions uncluttered.
        const prop = this.assetManager.instantiate(propId, {
          position: { x: px, y: 0, z: pz },
          rotationY: Math.atan2(-dx, -dz),
        });
        if (prop) {
          this.roadsideDecorGroup.add(prop);
          this.props.push(prop);
        }
      }
    }
  }

  /**
   * Adjust shadow casting / foliage density smoothly for Low / Medium / High presets.
   */
  applyQualityPreset(preset) {
    for (const batch of this.instancedBatches) {
      const ratio = batch.kind === 'tree' ? preset.treeScale : preset.bushScale;
      batch.mesh.count = Math.max(1, Math.round(batch.items.length * ratio));
      batch.mesh.castShadow = preset.shadows && batch.kind === 'tree';
    }
    for (const b of this.buildings) {
      b.obj.traverse((child) => {
        if (child.isMesh) child.castShadow = preset.shadows;
      });
    }
  }

  dispose() {
    this._clearRoadsideProps();
    for (const b of this.instancedBatches) {
      this.group.remove(b.mesh);
      b.mesh.dispose();
    }
    this.instancedBatches = [];
    for (const g of this.sharedGeoms) g.dispose();
    for (const m of this.sharedMats) m.dispose();
    this.sharedGeoms = [];
    this.sharedMats = [];
    this.scene.remove(this.group);
  }
}

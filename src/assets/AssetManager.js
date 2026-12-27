import { getAssetEntry } from './AssetRegistry.js';
import { ModelLoader } from './ModelLoader.js';

/**
 * High-level reusable 3D asset manager.
 *
 * Resolves logical asset IDs through `AssetRegistry`:
 * - Uses cached GLB/GLTF clones when an entry is enabled and loads cleanly.
 * - Falls back seamlessly to registered procedural builders when disabled or unavailable.
 * - Centralizes transform application, texture caching, and resource disposal.
 */
export class AssetManager {
  constructor() {
    this.loader = new ModelLoader();
    this.fallbacks = new Map(); // id -> (options) => THREE.Object3D
    this.loadedTemplates = new Map(); // id -> THREE.Group
    this.managedTextures = [];
  }

  registerFallback(id, builderFn) {
    this.fallbacks.set(id, builderFn);
  }

  registerTexture(texture) {
    if (texture) this.managedTextures.push(texture);
    return texture;
  }

  /**
   * Preload an enabled asset by ID. Disabled or missing assets resolve cleanly to null.
   */
  async preload(id) {
    const entry = getAssetEntry(id);
    if (!entry || !entry.enabled) return null;
    if (this.loadedTemplates.has(id)) return this.loadedTemplates.get(id);

    const model = await this.loader.loadGLTF(entry.path);
    if (model) {
      this.loadedTemplates.set(id, model);
    }
    return model;
  }

  /**
   * Preload multiple asset IDs in parallel without failing if one is unavailable.
   */
  async preloadAll(ids) {
    await Promise.all(ids.map((id) => this.preload(id)));
  }

  /**
   * Create a positioned, rotated, scaled Object3D instance synchronously.
   * Uses the cached GLTF template if preloaded, otherwise builds the procedural fallback.
   */
  instantiate(id, options = {}) {
    const entry = getAssetEntry(id);
    let obj = null;

    if (this.loadedTemplates.has(id)) {
      obj = this.loader.cloneModel(this.loadedTemplates.get(id));
    } else if (this.fallbacks.has(id)) {
      obj = this.fallbacks.get(id)(options);
    }

    if (!obj) return null;

    const baseScale = entry?.defaultScale ?? 1;
    const scale = options.scale ?? baseScale;
    if (typeof scale === 'number') {
      obj.scale.setScalar(scale);
    } else if (Array.isArray(scale)) {
      obj.scale.set(scale[0], scale[1], scale[2]);
    }

    if (options.position) {
      obj.position.set(options.position.x ?? 0, options.position.y ?? 0, options.position.z ?? 0);
    }
    if (options.rotation) {
      obj.rotation.set(options.rotation.x ?? 0, options.rotation.y ?? 0, options.rotation.z ?? 0);
    } else if (typeof options.rotationY === 'number') {
      obj.rotation.y = options.rotationY;
    }

    obj.userData.assetId = id;
    return obj;
  }

  /**
   * Async helper that tries to preload an enabled GLB first, then instantiates (or falls back).
   */
  async instantiateAsync(id, options = {}) {
    await this.preload(id);
    return this.instantiate(id, options);
  }

  getStats() {
    return {
      registeredFallbacks: this.fallbacks.size,
      loadedExternalModels: this.loadedTemplates.size,
      managedTextures: this.managedTextures.length,
    };
  }

  dispose() {
    this.loader.dispose();
    for (const tex of this.managedTextures) {
      if (tex && typeof tex.dispose === 'function') tex.dispose();
    }
    this.managedTextures = [];
    this.loadedTemplates.clear();
    this.fallbacks.clear();
  }
}

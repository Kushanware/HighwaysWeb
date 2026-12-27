import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Low-level cached loader for GLB/GLTF 3D models and textures.
 * Deduplicates concurrent requests so each asset path is fetched at most once,
 * clones instances cleanly, handles load failures gracefully, and disposes resources.
 */
export class ModelLoader {
  constructor() {
    this.gltfLoader = new GLTFLoader();
    this.textureLoader = new THREE.TextureLoader();

    this.modelCache = new Map(); // path -> THREE.Group
    this.pendingModels = new Map(); // path -> Promise<THREE.Group | null>
    this.failedModels = new Set(); // path

    this.textureCache = new Map(); // path -> THREE.Texture
    this.pendingTextures = new Map(); // path -> Promise<THREE.Texture | null>
  }

  /**
   * Load and cache a GLB/GLTF scene. Returns null on error instead of throwing.
   */
  loadGLTF(path) {
    if (!path || this.failedModels.has(path)) return Promise.resolve(null);
    if (this.modelCache.has(path)) return Promise.resolve(this.modelCache.get(path));
    if (this.pendingModels.has(path)) return this.pendingModels.get(path);

    const promise = new Promise((resolve) => {
      this.gltfLoader.load(
        path,
        (gltf) => {
          const root = gltf.scene || (gltf.scenes && gltf.scenes[0]) || null;
          if (root) {
            root.traverse((child) => {
              if (child.isMesh) {
                child.castShadow = true;
                child.receiveShadow = true;
              }
            });
            this.modelCache.set(path, root);
          } else {
            this.failedModels.add(path);
          }
          this.pendingModels.delete(path);
          resolve(root);
        },
        undefined,
        (err) => {
          console.warn(`[ModelLoader] Failed to load "${path}", using fallback.`, err?.message || err);
          this.failedModels.add(path);
          this.pendingModels.delete(path);
          resolve(null);
        }
      );
    });

    this.pendingModels.set(path, promise);
    return promise;
  }

  /**
   * Clone a cached model instance while sharing underlying geometry and materials.
   */
  cloneModel(template) {
    if (!template) return null;
    return template.clone(true);
  }

  /**
   * Load and cache a texture. Returns null on failure without throwing.
   */
  loadTexture(path, options = {}) {
    if (!path) return Promise.resolve(null);
    if (this.textureCache.has(path)) return Promise.resolve(this.textureCache.get(path));
    if (this.pendingTextures.has(path)) return this.pendingTextures.get(path);

    const promise = new Promise((resolve) => {
      this.textureLoader.load(
        path,
        (tex) => {
          if (options.colorSpace) tex.colorSpace = options.colorSpace;
          if (options.repeat) {
            tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
            tex.repeat.set(options.repeat[0], options.repeat[1]);
          }
          this.textureCache.set(path, tex);
          this.pendingTextures.delete(path);
          resolve(tex);
        },
        undefined,
        (err) => {
          console.warn(`[ModelLoader] Failed to load texture "${path}".`, err?.message || err);
          this.pendingTextures.delete(path);
          resolve(null);
        }
      );
    });

    this.pendingTextures.set(path, promise);
    return promise;
  }

  /**
   * Dispose a single Object3D hierarchy (optionally preserving shared materials/geometries).
   */
  static disposeObject(obj, { disposeGeometry = true, disposeMaterial = true } = {}) {
    if (!obj) return;
    obj.traverse((child) => {
      if (!child.isMesh) return;
      if (disposeGeometry && child.geometry && !child.userData?.sharedGeometry) {
        child.geometry.dispose();
      }
      if (disposeMaterial && child.material && !child.userData?.sharedMaterial) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (m && typeof m.dispose === 'function' && !m.userData?.shared) {
            m.dispose();
          }
        }
      }
    });
  }

  dispose() {
    for (const model of this.modelCache.values()) {
      ModelLoader.disposeObject(model, { disposeGeometry: true, disposeMaterial: true });
    }
    for (const tex of this.textureCache.values()) {
      tex.dispose();
    }
    this.modelCache.clear();
    this.pendingModels.clear();
    this.failedModels.clear();
    this.textureCache.clear();
    this.pendingTextures.clear();
  }
}

import * as THREE from 'three';

const CONTROL_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight']);

/**
 * Pure guard checking whether a keyboard event should be ignored by camera
 * movement (form inputs, contentEditable elements, Ctrl/Cmd/Alt shortcuts).
 */
export function shouldIgnoreCameraKey(event) {
  if (!event) return true;
  if (event.ctrlKey || event.metaKey || event.altKey) return true;
  const target = event.target;
  if (target && typeof target.tagName === 'string') {
    const tag = target.tagName.toUpperCase();
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return true;
    if (target.isContentEditable) return true;
  }
  return false;
}

/**
 * Pure math helper computing desired XZ+Y velocity vector relative to the
 * camera's horizontal viewing direction. Exported for Node unit testing.
 */
export function computeCameraMoveVector(keys, forwardXZ, rightXZ, options = {}) {
  const baseSpeed = options.baseSpeed ?? 26;
  const boostMultiplier = options.boostMultiplier ?? 2.4;
  const verticalSpeed = options.verticalSpeed ?? 18;

  let fwdInput = 0;
  let rightInput = 0;
  let vertInput = 0;

  if (keys.has('KeyW')) fwdInput += 1;
  if (keys.has('KeyS')) fwdInput -= 1;
  if (keys.has('KeyD')) rightInput += 1;
  if (keys.has('KeyA')) rightInput -= 1;
  if (keys.has('KeyE')) vertInput += 1;
  if (keys.has('KeyQ')) vertInput -= 1;

  const boost = keys.has('ShiftLeft') || keys.has('ShiftRight') ? boostMultiplier : 1;

  let vx = forwardXZ.x * fwdInput + rightXZ.x * rightInput;
  let vz = forwardXZ.z * fwdInput + rightXZ.z * rightInput;
  const horizLen = Math.hypot(vx, vz);
  if (horizLen > 1e-6) {
    vx = (vx / horizLen) * baseSpeed * boost;
    vz = (vz / horizLen) * baseSpeed * boost;
  } else {
    vx = 0;
    vz = 0;
  }

  const vy = vertInput * verticalSpeed * boost;
  return { x: vx || 0, y: vy || 0, z: vz || 0 };
}

/**
 * Smooth keyboard camera navigation operating harmoniously alongside OrbitControls.
 * Moves both `camera.position` and `controls.target` by the same world delta so
 * mouse orbit, zoom, and pan keep working naturally.
 */
export class CameraController {
  constructor(camera, controls, options = {}) {
    this.camera = camera;
    this.controls = controls;
    this.keys = new Set();

    this.baseSpeed = options.baseSpeed ?? 28;
    this.boostMultiplier = options.boostMultiplier ?? 2.4;
    this.verticalSpeed = options.verticalSpeed ?? 19;
    this.damping = options.damping ?? 10;
    this.minY = options.minY ?? 5.5;
    this.maxY = options.maxY ?? 110;
    this.maxPanRadius = options.maxPanRadius ?? 88;

    // Reusable vectors to avoid per-frame allocations.
    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._velocity = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);

    this._onKeyDown = (e) => {
      if (shouldIgnoreCameraKey(e)) return;
      if (!CONTROL_KEYS.has(e.code)) return;
      this.keys.add(e.code);
    };

    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    this._onBlur = () => {
      this.keys.clear();
    };

    this._onVisibilityChange = () => {
      if (document.hidden) this.keys.clear();
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
  }

  update(dt) {
    if (!dt || dt <= 0) return;

    this.camera.getWorldDirection(this._forward);
    this._forward.y = 0;
    if (this._forward.lengthSq() < 1e-6) {
      this._forward.set(0, 0, -1);
    } else {
      this._forward.normalize();
    }
    this._right.crossVectors(this._forward, this._up).normalize();

    const desired = computeCameraMoveVector(
      this.keys,
      { x: this._forward.x, z: this._forward.z },
      { x: this._right.x, z: this._right.z },
      {
        baseSpeed: this.baseSpeed,
        boostMultiplier: this.boostMultiplier,
        verticalSpeed: this.verticalSpeed,
      }
    );

    // Frame-rate-independent exponential smoothing.
    const alpha = 1 - Math.exp(-this.damping * dt);
    this._velocity.x += (desired.x - this._velocity.x) * alpha;
    this._velocity.y += (desired.y - this._velocity.y) * alpha;
    this._velocity.z += (desired.z - this._velocity.z) * alpha;

    if (this._velocity.lengthSq() < 1e-4) {
      this._velocity.set(0, 0, 0);
      return;
    }

    const dx = this._velocity.x * dt;
    const dz = this._velocity.z * dt;
    let dy = this._velocity.y * dt;

    // Clamp horizontal target inside terrain bounds.
    const nextTargetX = Math.max(-this.maxPanRadius, Math.min(this.maxPanRadius, this.controls.target.x + dx));
    const nextTargetZ = Math.max(-this.maxPanRadius, Math.min(this.maxPanRadius, this.controls.target.z + dz));
    const actualDx = nextTargetX - this.controls.target.x;
    const actualDz = nextTargetZ - this.controls.target.z;

    // Clamp vertical camera elevation cleanly.
    const nextCamY = Math.max(this.minY, Math.min(this.maxY, this.camera.position.y + dy));
    dy = nextCamY - this.camera.position.y;

    this.camera.position.x += actualDx;
    this.camera.position.y += dy;
    this.camera.position.z += actualDz;

    this.controls.target.x += actualDx;
    this.controls.target.z += actualDz;
  }

  clearKeys() {
    this.keys.clear();
    this._velocity.set(0, 0, 0);
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
  }
}

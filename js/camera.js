// =====================================================================
//  Third-person orbit camera
//  - the mouse always looks around (cursor hidden, pointer lock on the
//    first click / key press)
//  - follow mode (default, V toggles): as soon as he walks the camera swings
//    in behind him; free mode leaves the camera wherever you put it
//  - smooth pivot follow (no shake), wheel zoom
//  - pulls in when a building is between the player and the camera
// =====================================================================
import * as THREE from 'three';
import { CONFIG } from './config.js';

const C = CONFIG.camera;
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

export class ThirdPersonCamera {
  constructor(camera, dom, collision) {
    this.camera = camera;
    this.dom = dom;
    this.collision = collision;

    this.yaw = 0;               // camera sits at +Z of the player when yaw = 0
    this.pitch = C.startPitch;
    this.distance = C.distance; // user-chosen distance (wheel)
    this.currentDistance = C.distance; // after collision smoothing

    this.pivot = new THREE.Vector3();
    this.initialized = false;
    this.pointerLocked = false;
    this.dragging = false;
    this.onLockChange = null;
    this.enabled = true;
    this.mode = C.defaultMode === 'free' ? 'free' : 'follow';
    this.manualTime = 99;       // seconds since the user last turned the camera

    this._dir = new THREE.Vector3();
    this._desired = new THREE.Vector3();

    this.bindEvents();
  }

  bindEvents() {
    const dom = this.dom;

    dom.addEventListener('click', () => this.lock());

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === dom;
      this.onLockChange?.(this.pointerLocked);
    });

    // Drag fallback (works whether or not pointer lock is available).
    dom.addEventListener('mousedown', (e) => { if (e.button === 0) this.dragging = true; });
    window.addEventListener('mouseup', () => { this.dragging = false; });

    window.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      // Free look: just moving the mouse over the game turns the camera (no
      // click needed). Not over HUD panels/buttons, and not while a menu is
      // open. Clicking still locks the pointer for unlimited turning.
      const freeLook = C.mouseLookWithoutClick && this.freeLook !== false && e.target === dom;
      if (!this.pointerLocked && !this.dragging && !freeLook) return;
      // Ignore the occasional giant spike Chrome emits when locking.
      if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return;
      this.rotate(e.movementX, e.movementY);
    });

    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.distance = THREE.MathUtils.clamp(this.distance + Math.sign(e.deltaY) * 0.5, C.minDistance, C.maxDistance);
    }, { passive: false });

    // Touch drag (basic) so the camera is usable on a tablet too.
    let last = null;
    dom.addEventListener('touchstart', (e) => { last = e.touches[0]; }, { passive: true });
    dom.addEventListener('touchmove', (e) => {
      const t = e.touches[0];
      if (last) this.rotate(t.clientX - last.clientX, t.clientY - last.clientY);
      last = t;
    }, { passive: true });
  }

  /** Capture the mouse (hidden cursor, unlimited turning). Needs a click or key press. */
  lock() {
    const dom = this.dom;
    if (!this.enabled || this.allowLock === false || this.pointerLocked || !dom.requestPointerLock) return;
    try {
      const p = dom.requestPointerLock();
      // Newer Chrome returns a promise; it may reject (iframes, permissions, Esc cooldown).
      if (p && p.catch) p.catch(() => { /* mouse-over free look still works */ });
    } catch { /* mouse-over free look still works */ }
  }

  /** Switch between 'follow' and 'free'; returns the new mode. */
  setMode(mode = this.mode === 'free' ? 'follow' : 'free') {
    this.mode = mode;
    return mode;
  }

  /**
   * Follow mode: ease the camera round behind the player while he moves
   * (not right after the user turned it by hand, and not while dragging).
   * @param {number} facingYaw player yaw (0 = facing +Z)
   * @param {number} speed horizontal speed, m/s
   */
  follow(dt, facingYaw, speed) {
    this.manualTime += dt;
    if (this.mode !== 'follow' || !this.enabled || this.dragging || this.manualTime < 0.5 || speed < 0.3) return;
    let d = (facingYaw + Math.PI) - this.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));          // shortest way round
    // A / D swing the camera round behind him too, and since the keys are
    // camera-relative he keeps turning while they are held: W+A curves left,
    // A alone circles left. Only walking back towards the camera (S) leaves
    // it alone, so you can see his face. The turn speed is capped.
    if (Math.cos(d) < -0.5) return;
    const max = C.followMaxTurn * dt;
    this.yaw += THREE.MathUtils.clamp(d * damp(C.followTurnRate * Math.min(1, speed / 2.4), dt), -max, max);
    this.pitch += (C.startPitch - this.pitch) * damp(1.2, dt);
  }

  rotate(dx, dy) {
    this.manualTime = 0;
    this.yaw -= dx * C.sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * C.sensitivity, C.minPitch, C.maxPitch);
  }

  /** Put the camera behind a character facing `yaw` (yaw 0 = facing +Z). */
  placeBehind(targetPos, facingYaw) {
    this.yaw = facingYaw + Math.PI;
    this.pivot.set(targetPos.x, targetPos.y + C.pivotHeight, targetPos.z);
    this.initialized = true;
  }

  /** @param pivotHeight how far above targetPos to look (lower when seated) */
  update(dt, targetPos, pivotHeight = C.pivotHeight) {
    // Smooth pivot: tight horizontally, softer vertically so jumps and curbs
    // don't jolt the view.
    const tx = targetPos.x, ty = targetPos.y + pivotHeight, tz = targetPos.z;
    if (!this.initialized) { this.pivot.set(tx, ty, tz); this.initialized = true; }
    const kh = damp(C.followSharpness, dt);
    this.pivot.x += (tx - this.pivot.x) * kh;
    this.pivot.z += (tz - this.pivot.z) * kh;
    this.pivot.y += (ty - this.pivot.y) * damp(C.verticalSharpness, dt);

    // Direction from pivot to camera.
    const cp = Math.cos(this.pitch);
    const dir = this._dir.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);

    // Wall avoidance: ray from pivot towards the camera.
    const hitDist = this.collision.raycastCamera(this.pivot, dir, this.distance + C.collisionPadding);
    const allowed = Math.max(C.minCollisionDistance, Math.min(this.distance, hitDist - C.collisionPadding));
    // Snap in fast (never see through a wall), ease back out slowly.
    const rate = allowed < this.currentDistance ? 30 : 5;
    this.currentDistance += (allowed - this.currentDistance) * damp(rate, dt);

    const pos = this._desired.copy(this.pivot).addScaledVector(dir, this.currentDistance);
    pos.y = Math.max(pos.y, targetPos.y + 0.25); // never dip under the ground
    this.camera.position.copy(pos);
    this.camera.lookAt(this.pivot);
  }
}

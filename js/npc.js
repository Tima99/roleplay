// =====================================================================
//  Non-player characters (receptionist, security) cloned from the base
//  character rig, dressed with wardrobe parts, with their own animation
//  mixer and face controller (blinks, expressions, look at the player).
// =====================================================================
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { FaceController } from './face.js';

export class NPC {
  /**
   * @param {THREE.Object3D} source  pristine copy of the base character
   * @param {object} clips           CONFIG clip key -> AnimationClip
   * @param {object} o { parent, position, yaw, role: 'reception' | 'guard' }
   */
  constructor(source, clips, { parent, position, yaw = 0, role = 'guard' }) {
    this.role = role;
    this.root = new THREE.Group();
    this.model = cloneSkinned(source);
    this.model.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; } });
    this.root.add(this.model);
    this.root.position.copy(position);
    this.root.rotation.y = yaw;
    parent.add(this.root);
    this.mixer = new THREE.AnimationMixer(this.model);
    this.clips = clips;
    this.actions = {};
    for (const k of ['idle', 'wave', 'talk']) if (clips[k]) this.actions[k] = this.mixer.clipAction(clips[k]);
    this.current = null;
    this.play('idle', 0);
    this.mixer.update(Math.random() * 3); // de-sync from other characters
    this.face = new FaceController(this.model);
    this.state = 'idle';
    this.timer = 0;
    this.greeted = false;
    this.awayTime = 99;
    this._head = new THREE.Vector3();
  }

  async dress(wardrobe, look) {
    if (!wardrobe) return;
    const parts = await wardrobe.dress(this.model, look);
    this.face.setFollowers(parts);
  }

  play(key, fade = 0.4) {
    const next = this.actions[key];
    if (!next || this.current === next) return;
    next.reset().play();
    if (this.current) this.current.crossFadeTo(next, fade, false); else next.setEffectiveWeight(1);
    this.current = next;
  }

  /**
   * @param {number} dt
   * @param {THREE.Vector3} playerPos player feet position
   * @param {THREE.Vector3} playerHead world position to look at
   */
  update(dt, playerPos, playerHead) {
    const d = Math.hypot(playerPos.x - this.root.position.x, playerPos.z - this.root.position.z);
    this.awayTime = d > 9 ? this.awayTime + dt : 0;
    if (this.awayTime > 20) this.greeted = false;
    this.timer -= dt;
    let expression = 'relaxed', speaking = false;
    if (this.role === 'reception') {
      if (!this.greeted && d < 7) { this.greeted = true; this.state = 'wave'; this.timer = 2.4; this.play('wave'); }
      if (this.state === 'wave') { expression = 'happy'; if (this.timer <= 0) { this.state = 'idle'; this.play('idle'); } }
      if (this.state === 'talk') { expression = 'friendly'; speaking = true; if (this.timer <= 0) { this.state = 'idle'; this.play('idle'); } }
    }
    this.mixer.update(dt);
    this.face.update(dt, { expression, speaking, lookTarget: playerHead, lookWeight: d < 9 ? 1 : 0, phoneVisible: false, root: this.root });
  }

  /** Short conversation (receptionist). */
  talk(seconds = 4) {
    this.state = 'talk'; this.timer = seconds; this.play('talk');
  }
}

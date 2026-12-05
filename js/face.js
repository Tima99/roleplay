// =====================================================================
//  Face & body language, applied after the animation mixer.
//
//  - Natural blinking (random 2-6 s intervals, sometimes a double blink)
//  - Mood expressions per state (focused while typing, thinking at the
//    desk, relaxed when seated, effort when running…) using the
//    ARKit-named blend shapes
//  - Procedural lip movement (visemes + jaw) while talking / on the phone
//  - Head/neck turn towards a look target (the camera) when it makes sense
//  - Phone prop only visible while a phone clip is playing
//
//  This is the only thing that drives the face: the loader strips baked
//  morph tracks from the clips, so values never get stuck between clips.
//  Wardrobe meshes (other outfits / hair) mirror the base face meshes.
// =====================================================================
import * as THREE from 'three';

// Expression presets (ARKit-style names as exported by Ara 3D Gen).
const EXPRESSIONS = {
  neutral: {},
  relaxed: { mouthSmile: 0.18, eyeSquintLeft: 0.04, eyeSquintRight: 0.04 },
  // Desk work. No eye squint: with the head tilted towards the screen it
  // reads as closed eyes. A little eyeWide keeps the lids up instead.
  focused: { browDownLeft: 0.14, browDownRight: 0.14, mouthPress: 0.2, eyeWideLeft: 0.2, eyeWideRight: 0.2 },
  reading: { browDownLeft: 0.06, browDownRight: 0.06, eyeWideLeft: 0.15, eyeWideRight: 0.15 },
  thinking: { browInnerUp: 0.35, browOuterUpLeft: 0.12, browOuterUpRight: 0.12, mouthPucker: 0.18, mouthPress: 0.12, eyeWideLeft: 0.1, eyeWideRight: 0.1 },
  effort: { browInnerUp: 0.25, mouthStretch: 0.18, jawOpen: 0.12, eyeSquintLeft: 0.12, eyeSquintRight: 0.12 },
  friendly: { mouthSmile: 0.45, eyeSquintLeft: 0.2, eyeSquintRight: 0.2, browOuterUpLeft: 0.15, browOuterUpRight: 0.15 },
  happy: { mouthSmile: 0.7, eyeSquintLeft: 0.3, eyeSquintRight: 0.3, browOuterUpLeft: 0.2, browOuterUpRight: 0.2 },
};

const VISEMES = ['viseme_aa', 'viseme_E', 'viseme_I', 'viseme_O', 'viseme_U', 'viseme_PP', 'viseme_FF', 'viseme_DD', 'viseme_kk', 'viseme_SS', 'viseme_nn', 'viseme_RR', 'viseme_CH', 'viseme_TH'];

export class FaceController {
  constructor(model) {
    this.model = model;
    this.meshes = [];
    this.phoneMeshes = [];
    model.traverse((o) => {
      if (o.isMesh && o.morphTargetDictionary && o.morphTargetInfluences) this.meshes.push(o);
      if (o.isMesh && /^Phone/i.test(o.material?.name || '')) this.phoneMeshes.push(o);
    });
    this.dict = this.meshes[0]?.morphTargetDictionary || {};
    this.count = this.meshes[0]?.morphTargetInfluences.length || 0;
    this.add = new Float32Array(this.count);       // smoothed expression
    this.target = new Float32Array(this.count);
    this.speech = new Float32Array(this.count);

    this.bones = {};
    model.traverse((b) => { if (b.isBone) this.bones[b.name] = b; });

    this.blinkTimer = 1.5;
    this.blinkT = -1;
    this.doubleBlink = false;
    this.speechTimer = 0;
    this.speechViseme = -1;
    this.speechOpen = 0;
    this.wordTimer = 0;

    this.look = { yaw: 0, pitch: 0, weight: 0 };
    this.lookState = new Map(); // bone -> { base, wrote }
    this.followers = [];
    this.driverByMaterial = new Map(this.meshes.map((m) => [m.material.name, m]));
    this._v = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._q2 = new THREE.Quaternion();
    this._rootQ = new THREE.Quaternion();
  }

  idx(name) { return this.dict[name]; }

  /** Extra meshes (wardrobe parts) that mirror the base face morphs. */
  setFollowers(meshes) {
    this.followers = meshes.filter((m) => m.morphTargetInfluences && this.driverByMaterial.has(m.material.name));
    for (const f of this.followers) {
      const d = this.driverByMaterial.get(f.material.name);
      f.userData.faceMap = Object.entries(f.morphTargetDictionary)
        .filter(([name]) => d.morphTargetDictionary[name] !== undefined)
        .map(([name, fi]) => [fi, d.morphTargetDictionary[name]]);
    }
  }

  /**
   * @param {number} dt
   * @param {object} ctx { expression, speaking, lookTarget (Vector3|null),
   *                       lookWeight 0..1, phoneVisible, root (Object3D) }
   */
  update(dt, ctx) {
    if (this.count) this.updateMorphs(dt, ctx);
    for (const m of this.phoneMeshes) m.visible = !!ctx.phoneVisible;
    this.updateLook(dt, ctx);
  }

  updateMorphs(dt, ctx) {
    // ----- expression (smoothed) -----
    this.target.fill(0);
    const preset = EXPRESSIONS[ctx.expression] || EXPRESSIONS.neutral;
    for (const [k, v] of Object.entries(preset)) {
      const i = this.idx(k);
      if (i !== undefined) this.target[i] = v;
    }
    const k = 1 - Math.exp(-5 * dt);
    for (let i = 0; i < this.count; i++) this.add[i] += (this.target[i] - this.add[i]) * k;

    // ----- speech -----
    this.speech.fill(0);
    if (ctx.speaking) {
      this.wordTimer -= dt;
      this.speechTimer -= dt;
      if (this.wordTimer < -0.25) this.wordTimer = 0.4 + Math.random() * 1.1; // next word burst
      const inWord = this.wordTimer > 0;
      if (this.speechTimer <= 0) {
        this.speechTimer = 0.07 + Math.random() * 0.08;
        this.speechViseme = inWord ? this.idx(VISEMES[(Math.random() * VISEMES.length) | 0]) ?? -1 : -1;
      }
      const openTarget = inWord ? 0.25 + 0.35 * Math.abs(Math.sin(performance.now() * 0.018)) : 0;
      this.speechOpen += (openTarget - this.speechOpen) * (1 - Math.exp(-18 * dt));
      if (this.speechViseme >= 0) this.speech[this.speechViseme] = 0.75;
      const jaw = this.idx('jawOpen');
      if (jaw !== undefined) this.speech[jaw] = this.speechOpen * 0.5;
    } else {
      this.speechOpen = 0;
    }

    // ----- blink -----
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0 && this.blinkT < 0) {
      this.blinkT = 0;
      this.doubleBlink = Math.random() < 0.15;
      this.blinkTimer = 2 + Math.random() * 4;
    }
    let blink = 0;
    if (this.blinkT >= 0) {
      this.blinkT += dt;
      const t = this.blinkT, close = 0.07, open = 0.11;
      blink = t < close ? t / close : t < close + open ? 1 - (t - close) / open : 0;
      if (t >= close + open) {
        if (this.doubleBlink) { this.blinkT = 0; this.doubleBlink = false; } else this.blinkT = -1;
      }
    }
    const bl = this.idx('eyeBlinkLeft'), br = this.idx('eyeBlinkRight');
    // Relaxed upper lids at rest (fully open eyes read as staring).
    const lid = Math.max(0.1, blink);

    for (const mesh of this.meshes) {
      const inf = mesh.morphTargetInfluences;
      for (let i = 0; i < this.count; i++) {
        let v = this.add[i] + this.speech[i];
        if (i === bl || i === br) v = Math.max(v, lid);
        inf[i] = v > 1 ? 1 : v < 0 ? 0 : v;
      }
    }
    for (const f of this.followers) {
      const src = this.driverByMaterial.get(f.material.name).morphTargetInfluences, dst = f.morphTargetInfluences;
      for (const [fi, di] of f.userData.faceMap) dst[fi] = src[di];
    }
  }

  updateLook(dt, ctx) {
    const head = this.bones.Head, neck = this.bones.Neck;
    if (!head || !neck || !ctx.root) return;
    // Undo last frame's turn on bones the mixer didn't rewrite (the mixer
    // skips values that haven't changed, which would let turns pile up).
    for (const bone of [neck, head]) {
      const st = this.lookState.get(bone);
      if (st && bone.quaternion.equals(st.wrote)) bone.quaternion.copy(st.base);
    }
    const rootQ = ctx.root.getWorldQuaternion(this._rootQ);
    let wantYaw = 0, wantPitch = 0, wantW = 0;
    if (ctx.lookTarget && ctx.lookWeight > 0) {
      head.getWorldPosition(this._v);
      const dir = this._v.subVectors(ctx.lookTarget, this._v).normalize();
      dir.applyQuaternion(this._q.copy(rootQ).invert()); // into the character's frame (+Z forward)
      const yaw = Math.atan2(dir.x, dir.z);
      const pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
      // Only look at things in front; turning the head 180° looks broken.
      if (Math.abs(yaw) < 1.6) {
        wantYaw = THREE.MathUtils.clamp(yaw, -1.0, 1.0);
        wantPitch = THREE.MathUtils.clamp(pitch, -0.35, 0.45);
        wantW = ctx.lookWeight;
      }
    }
    const k = 1 - Math.exp(-4 * dt);
    const L = this.look;
    L.yaw += (wantYaw - L.yaw) * k;
    L.pitch += (wantPitch - L.pitch) * k;
    L.weight += (wantW - L.weight) * k;
    if (L.weight < 0.002) { this.lookState.clear(); return; }

    for (const bone of [neck, head]) {
      if (!this.lookState.has(bone)) this.lookState.set(bone, { base: new THREE.Quaternion(), wrote: new THREE.Quaternion() });
      this.lookState.get(bone).base.copy(bone.quaternion);
    }
    // Split the turn between neck (40%) and head (60%), around the
    // character's up axis and its side axis.
    for (const [bone, share] of [[neck, 0.4], [head, 0.6]]) {
      const yawQ = this._q.setFromAxisAngle(new THREE.Vector3(0, 1, 0).applyQuaternion(rootQ), L.yaw * share * L.weight);
      const side = new THREE.Vector3(1, 0, 0).applyQuaternion(rootQ);
      const pitchQ = this._q2.setFromAxisAngle(side, -L.pitch * share * L.weight);
      const worldQ = bone.getWorldQuaternion(new THREE.Quaternion());
      const target = yawQ.multiply(pitchQ).multiply(worldQ);
      const parentQ = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      bone.quaternion.copy(parentQ.multiply(target));
      bone.updateMatrixWorld(true);
      this.lookState.get(bone).wrote.copy(bone.quaternion);
    }
  }
}

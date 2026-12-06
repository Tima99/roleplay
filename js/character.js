// =====================================================================
//  Human character: GLB loading + animation blending
// =====================================================================
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CONFIG } from './config.js';

/**
 * Load the rigged character once. Rejects with a readable error if the
 * file is missing or lacks the clips we need: we never fall back to a
 * placeholder body.
 * Resolves to { scene, clips } where `clips` maps CONFIG.character.clips
 * keys (idle, walk, run, sitDown…) to AnimationClips that exist in the file.
 */
export function loadCharacter(url, onProgress, { required = CONFIG.character.required } = {}) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        const byName = new Map(gltf.animations.map((c) => [c.name, c]));
        const clips = {};
        for (const [key, name] of Object.entries(CONFIG.character.clips)) {
          if (byName.has(name)) clips[key] = byName.get(name);
        }
        const missing = required.filter((k) => !clips[k]);
        if (missing.length) {
          reject(new Error(`Character model is missing animation clip(s): ${missing.map((k) => CONFIG.character.clips[k]).join(', ')}. ` +
            `Found: ${gltf.animations.map((a) => a.name).join(', ') || 'none'}.`));
          return;
        }
        let skinned = 0;
        gltf.scene.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = true;
          o.receiveShadow = true;
          // Skinned bounds don't follow the animation; avoid popping out of view.
          o.frustumCulled = false;
          if (o.isSkinnedMesh) skinned++;
          const m = o.material;
          if (!m) return;
          m.shadowSide = THREE.FrontSide;
          // Alpha-tested hair: anti-aliased cut-out edges instead of a hard
          // pixelated hairline (needs MSAA, which the renderer enables).
          if (m.alphaTest > 0) m.alphaToCoverage = true;
          // Thin transparent cards (brows, lashes, skin overlay) must not cast
          // blocky shadows onto the face.
          if (m.transparent) o.castShadow = false;
        });
        if (!skinned) {
          reject(new Error('Character model loaded but contains no skinned (rigged) mesh.'));
          return;
        }
        // Shrink GPU memory (see compactCharacterGeometry).
        compactCharacterGeometry(gltf.scene);
        // The face is driven only by FaceController (blinks, expressions,
        // speech). Baked morph tracks in some clips, mixed with clips that
        // have none (our generated desk clips), left eyelids stuck half shut,
        // because the mixer skips writing values that haven't changed.
        for (const clip of gltf.animations) {
          clip.tracks = clip.tracks.filter((t) => !t.name.endsWith('.morphTargetInfluences'));
        }
        // NPC-only clips (not given to the player's animator)
        const extra = { texting: byName.get('Texting'), chat: byName.get('Talk') };
        resolve({ scene: gltf.scene, clips, extra });
      },
      (e) => {
        if (onProgress && e.total) onProgress(e.loaded / e.total);
      },
      (err) => {
        const status = err?.target?.status;
        const reason = status ? `HTTP ${status}` : (err?.message || String(err));
        reject(new Error(`Could not load character model "${url}" (${reason}).`));
      },
    );
  });
}

/**
 * The exported primitives (skin, shirt, shoes, phone…) all index ONE shared
 * 35k-vertex buffer. three.js builds a morph-target texture per geometry
 * sized by the full vertex count (≈38 MB each with 34 targets), so 20
 * primitives would need ~770 MB of GPU memory. We give each primitive only
 * the vertices it uses, and drop morph data where every delta is zero
 * (clothes, shoes, phone). Returns the names of meshes that lost morphs.
 */
export function compactCharacterGeometry(root) {
  const stripped = new Set();
  root.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.geometry.index) return;
    const src = mesh.geometry;
    const index = src.index.array;
    const remap = new Int32Array(src.attributes.position.count).fill(-1);
    const order = [];
    const newIndex = new Uint32Array(index.length);
    for (let i = 0; i < index.length; i++) {
      const v = index[i];
      if (remap[v] < 0) { remap[v] = order.length; order.push(v); }
      newIndex[i] = remap[v];
    }
    const copy = (attr) => {
      const size = attr.itemSize;
      const out = new attr.array.constructor(order.length * size);
      if (attr.isInterleavedBufferAttribute) {
        // Copy the raw stored values: getComponent() would de-normalise the
        // quantised int16 data (meshopt) and wreck it when written back.
        const a = attr.data.array, stride = attr.data.stride, off = attr.offset;
        for (let i = 0; i < order.length; i++) for (let c = 0; c < size; c++) out[i * size + c] = a[order[i] * stride + off + c];
      } else {
        const a = attr.array;
        for (let i = 0; i < order.length; i++) for (let c = 0; c < size; c++) out[i * size + c] = a[order[i] * size + c];
      }
      return new THREE.BufferAttribute(out, size, attr.normalized);
    };
    const geo = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(src.attributes)) geo.setAttribute(name, copy(attr));
    geo.setIndex(new THREE.BufferAttribute(newIndex, 1));
    const morphs = src.morphAttributes.position;
    const used = morphs && morphs.some((m) => {
      for (const v of order) if (m.getX(v) !== 0 || m.getY(v) !== 0 || m.getZ(v) !== 0) return true;
      return false;
    });
    if (used) {
      for (const [name, list] of Object.entries(src.morphAttributes)) geo.morphAttributes[name] = list.map(copy);
      geo.morphTargetsRelative = src.morphTargetsRelative;
    } else if (morphs) {
      stripped.add(mesh.name);
    }
    for (const g of src.groups) geo.addGroup(g.start, g.count, g.materialIndex);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    const names = mesh.morphTargetDictionary; // ARKit/viseme names from the GLB
    mesh.geometry = geo;
    src.dispose();
    mesh.updateMorphTargets();
    if (used && names) mesh.morphTargetDictionary = { ...names };
    if (!used) { mesh.morphTargetInfluences = undefined; mesh.morphTargetDictionary = undefined; }
  });
  return stripped;
}

/** Clips that play once and hold their last frame. */
const ONE_SHOT = new Set(['jumpStart', 'jumpLand', 'sitDown', 'standUp', 'lookAround']);

/**
 * Blends any number of clips with smooth cross-fades.
 * The active clip's weight rises linearly; the others share what's left in
 * proportion to their current weights. The sum is always exactly 1, so the
 * bind (A/T) pose never shows and weights can't jump, even when the state
 * changes again mid-fade. Clips are only restarted when they fade in from
 * (near) zero or when asked to, never every frame. Walk <-> run fades are
 * phase-matched so the legs don't scissor.
 */
export class CharacterAnimator {
  constructor(model, clips) {
    this.mixer = new THREE.AnimationMixer(model);
    this.actions = {};
    this.weights = {};
    this.fadeRate = 4;
    for (const [key, clip] of Object.entries(clips)) this.add(key, clip);
    this.current = 'idle';
    this.weights.idle = 1;
    this.actions.idle.setEffectiveWeight(1);
  }

  add(key, clip) {
    const a = this.mixer.clipAction(clip);
    if (ONE_SHOT.has(key)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    else a.setLoop(THREE.LoopRepeat, Infinity);
    a.enabled = true;
    a.setEffectiveWeight(0);
    a.play();
    this.actions[key] = a;
    this.weights[key] = 0;
  }

  has(key) { return !!this.actions[key]; }

  /**
   * Cross-fade to `key` over `fade` seconds. No-op if already there (unless
   * `restart`). `startAt` sets the clip time when (re)starting.
   */
  transitionTo(key, fade = CONFIG.animation.fade, { restart = false, startAt = 0 } = {}) {
    if (!this.actions[key]) return false;
    if (key === this.current && !restart) return true;
    const prev = this.current;
    const next = this.actions[key];

    if (restart || this.weights[key] < 0.01) {
      const loco = { walk: 1, run: 1 };
      if (!restart && loco[key] && loco[prev]) {
        const p = this.actions[prev];
        next.time = ((p.time / p.getClip().duration) % 1) * next.getClip().duration;
      } else if (restart || key !== 'idle') {
        next.reset();
        next.time = startAt;
      }
      next.paused = false;
      next.enabled = true;
    }
    this.fadeRate = 1 / Math.max(0.001, fade);
    this.current = key;
    return true;
  }

  /** True once a one-shot clip has reached its last frame. */
  finished(key) {
    const a = this.actions[key];
    return !!a && a.time >= a.getClip().duration - 1e-3;
  }

  /** Current blend weight of a clip (weights always sum to 1). */
  weightOf(key) { return this.weights[key] ?? 0; }

  /** Playback rate for a clip (used to match stride to ground speed). */
  setTimeScale(key, s) { if (this.actions[key]) this.actions[key].timeScale = s; }

  update(dt) {
    const cur = this.current;
    let others = 0;
    for (const k in this.weights) if (k !== cur) others += this.weights[k];
    const w = others > 1e-6 ? Math.min(1, this.weights[cur] + this.fadeRate * dt) : 1;
    const scale = others > 1e-6 ? (1 - w) / others : 0;
    for (const k in this.weights) {
      this.weights[k] = k === cur ? w : this.weights[k] * scale;
      this.actions[k].setEffectiveWeight(this.weights[k]);
    }
    this.mixer.update(dt);
  }
}

// =====================================================================
//  Non-player characters.
//
//  A clone of a character rig (the player's base model dressed with
//  wardrobe parts, or a separately generated model such as the HR lead)
//  with its own animator and face. NPCs can:
//    - walk a path (from the level's NavGrid), pausing if the player is in
//      the way;
//    - sit on a seat (desk: sit down, slide the chair in, type/read/think;
//      sofa/bench: sit idle) and stand up again;
//    - talk (speech bubble, lip movement, gestures when standing) and look
//      at the player when he is close.
//  Off-screen or distant NPCs update their animation less often.
// =====================================================================
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { FaceController } from './face.js';
import { CharacterAnimator } from './character.js';
import { CONFIG } from './config.js';
import { audio, FootSteps } from './audio.js';

/** Set by the game: surfaceAt(pos, level) -> footstep surface. */
export const NPC_SOUND = { surfaceAt: null };

const WALK_NATURAL = CONFIG.animation.naturalSpeed.walk, RUN_NATURAL = CONFIG.animation.naturalSpeed.run;
const I = CONFIG.interaction;
const angleDelta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const _wp = new THREE.Vector3(), _sphere = new THREE.Sphere(new THREE.Vector3(), 1.2);

export class NPC {
  /**
   * @param {THREE.Object3D} source  pristine copy of a character model
   * @param {object} clips           animator key -> AnimationClip
   * @param {object} o { parent, position, yaw, role, name, title, collision }
   */
  constructor(source, clips, { parent, position, yaw = 0, role = 'guard', name = '', title = '', collision = null, female = false }) {
    this.role = role;
    this.name = name;
    this.firstName = name.split(' ')[0];
    this.title = title;
    this.female = female;
    this.root = new THREE.Group();
    this.root.name = `NPC ${name || role}`;
    this.model = cloneSkinned(source);
    this.meshes = [];
    this.model.traverse((m) => { if (m.isMesh) { m.castShadow = !m.material?.transparent; m.receiveShadow = true; m.frustumCulled = false; this.meshes.push(m); } });
    this.castingShadows = true;
    this.indexMeshes();
    this.root.add(this.model);
    this.root.position.copy(position);
    this.yaw = yaw;
    this.root.rotation.y = yaw;
    parent.add(this.root);
    this.anim = new CharacterAnimator(this.model, clips);
    this.anim.update(Math.random() * 3); // de-sync from other characters
    this.face = new FaceController(this.model);
    this.collider = collision ? collision.addCircle(position.x, position.z, 0.28, position.y + 1.8) : null;
    if (this.collider) this.collider.dynamic = true;

    this.state = 'idle';      // idle | walk | wave | talk | sit (for tests / scripts)
    this.timer = 0;
    this.greeted = false;
    this.awayTime = 99;
    this.path = null;
    this.speed = 1.3;
    this.moveClip = 'walk';
    this.onArrive = null;
    this.blockedFor = 0;
    this.seat = null;
    this.seatPhase = null;
    this.deskActivity = null;
    this.activityTimer = 0;
    this.idleClip = 'idle';   // what to play when standing still (idle, texting, phone)
    this.speech = null;       // { text, t }
    this.expression = 'relaxed';
    this.lookAtPlayer = 0;    // >0: keep looking at the player for this long
    this.acc = 0;
    this.visible = true;
    this.distance = 99;
    this.enabled = true;
  }

  async dress(wardrobe, look) {
    if (!wardrobe) return;
    const parts = await wardrobe.dress(this.model, look);
    this.face.setFollowers(parts);
    this.meshes = []; this.model.traverse((m) => { if (m.isMesh) { m.frustumCulled = false; this.meshes.push(m); } });
    this.indexMeshes();
  }

  /**
   * Sort the visible meshes for level of detail: tiny parts are only drawn
   * close up (teeth, tongue, laces), small ones at mid range (lashes, brows,
   * trims). The phone prop only shows while on the phone.
   */
  indexMeshes() {
    const vis = this.meshes.filter((m) => m.visible);
    const name = (m) => m.material?.name || '';
    this.phoneMeshes = vis.filter((m) => /^Phone/i.test(name(m)));
    for (const m of this.phoneMeshes) m.visible = false;
    const rest = vis.filter((m) => !this.phoneMeshes.includes(m));
    this.lodNear = rest.filter((m) => /Teeth|Tongue|Mouth|laces/i.test(name(m)));
    this.lodMid = rest.filter((m) => /Eyelashes|Eyebrows|Skin details|outsole|midsole|Watch|Horsebit|pendant|^Gold$/i.test(name(m)));
    this.shadowMeshes = rest.filter((m) => !m.material?.transparent && !this.lodNear.includes(m) && !this.lodMid.includes(m));
    for (const m of this.meshes) if (!this.shadowMeshes.includes(m)) m.castShadow = false;
    this.castingShadows = null; this.lod = null;
  }

  get position() { return this.root.position; }

  play(key, fade = 0.35, opts) { if (this.anim.has(key)) this.anim.transitionTo(key, fade, opts); }

  // ------------------------------------------------------------ talking
  /** Speech bubble for `seconds`; lips move meanwhile. */
  say(text, seconds = Math.min(6, 1.6 + text.length * 0.055), { gesture = false, expression } = {}) {
    // recorded voice (if any) sets the length; heard from where they stand
    this.voiceHandle?.stop();
    this.voiceHandle = this.voice && this.distance < 20 ? audio.speak(this.voice, text, { pos: this.root.getWorldPosition(new THREE.Vector3()) }) : null;
    if (this.voiceHandle) seconds = Math.max(seconds * 0.6, this.voiceHandle.duration + 0.4);
    this.speech = { text, t: seconds };
    if (expression) this.expression = expression;
    if (gesture && !this.seatPhase && !this.path && this.anim.has('talk')) { this.state = 'talk'; this.timer = seconds; this.play('talk', 0.3); }
  }

  /** Short conversation (receptionist): gestures without a bubble. */
  talk(seconds = 4) { this.state = 'talk'; this.timer = seconds; this.play('talk'); }

  wave(seconds = 2.4) { if (this.seatPhase || this.path) return; this.state = 'wave'; this.timer = seconds; this.play('wave', 0.3, { restart: true }); }

  faceTowards(x, z) { this.targetYaw = Math.atan2(x - this.root.position.x, z - this.root.position.z); }

  // ------------------------------------------------------------ walking
  /** Walk a list of points (THREE.Vector3). */
  walk(points, { speed = 1.3, onArrive = null } = {}) {
    if (this.seatPhase) return false;
    this.path = points && points.length ? points.map((p) => p.clone()) : null;
    this.speed = speed;
    this.onArrive = onArrive;
    this.state = this.path ? 'walk' : 'idle';
    if (!this.path) onArrive?.();
    return !!this.path;
  }

  stop() { this.path = null; this.onArrive = null; this.state = 'idle'; this.play(this.idleClip); }

  followPath(dt, playerPos) {
    const p = this.root.position, target = this.path[0];
    const dx = target.x - p.x, dz = target.z - p.z, dist = Math.hypot(dx, dz);
    // the player standing in the way: wait and say "excuse me"; if he doesn't
    // move, squeeze past him (never deadlock in a doorway)
    const px = playerPos.x - p.x, pz = playerPos.z - p.z, pd = Math.hypot(px, pz);
    this.passing = Math.max(0, (this.passing || 0) - dt);
    if (!this.passing && pd < 0.85 && dist > 0.01 && (px * dx + pz * dz) / (pd * dist) > 0.35 && Math.abs(playerPos.y - p.y) < 1) {
      this.blockedFor += dt;
      this.play(this.idleClip, 0.3);
      if (this.blockedFor > 1 && !this.saidExcuse) { this.saidExcuse = true; this.say(this.blockedLine || 'Excuse me…', 2); }
      if (this.blockedFor > 2.2) { this.passing = 1.6; this.blockedFor = 0; }
      return;
    }
    if (!this.passing) { this.blockedFor = 0; this.saidExcuse = false; }
    const step = this.speed * dt;
    if (dist <= step) {
      p.x = target.x; p.z = target.z;
      this.path.shift();
      if (!this.path.length) {
        this.path = null; this.state = 'idle'; this.play(this.idleClip, 0.35);
        const cb = this.onArrive; this.onArrive = null; cb?.();
      }
      return;
    }
    p.x += (dx / dist) * step; p.z += (dz / dist) * step;
    this.targetYaw = Math.atan2(dx, dz);
    const clip = this.anim.has(this.moveClip) ? this.moveClip : 'walk';
    this.play(clip, 0.25);
    this.anim.setTimeScale(clip, THREE.MathUtils.clamp(this.speed / (clip === 'run' ? RUN_NATURAL : WALK_NATURAL), 0.6, 1.4));
  }

  // ------------------------------------------------------------ sitting
  seatedPosition(seat, out = new THREE.Vector3()) {
    out.copy(seat.stand);
    if (seat.kind === 'desk') { out.x += Math.sin(seat.yaw) * I.deskSlide; out.z += Math.cos(seat.yaw) * I.deskSlide; }
    return out;
  }

  /** Sit on a seat. instant: already seated (scene setup). */
  sitAt(seat, { instant = false, onSeated = null } = {}) {
    if (seat.occupant && seat.occupant !== this) return false;
    this.path = null;
    this.seat = seat; seat.occupant = this;
    this.onSeated = onSeated;
    if (instant) {
      this.seatedPosition(seat, this.root.position);
      this.yaw = this.targetYaw = seat.yaw;
      if (seat.kind === 'desk') seat.setChairOffset?.(I.deskSlide);
      this.seatPhase = 'seated'; this.state = 'sit';
      this.startSeatedActivity(0);
      return true;
    }
    this.seatPhase = 'align'; this.seatT = 0; this.state = 'sit';
    this._from = this.root.position.clone(); this._fromYaw = this.yaw;
    this.play('walk', 0.2);
    return true;
  }

  /** Stand up and leave the seat. */
  standUp(onUp = null) {
    if (!this.seatPhase) { onUp?.(); return; }
    this.onUp = onUp;
    this.seatT = 0;
    if (this.seat.kind === 'desk') { this.seatPhase = 'slideOut'; this.play('sitIdle', 0.5); }
    else { this.seatPhase = 'up'; this.play('standUp', 0.3, { restart: true }); }
  }

  startSeatedActivity(fade = 0.6) {
    if (this.seat.kind === 'desk' && this.anim.has('typing')) {
      const r = Math.random();
      this.deskActivity = r < 0.6 ? 'typing' : r < 0.8 ? 'deskRead' : r < 0.92 ? 'deskThink' : 'sitIdle';
      this.activityTimer = this.deskActivity === 'typing' ? 8 + Math.random() * 14 : 3 + Math.random() * 4;
      this.play(this.anim.has(this.deskActivity) ? this.deskActivity : 'sitIdle', fade);
    } else {
      this.deskActivity = this.anim.has('sitStill') ? 'sitStill' : 'sitIdle';
      this.activityTimer = 10 + Math.random() * 12;
      this.play(this.deskActivity, fade);
    }
  }

  updateSeat(dt) {
    const s = this.seat, p = this.root.position;
    this.seatT += dt;
    switch (this.seatPhase) {
      case 'align': {
        const T = Math.max(0.35, this._from.distanceTo(s.stand) / 1.2), t = Math.min(1, this.seatT / T), e = t * t * (3 - 2 * t);
        p.x = THREE.MathUtils.lerp(this._from.x, s.stand.x, e); p.z = THREE.MathUtils.lerp(this._from.z, s.stand.z, e);
        this.yaw = this.targetYaw = this._fromYaw + angleDelta(this._fromYaw, s.yaw) * Math.min(1, t * 1.6);
        if (t >= 1) { this.yaw = this.targetYaw = s.yaw; this.seatPhase = 'down'; this.seatT = 0; this.play('sitDown', 0.25, { restart: true }); }
        break;
      }
      case 'down':
        if (this.anim.finished('sitDown') || this.seatT > 2.5) {
          this.seatT = 0;
          if (s.kind === 'desk') this.seatPhase = 'slideIn';
          else { this.seatPhase = 'seated'; this.startSeatedActivity(); const cb = this.onSeated; this.onSeated = null; cb?.(); }
        }
        break;
      case 'slideIn': case 'slideOut': {
        const t = Math.min(1, this.seatT / I.slideTime), e = t * t * (3 - 2 * t);
        const amount = (this.seatPhase === 'slideIn' ? e : 1 - e) * I.deskSlide;
        p.x = s.stand.x + Math.sin(s.yaw) * amount; p.z = s.stand.z + Math.cos(s.yaw) * amount;
        s.setChairOffset?.(amount);
        if (t >= 1) {
          this.seatT = 0;
          if (this.seatPhase === 'slideIn') { this.seatPhase = 'seated'; this.startSeatedActivity(); const cb = this.onSeated; this.onSeated = null; cb?.(); }
          else { this.seatPhase = 'up'; this.play('standUp', 0.3, { restart: true }); }
        }
        break;
      }
      case 'seated':
        this.activityTimer -= dt;
        if (this.activityTimer <= 0) this.startSeatedActivity(0.8);
        break;
      case 'up':
        if (this.anim.finished('standUp') || this.seatT > 2.5) {
          this.seatPhase = null; s.occupant = null; this.seat = null; this.state = 'idle';
          this.play(this.idleClip, 0.35);
          const cb = this.onUp; this.onUp = null; cb?.();
        }
        break;
    }
  }

  // ------------------------------------------------------------ frame
  /**
   * @param {number} dt
   * @param {THREE.Vector3} playerPos player feet position (same level)
   * @param {THREE.Vector3} playerHead world position to look at
   * @param {THREE.Frustum} [frustum] camera frustum, for update throttling
   */
  update(dt, playerPos, playerHead, frustum) {
    if (!this.enabled) return;
    const p = this.root.position;
    const d = Math.hypot(playerPos.x - p.x, playerPos.z - p.z) + Math.abs(playerPos.y - p.y) * 3;
    this.distance = d;
    // visibility (world-space sphere: campus NPCs are also seen from the tower lobby)
    if (frustum) { this.root.getWorldPosition(_wp); _sphere.center.set(_wp.x, _wp.y + 0.9, _wp.z); this.visible = frustum.intersectsSphere(_sphere); }
    this.model.visible = this.visible;                 // off screen: not drawn at all
    const cast = d < 9;
    if (cast !== this.castingShadows) { this.castingShadows = cast; for (const m of this.shadowMeshes) m.castShadow = cast; }
    const lod = d < 4.5 ? 0 : d < 12 ? 1 : 2;
    if (lod !== this.lod) {
      this.lod = lod;
      for (const m of this.lodNear) m.visible = lod === 0;
      for (const m of this.lodMid) m.visible = lod <= 1;
    }
    const phone = this.idleClip === 'phone' && !this.path && !this.seatPhase && this.state === 'idle';
    if (phone !== this.phoneShown) { this.phoneShown = phone; for (const m of this.phoneMeshes) m.visible = phone; }

    this.timer -= dt;
    if (this.role === 'reception') {
      this.awayTime = d > 9 ? this.awayTime + dt : 0;
      if (this.awayTime > 20) this.greeted = false;
      if (!this.greeted && d < 7) { this.greeted = true; this.wave(2.4); }
    }
    if ((this.state === 'wave' || this.state === 'talk') && this.timer <= 0) { this.state = 'idle'; this.play(this.idleClip); }

    if (this.path) this.followPath(dt, playerPos);
    if (this.seatPhase) this.updateSeat(dt);
    if (this.targetYaw !== undefined && !this.seatPhase) {
      this.yaw += angleDelta(this.yaw, this.targetYaw) * Math.min(1, dt * 7);
    }
    this.root.rotation.y = this.yaw;
    if (this.collider) { this.collider.x = p.x; this.collider.z = p.z; }

    // footsteps and typing nearby
    if (d < 12 && this.visible && (this.path || this.seatPhase === 'align')) {
      this.feet = this.feet || new FootSteps(this.model);
      const hits = this.feet.update(p.y);
      if (hits && NPC_SOUND.surfaceAt) { const wp = this.root.getWorldPosition(_wp); for (let i = 0; i < hits; i++) audio.step(NPC_SOUND.surfaceAt(p, this.level), { pos: wp, run: this.moveClip === 'run', gain: 0.8 }); }
    } else if (this.feet) this.feet.armed.fill(false);
    if (d < 5 && this.seatPhase === 'seated' && this.deskActivity === 'typing') {
      if ((this.nextKey = (this.nextKey ?? 0) - dt) <= 0) { audio.key(this.root.getWorldPosition(_wp), 0.7, Math.random() < 0.08); this.nextKey = Math.random() < 0.06 ? 0.6 + Math.random() : 0.07 + Math.random() * 0.14; }
    }
    if (this.speech) { this.speech.t -= dt; if (this.speech.t <= 0) { this.speech = null; this.expression = 'relaxed'; } }
    this.lookAtPlayer = Math.max(0, this.lookAtPlayer - dt);

    // animation: full rate when near and on screen, less often otherwise
    this.acc += dt;
    const every = !this.visible ? 0.25 : d > 30 ? 0.1 : d > 16 ? 0.033 : 0;
    if (this.acc >= every) {
      this.anim.update(this.acc);
      if (this.visible && d < 14) {
        const reception = this.role === 'reception';
        const expression = reception && this.state === 'wave' ? 'happy' : reception && this.state === 'talk' ? 'friendly' : this.expression;
        const speaking = !!this.speech || (reception && this.state === 'talk');
        const look = this.lookAtPlayer > 0 || this.speech || d < (reception ? 9 : 3.2) ? 1 : 0;
        this.face.update(this.acc, { expression, speaking, lookTarget: playerHead, lookWeight: look, phoneVisible: !!this.phoneShown, root: this.root });
      }
      this.acc = 0;
    }
  }

  /** Remove from the scene and collision. */
  dispose(collision) {
    this.root.parent?.remove(this.root);
    if (this.collider && collision) collision.circles.splice(collision.circles.indexOf(this.collider), 1);
    if (this.seat) this.seat.occupant = null;
  }
}

/** Build an NPC clip set from a character's clips (+ generated desk clips). */
export function npcClips(clips, extra = {}, desk = null) {
  const out = {};
  for (const k of ['idle', 'walk', 'run', 'sitDown', 'sitIdle', 'standUp', 'talk', 'wave', 'phone', 'lookAround']) if (clips[k]) out[k] = clips[k];
  if (extra.texting) out.texting = extra.texting;
  if (extra.chat) out.chat = extra.chat;
  if (desk) { out.typing = desk.typing; out.deskRead = desk.read; out.deskThink = desk.think; out.sitStill = desk.still; }
  return out;
}

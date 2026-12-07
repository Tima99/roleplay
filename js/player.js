// =====================================================================
//  Player controller
//  Modes:
//    move  — camera-relative locomotion, jumping, idle fidgets
//    emote — talk / wave / phone call, standing in place
//    seat  — walk onto a seat's standing spot, sit down, (desk: slide in
//            and type), stand up again
//  Displayed states: Idle, Walking, Running, Jumping, Sitting, Working,
//  Talking, Waving, On phone.
// =====================================================================
import * as THREE from 'three';
import { CONFIG } from './config.js';

const M = CONFIG.movement;
const A = CONFIG.animation;
const I = CONFIG.interaction;

export const STATES = {
  IDLE: 'Idle', WALK: 'Walking', RUN: 'Running', JUMP: 'Jumping',
  SIT: 'Sitting', WORK: 'Working', TALK: 'Talking', WAVE: 'Waving', PHONE: 'On phone',
};

const EMOTES = {
  KeyT: { clip: 'talk', state: STATES.TALK, expression: 'friendly', speaking: true },
  KeyG: { clip: 'wave', state: STATES.WAVE, expression: 'happy', duration: I.waveDuration },
  KeyF: { clip: 'phone', state: STATES.PHONE, expression: 'friendly', phone: true, speaking: true },
};

// Desk activities: picked at random with these weights and durations (s),
// so working never looks like a loop. Expression keys are in js/face.js.
const WORK = {
  // Mostly typing in long stretches; the occasional pause to read, think or
  // look around, so he sits still most of the time.
  typing: { clip: 'typing', weight: 0.6, min: 8, max: 18, expression: 'focused' },
  read: { clip: 'deskRead', weight: 0.22, min: 4, max: 9, expression: 'reading' },
  think: { clip: 'deskThink', weight: 0.11, min: 3, max: 6, expression: 'thinking' },
  glance: { clip: 'deskGlance', weight: 0.07, min: 2.5, max: 4.5, expression: 'relaxed' },
};
const SEATED_CLIPS = ['sitIdle', 'sitStill', ...Object.values(WORK).map((w) => w.clip)];

/** Exponential smoothing factor that is frame-rate independent. */
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

/** Shortest signed angle from a to b. */
function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class Player {
  /**
   * @param {THREE.Object3D} model  loaded GLB scene
   * @param {CharacterAnimator} animator
   * @param {Array} seats  seat descriptors from the world (benches, desks)
   */
  constructor(model, animator, collision, input, seats = []) {
    this.collision = collision;
    this.input = input;
    this.animator = animator;
    this.seats = seats;

    // `root` is the logical player: position = feet, rotation.y = facing yaw
    // where yaw 0 means facing +Z. The model sits in a child pivot whose
    // rotation corrects for the model's authored forward axis, so movement
    // code never needs to know which way the asset was exported.
    this.root = new THREE.Group();
    this.root.name = 'Player';
    this.pivot = new THREE.Group();
    this.pivot.rotation.y = CONFIG.character.modelYawOffset;
    this.pivot.add(model);
    this.root.add(this.pivot);

    this.velocity = new THREE.Vector3();   // horizontal velocity (y unused)
    this.vy = 0;
    this.yaw = 0;
    this.grounded = true;
    this.state = STATES.IDLE;
    this.mode = 'move';
    this.timeSinceGrounded = 0;
    this.jumpBufferTimer = 0;
    this.airTime = 0;
    this.blockedTimer = 0;
    this.jumpPhase = null;     // 'start' | 'air' | 'land' | null
    this.idleTimer = 0;
    this.fidgeting = false;
    this.emote = null;
    this.emoteTime = 0;
    this.seat = null;          // active seat
    // On a phone call while walking/sitting: the phone clip's left arm and
    // hand (phone at the ear) are laid over whatever the body is doing.
    this.onCall = false;
    this.callWeight = 0;
    const phone = animator.actions.phone?.getClip();
    const ARM = /^(LeftShoulder|LeftArm|LeftForeArm|LeftHand[A-Za-z]*\d?)\.quaternion$/;   // the clip holds the phone to the ear with the left hand
    this.callTracks = phone ? phone.tracks.filter((t) => ARM.test(t.name)).map((t) => ({ bone: model.getObjectByName(t.name.split('.')[0]), interp: t.createInterpolant() })).filter((c) => c.bone) : [];
    this.callPoseTime = phone ? phone.duration * CONFIG.character.callPoseAt : 0;
    this._q = new THREE.Quaternion();
    this.seatPhase = null;
    this.seatT = 0;
    this.nearbySeat = null;    // seat in range (for the HUD prompt)
    this.actions = [];         // level actions: { id, label, pos, radius }
    this.nearbyAction = null;
    this.onAction = null;      // (action) => void, set by the game
    this.locked = false;       // cut-scenes / lift rides: stand still, ignore input
    this.workActivity = null;  // typing | read | think | glance while at a desk
    this.workTimer = 0;

    this._wish = new THREE.Vector3();
    this._target = new THREE.Vector3();
    this._from = new THREE.Vector3();
  }

  get position() { return this.root.position; }
  get horizontalSpeed() { return Math.hypot(this.velocity.x, this.velocity.z); }

  spawn(position, yaw) {
    this.root.position.copy(position);
    this.yaw = yaw;
    this.root.rotation.y = yaw;
    this.velocity.set(0, 0, 0);
    this.vy = 0;
    this.grounded = true;
    this.mode = 'move';
    this.seat = null;
    this.emote = null;
    this.jumpPhase = null;
  }

  /** Where the camera should orbit, and how high above that point. */
  cameraTarget(out) {
    out.copy(this.root.position);
    let height = CONFIG.camera.pivotHeight;
    if (this.mode === 'seat') {
      // Seated hips are behind the root (the sit clip moves them back).
      const k = SEATED_CLIPS.reduce((sum, c) => sum + this.animator.weightOf(c), 0) +
        0.5 * (this.animator.weightOf('sitDown') + this.animator.weightOf('standUp'));
      const back = CONFIG.character.sitBackOffset * Math.min(1, k);
      out.x -= Math.sin(this.yaw) * back;
      out.z -= Math.cos(this.yaw) * back;
      height = THREE.MathUtils.lerp(height, CONFIG.camera.seatedPivotHeight, Math.min(1, k));
    }
    return height;
  }

  /** Inputs for the face controller. */
  faceContext() {
    const s = this.state;
    let expression = 'neutral';
    if (s === STATES.WORK) expression = WORK[this.workActivity]?.expression ?? 'focused';
    else if (s === STATES.SIT) expression = 'relaxed';
    else if (s === STATES.RUN || s === STATES.JUMP) expression = 'effort';
    else if (this.emote) expression = this.emote.expression;
    return {
      expression,
      speaking: !!this.emote?.speaking && this.animator.weightOf(this.emote.clip) > 0.5,
      phoneVisible: this.animator.weightOf('phone') > 0.35 || this.callWeight > 0.5,
      // Glance at the camera when standing around or chatting.
      lookWeight: (s === STATES.IDLE && !this.fidgeting) || s === STATES.TALK || s === STATES.WAVE ? 1 : 0,
      root: this.root,
    };
  }

  // =================================================================
  /** Stand idle and ignore input (transitions, lift rides). */
  setLocked(on) {
    this.locked = on;
    if (on) {
      this.velocity.set(0, 0, 0);
      this.state = STATES.IDLE;
      this.animator.transitionTo('idle', 0.3);
      this.nearbySeat = this.nearbyAction = null;
    }
  }

  /** The action or seat the prompt should show (closest wins). */
  get nearbyInteraction() {
    return this.nearbyAction || this.nearbySeat;
  }

  update(dt, cameraYaw) {
    if (this.locked) { this.input.endFrame(); this.setLocomotionRate(0); return; }
    if (this.mode === 'seat') this.updateSeat(dt);
    else if (this.mode === 'emote') this.updateEmote(dt, cameraYaw);
    else this.updateMove(dt, cameraYaw);
    this.input.endFrame();
  }

  // ------------------------------------------------------------ move
  updateMove(dt, cameraYaw) {
    const R = CONFIG.character.radius;

    // ---------- 1. Input -> camera-relative wish direction ----------
    const ax = this.input.moveAxes();
    const hasInput = ax.x !== 0 || ax.y !== 0;
    const fx = -Math.sin(cameraYaw), fz = -Math.cos(cameraYaw);
    const rx = Math.cos(cameraYaw), rz = -Math.sin(cameraYaw);
    const wish = this._wish.set(fx * ax.y + rx * ax.x, 0, fz * ax.y + rz * ax.x);
    if (hasInput) wish.normalize(); // diagonals are not faster than straight lines
    const sprint = hasInput && this.input.sprint;

    // ---------- 2. Facing ----------
    if (hasInput) {
      const desiredYaw = Math.atan2(wish.x, wish.z);
      const turnRate = this.grounded ? M.rotationSmoothing : M.rotationSmoothing * 0.5;
      this.yaw += angleDelta(this.yaw, desiredYaw) * damp(turnRate, dt);
      this.root.rotation.y = this.yaw;
    }

    // ---------- 3. Horizontal velocity ----------
    // Move along the direction the body faces; if the requested direction is
    // well behind us, slow down while turning rather than sliding sideways.
    const facingX = Math.sin(this.yaw), facingZ = Math.cos(this.yaw);
    let targetSpeed = 0;
    if (hasInput) {
      const align = facingX * wish.x + facingZ * wish.z;
      const k = THREE.MathUtils.smoothstep(align, -0.2, 0.9);
      targetSpeed = (sprint ? M.runSpeed : M.walkSpeed) * (M.minTurnSpeedFactor + (1 - M.minTurnSpeedFactor) * k);
    }
    const target = this._target.set(facingX * targetSpeed, 0, facingZ * targetSpeed);
    let rate = hasInput ? M.acceleration : M.deceleration;
    if (!this.grounded) rate *= M.airControl;
    this.velocity.lerp(target, damp(rate, dt));
    if (!hasInput && this.velocity.lengthSq() < 1e-4) this.velocity.set(0, 0, 0);

    // ---------- 4. Jump / gravity ----------
    let jumped = false;
    this.jumpBufferTimer = this.input.consumeJump() ? M.jumpBuffer : Math.max(0, this.jumpBufferTimer - dt);
    this.timeSinceGrounded = this.grounded ? 0 : this.timeSinceGrounded + dt;
    if (this.jumpBufferTimer > 0 && this.timeSinceGrounded <= M.coyoteTime && this.vy <= 0) {
      this.vy = M.jumpVelocity;
      this.grounded = false;
      this.jumpBufferTimer = 0;
      this.timeSinceGrounded = M.coyoteTime + 1; // no double jump via coyote time
      jumped = true;
    }
    if (!this.grounded) this.vy -= M.gravity * dt;

    // ---------- 5. Integrate with collision (sub-stepped) ----------
    const pos = this.root.position;
    const startX = pos.x, startZ = pos.z;
    const moveX = this.velocity.x * dt, moveZ = this.velocity.z * dt;
    const steps = Math.max(1, Math.ceil(Math.hypot(moveX, moveZ) / (R * 0.5)));
    let hit = false;
    for (let i = 0; i < steps; i++) {
      pos.x += moveX / steps;
      pos.z += moveZ / steps;
      hit = this.collision.resolve(pos, R, pos.y, M.stepHeight) || hit;
    }
    // After a collision keep only the velocity that actually happened, so we
    // slide along walls instead of building up speed against them.
    // Never faster than before, and never along a push-out (a de-penetration
    // must not turn into velocity and fling the player away).
    if (hit && dt > 0) {
      const vx = (pos.x - startX) / dt, vz = (pos.z - startZ) / dt;
      const before = Math.hypot(this.velocity.x, this.velocity.z), after = Math.hypot(vx, vz);
      if (vx * this.velocity.x + vz * this.velocity.z <= 0 || after < 1e-6) this.velocity.set(0, 0, 0);
      else { const k = Math.min(1, before / after); this.velocity.set(vx * k, 0, vz * k); }
    }
    // Pushing straight into a wall: after a moment, stand still rather than
    // walking/running on the spot. Sliding along a wall still counts as moving.
    this.blockedTimer = hit && this.horizontalSpeed < 0.35 ? this.blockedTimer + dt : 0;

    pos.y += this.vy * dt;
    const ground = this.collision.groundHeight(pos.x, pos.z, R, pos.y, M.stepHeight);
    let landed = false;
    if (this.grounded) {
      if (ground >= pos.y - M.stepHeight * 0.5 && ground <= pos.y + M.stepHeight) {
        pos.y = ground; // follow small steps up / down (curbs)
        this.vy = 0;
      } else if (ground < pos.y) {
        this.grounded = false; // walked off a ledge (bench, planter)
        this.vy = 0;
      }
    } else if (pos.y <= ground && this.vy <= 0) {
      pos.y = ground;
      this.vy = 0;
      this.grounded = true;
      landed = this.airTime > 0.12;
      if (landed) this.onLand?.(Math.min(1.5, this.airTime / 0.5));
    }
    this.airTime = this.grounded ? 0 : this.airTime + dt;

    // ---------- 6. Interactions ----------
    this.nearbySeat = this.grounded ? this.findSeat() : null;
    this.nearbyAction = this.grounded ? this.findAction() : null;
    if (this.nearbyAction && this.nearbySeat) {
      // both in range: keep the closer one
      const p = this.root.position;
      const da = Math.hypot(this.nearbyAction.pos.x - p.x, this.nearbyAction.pos.z - p.z);
      const ds = Math.hypot(this.nearbySeat.stand.x - p.x, this.nearbySeat.stand.z - p.z);
      if (ds < da) this.nearbyAction = null; else this.nearbySeat = null;
    }
    if (this.grounded && !jumped) {
      if (this.nearbyAction && this.input.consume('KeyE')) { this.onAction?.(this.nearbyAction); return; }
      if (this.nearbySeat && this.input.consume('KeyE')) { this.enterSeat(this.nearbySeat); return; }
      for (const code of Object.keys(EMOTES)) {
        if (this.input.consume(code) && this.animator.has(EMOTES[code].clip)) { this.enterEmote(code); return; }
      }
    }

    // ---------- 7. State machine + animation ----------
    const blocked = this.blockedTimer > 0.15;
    this.updateMoveAnimation(dt, hasInput && !blocked, sprint && !blocked, jumped, landed);
  }

  updateMoveAnimation(dt, hasInput, sprint, jumped, landed) {
    const anim = this.animator;
    const speed = this.horizontalSpeed;

    if (jumped) {
      this.jumpPhase = 'start';
      if (!anim.transitionTo('jumpStart', 0.08, { restart: true, startAt: A.jumpStartOffset })) anim.transitionTo('jumpAir', 0.12);
    } else if (!this.grounded) {
      if (this.jumpPhase === 'start' && (anim.finished('jumpStart') || this.vy < -1)) {
        this.jumpPhase = 'air';
        anim.transitionTo('jumpAir', 0.2);
      } else if (!this.jumpPhase && this.airTime > 0.12) {
        this.jumpPhase = 'air'; // walked off a ledge
        anim.transitionTo('jumpAir', 0.15);
      }
    } else if (landed) {
      if (hasInput || !anim.has('jumpLand')) this.jumpPhase = null;
      else { this.jumpPhase = 'land'; anim.transitionTo('jumpLand', 0.06, { restart: true }); }
    }

    let next;
    const airborne = !this.grounded && (this.vy > 0 || this.airTime > 0.12);
    if (airborne) next = STATES.JUMP;
    else if (hasInput && sprint) next = STATES.RUN;
    else if (hasInput) next = STATES.WALK;
    else next = STATES.IDLE;

    if (!airborne && this.jumpPhase !== 'land') this.jumpPhase = null;
    if (this.jumpPhase === 'land' && (hasInput || anim.finished('jumpLand'))) {
      this.jumpPhase = null;
      this.state = null; // force the locomotion clip to be chosen below
    }

    // Idle fidget: after a while standing still, glance around.
    if (next === STATES.IDLE && !this.jumpPhase) {
      this.idleTimer += dt;
      if (!this.fidgeting && this.idleTimer > A.idleFidgetAfter && anim.has('lookAround')) {
        this.fidgeting = true;
        anim.transitionTo('lookAround', 0.5, { restart: true });
      } else if (this.fidgeting && anim.finished('lookAround')) {
        this.fidgeting = false;
        this.idleTimer = 0;
        anim.transitionTo('idle', 0.6);
      }
    } else {
      this.idleTimer = 0;
      this.fidgeting = false;
    }

    if (next !== this.state) {
      const prev = this.state;
      this.state = next;
      if (!this.jumpPhase && next !== STATES.JUMP) {
        const clip = { [STATES.IDLE]: 'idle', [STATES.WALK]: 'walk', [STATES.RUN]: 'run' }[next];
        let fade = A.fade;
        if (next === STATES.IDLE) fade = A.fadeToIdle;
        if (prev === STATES.JUMP || prev === null) fade = A.fadeLand;
        anim.transitionTo(clip, fade);
      }
    }
    this.setLocomotionRate(speed);
  }

  /** Match stride to ground speed so feet stay planted while speeding up, slowing or turning. */
  setLocomotionRate(speed) {
    const clamp = (s) => THREE.MathUtils.clamp(s, A.minTimeScale, A.maxTimeScale);
    this.animator.setTimeScale('walk', clamp(speed / A.naturalSpeed.walk));
    this.animator.setTimeScale('run', clamp(speed / A.naturalSpeed.run));
  }

  findAction() {
    let best = null, bestD = Infinity;
    const p = this.root.position;
    for (const a of this.actions) {
      if (Math.abs(a.pos.y - p.y) > 2) continue;
      if (a.enabled && !a.enabled()) continue;
      const d = Math.hypot(a.pos.x - p.x, a.pos.z - p.z);
      if (d < a.radius && d < bestD) { best = a; bestD = d; }
    }
    return best;
  }

  /** Trigger the nearby action/seat as if E was pressed (e.g. clicking the prompt). */
  interact() {
    if (this.locked || this.mode !== 'move') return;
    if (this.nearbyAction) this.onAction?.(this.nearbyAction);
    else if (this.nearbySeat) this.enterSeat(this.nearbySeat);
  }

  findSeat() {
    let best = null, bestD = CONFIG.interaction.range;
    for (const s of this.seats) {
      if (s.kind === 'desk' && !this.animator.has('typing')) continue;
      if (!this.animator.has('sitDown')) continue;
      if (s.occupant) continue;                       // an NPC is sitting there
      const d = Math.hypot(s.stand.x - this.root.position.x, s.stand.z - this.root.position.z);
      if (d < bestD) { best = s; bestD = d; }
    }
    return best;
  }

  // ------------------------------------------------------------ emote
  enterEmote(code) {
    this.mode = 'emote';
    this.emote = { ...EMOTES[code], key: code };
    this.emoteTime = 0;
    this.state = this.emote.state;
    this.animator.transitionTo(this.emote.clip, 0.3, { restart: true });
  }

  updateEmote(dt, cameraYaw) {
    this.emoteTime += dt;
    this.velocity.multiplyScalar(1 - damp(M.deceleration, dt));
    const ax = this.input.moveAxes();
    const stop = ax.x !== 0 || ax.y !== 0 || this.input.consumeJump() || this.input.consume(this.emote.key) ||
      (this.emote.duration && this.emoteTime >= this.emote.duration) || this._stopEmote;
    this._stopEmote = false;
    if (stop) {
      this.mode = 'move';
      this.emote = null;
      this.state = null; // re-evaluated next frame (idle or walk)
      this.animator.transitionTo('idle', A.fadeToIdle);
      if (ax.x !== 0 || ax.y !== 0) this.updateMove(dt, cameraYaw);
    }
  }

  // ------------------------------------------------------------ desk work
  startWork(activity, fade = 0.7) {
    const w = WORK[activity];
    this.workActivity = activity;
    this.workTimer = w.min + Math.random() * (w.max - w.min);
    this.animator.transitionTo(this.animator.has(w.clip) ? w.clip : 'typing', fade);
  }

  /** Random, non-repeating (except typing bursts) switches between desk activities. */
  updateWork(dt) {
    this.workTimer -= dt;
    if (this.workTimer > 0) return;
    const options = Object.entries(WORK).filter(([k, w]) => (k !== this.workActivity || k === 'typing') && this.animator.has(w.clip));
    let r = Math.random() * options.reduce((sum, [, w]) => sum + w.weight, 0);
    let next = options[0][0];
    for (const [k, w] of options) { if ((r -= w.weight) <= 0) { next = k; break; } }
    if (next === this.workActivity) { this.workTimer = WORK[next].min + Math.random() * (WORK[next].max - WORK[next].min); return; }
    this.startWork(next, 0.6 + Math.random() * 0.4);
  }

  // ------------------------------------------------------------ bench
  /** Sit still, breathing; now and then shift for a few seconds. */
  startBenchSit() {
    const still = this.animator.has('sitStill');
    this.animator.transitionTo(still ? 'sitStill' : 'sitIdle', 0.4);
    this.benchShifting = false;
    this.benchTimer = 12 + Math.random() * 13;
  }

  updateBenchSit(dt) {
    if (!this.animator.has('sitStill')) return;
    this.benchTimer -= dt;
    if (this.benchTimer > 0) return;
    this.benchShifting = !this.benchShifting;
    this.animator.transitionTo(this.benchShifting ? 'sitIdle' : 'sitStill', 0.8);
    this.benchTimer = this.benchShifting ? 2.5 + Math.random() * 2 : 12 + Math.random() * 13;
  }

  // ------------------------------------------------------------ seat
  /** Start an emote from code (e.g. answering a phone call). */
  startEmote(code) { if (this.mode === 'move' && this.grounded && this.animator.has(EMOTES[code].clip)) this.enterEmote(code); }
  stopEmote() { if (this.mode === 'emote') this._stopEmote = true; }

  /** Phone call on/off: the phone stays at his ear even while he walks. */
  setOnCall(on) { this.onCall = on; }

  /** Call after the animator update: hold the phone (left arm, at the ear) over the current pose. */
  applyCallPose(dt) {
    this.callWeight = THREE.MathUtils.clamp(this.callWeight + (this.onCall ? dt : -dt) * 3, 0, 1);
    const w = this.callWeight * (1 - this.animator.weightOf('phone'));   // the full-body call clip already holds it
    if (w < 0.001 || !this.callTracks.length) return;
    for (const c of this.callTracks) { this._q.fromArray(c.interp.evaluate(this.callPoseTime)); c.bone.quaternion.slerp(this._q, w); }
  }

  /** Someone wants this seat: stand up (as if E was pressed). */
  forceStand() { if (this.mode === 'seat') this._forceUp = true; }

  enterSeat(seat) {
    this._forceUp = false;
    this.mode = 'seat';
    this.seat = seat;
    this.seatPhase = 'align';
    this.seatT = 0;
    this._from.copy(this.root.position);
    this.fromYaw = this.yaw;
    const d = Math.hypot(seat.stand.x - this._from.x, seat.stand.z - this._from.z);
    this.alignTime = Math.max(I.alignTime, d / 1.3);
    this.velocity.set(0, 0, 0);
    this.state = STATES.SIT;
    if (d > 0.2) { this.animator.transitionTo('walk', 0.2); this.animator.setTimeScale('walk', THREE.MathUtils.clamp((d / this.alignTime) / A.naturalSpeed.walk, 0.5, 1.2)); }
    else this.animator.transitionTo('idle', 0.2);
  }

  updateSeat(dt) {
    const s = this.seat, anim = this.animator, pos = this.root.position;
    const forced = this._forceUp && this.seatPhase === 'seated';
    if (forced) this._forceUp = false;
    const wantsUp = forced || this.input.consume('KeyE') || this.input.consumeJump() ||
      ((this.input.moveAxes().x !== 0 || this.input.moveAxes().y !== 0) && this.seatPhase === 'seated');
    this.seatT += dt;

    switch (this.seatPhase) {
      case 'align': {
        const t = Math.min(1, this.seatT / this.alignTime);
        const e = t * t * (3 - 2 * t);
        pos.x = THREE.MathUtils.lerp(this._from.x, s.stand.x, e);
        pos.z = THREE.MathUtils.lerp(this._from.z, s.stand.z, e);
        pos.y = s.stand.y;
        this.yaw = this.fromYaw + angleDelta(this.fromYaw, s.yaw) * Math.min(1, t * 1.6);
        if (t >= 1) {
          this.yaw = s.yaw;
          this.seatPhase = 'down'; this.seatT = 0;
          anim.transitionTo('sitDown', 0.25, { restart: true });
        }
        break;
      }
      case 'down':
        if (anim.finished('sitDown')) {
          this.seatPhase = s.kind === 'desk' ? 'slideIn' : 'seated';
          this.seatT = 0;
          if (s.kind === 'desk') { this.state = STATES.WORK; this.startWork('typing', 0.8); }
          else this.startBenchSit();
        }
        break;
      case 'slideIn':
      case 'slideOut': {
        const t = Math.min(1, this.seatT / I.slideTime);
        const e = t * t * (3 - 2 * t);
        const amount = (this.seatPhase === 'slideIn' ? e : 1 - e) * I.deskSlide;
        pos.x = s.stand.x + Math.sin(s.yaw) * amount;
        pos.z = s.stand.z + Math.cos(s.yaw) * amount;
        s.setChairOffset?.(amount);
        if (t >= 1) {
          if (this.seatPhase === 'slideIn') { this.seatPhase = 'seated'; }
          else { this.seatPhase = 'up'; anim.transitionTo('standUp', 0.3, { restart: true }); this.state = STATES.SIT; }
          this.seatT = 0;
        }
        break;
      }
      case 'seated':
        if (s.kind === 'desk' && !wantsUp) this.updateWork(dt);
        if (s.kind === 'bench' && !wantsUp) this.updateBenchSit(dt);
        if (wantsUp) {
          this.seatT = 0;
          if (s.kind === 'desk') { this.seatPhase = 'slideOut'; this.workActivity = null; anim.transitionTo('sitIdle', 0.5); }
          else { this.seatPhase = 'up'; anim.transitionTo('standUp', 0.3, { restart: true }); }
        }
        break;
      case 'up':
        if (anim.finished('standUp')) {
          this.mode = 'move';
          this.seat = null;
          this.state = null;
          this.idleTimer = 0;
          anim.transitionTo('idle', 0.35);
        }
        break;
    }
    this.root.rotation.y = this.yaw;
    this.nearbySeat = null;
  }
}

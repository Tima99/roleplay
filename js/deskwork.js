// =====================================================================
//  Desk-work animations, generated at load time (original work, CC0).
//
//  No free typing/desk clips exist for this rig, so we bake our own from
//  the seated "Sit idle" pose:
//    typing — hands on the keys (two-bone IK), per-finger taps, eyes on screen
//    read   — hands still on the laptop, eyes scanning lines of code
//    think  — stops typing, head tilts up, eyes drift up and aside
//    glance — hands still on the laptop, looks around the courtyard
//  Hands stay on the laptop in every activity; a contact pass lifts them
//  if any part of the hand would dip into the laptop or desk.
//  The player switches between them at random (see Player.updateWork).
//
//  Rig conventions (Ara 3D Gen game rig, Mixamo names): character faces
//  +Z, left side is +X, each bone's local +Y runs along the bone.
//  Layout is in the seated character's root space (after the chair slides
//  in) and matches the desks built in js/world.js.
// =====================================================================
import * as THREE from 'three';

export const DESK_LAYOUT = {
  deskTop: 0.79,                                    // desk surface height
  palmRest: new THREE.Vector3(0, 0.808, -0.37),     // laptop base top, front strip
  keys: new THREE.Vector3(0, 0.809, -0.28),         // keyboard centre
  screen: new THREE.Vector3(0, 0.93, -0.12),        // screen centre
  // Solid surfaces the hands must stay above (root space, see js/world.js).
  surfaces: [
    { minX: -0.17, maxX: 0.17, minZ: -0.39, maxZ: -0.15, top: 0.808 }, // laptop base
    { minX: -0.7, maxX: 0.7, minZ: -0.47, maxZ: 0.23, top: 0.79 },     // desk top
  ],
};

/** Height of the highest surface under (x, z), or -Infinity. */
export function surfaceHeight(x, z) {
  let h = -Infinity;
  for (const s of DESK_LAYOUT.surfaces) if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ && s.top > h) h = s.top;
  return h;
}

const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky'];
const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

const HEAD_BONES = new Set(['Neck', 'Head', 'HeadTop_End', 'Jaw', 'LeftEye', 'RightEye']);
// How much of the seated mocap's body rocking to keep (0 = frozen, 1 = full).
const BODY_MOTION = 0.15;

/**
 * Seated base pose: head/neck/eyes follow the looping "Sit idle" motion
 * fully (natural head movement), while the hips, spine and legs keep only
 * BODY_MOTION of it, so the back doesn't rock to and fro every loop.
 */
function applySeatedPose(clip, bones, t, cache) {
  const tt = t % clip.duration;
  for (const track of clip.tracks) {
    const [boneName, prop] = track.name.split('.');
    const bone = bones[boneName];
    if (!bone || (prop !== 'quaternion' && prop !== 'position')) continue;
    let ip = cache.get(track);
    if (!ip) { ip = { a: track.createInterpolant(), b: track.createInterpolant() }; cache.set(track, ip); }
    const k = HEAD_BONES.has(boneName) ? 1 : BODY_MOTION;
    const v0 = Array.from(ip.a.evaluate(0)), v1 = Array.from(ip.b.evaluate(tt));
    if (prop === 'quaternion') bone.quaternion.fromArray(v0).slerp(new THREE.Quaternion().fromArray(v1), k);
    else bone.position.fromArray(v0).lerp(new THREE.Vector3().fromArray(v1), k);
  }
}

function setWorldQuaternion(bone, worldQ) {
  const parentQ = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(parentQ.invert().multiply(worldQ));
  bone.updateMatrixWorld(true);
}

/** Rotate `bone` (world space) so the direction to `childWorld` becomes `dir`. */
function aimBone(bone, childWorld, dirWorld) {
  bone.getWorldPosition(_a);
  const cur = _b.copy(childWorld).sub(_a).normalize();
  const delta = _q.setFromUnitVectors(cur, _c.copy(dirWorld).normalize());
  setWorldQuaternion(bone, delta.multiply(bone.getWorldQuaternion(_q2)));
}

/** Analytic two-bone IK (world space): wrist to `target`, elbow towards `pole`. */
function solveArm(upper, lower, hand, target, pole) {
  const A = upper.getWorldPosition(new THREE.Vector3());
  const B = lower.getWorldPosition(new THREE.Vector3());
  const C = hand.getWorldPosition(new THREE.Vector3());
  const l1 = A.distanceTo(B), l2 = B.distanceTo(C);
  const toT = target.clone().sub(A);
  const d = THREE.MathUtils.clamp(toT.length(), Math.abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);
  const dir = toT.normalize();
  const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const toPole = pole.clone().sub(A);
  const perp = toPole.sub(dir.clone().multiplyScalar(toPole.dot(dir))).normalize();
  const elbow = A.clone().addScaledVector(dir, cosA * l1).addScaledVector(perp, sinA * l1);
  aimBone(upper, B, elbow.clone().sub(A));
  const B2 = lower.getWorldPosition(new THREE.Vector3());
  const C2 = hand.getWorldPosition(new THREE.Vector3());
  aimBone(lower, C2, A.clone().addScaledVector(dir, d).sub(B2));
}

/** World rotation whose local +Y = `yAxis` and local +Z ≈ `zHint`. */
function basisQuaternion(yAxis, zHint) {
  const y = yAxis.clone().normalize();
  const x = new THREE.Vector3().crossVectors(y, zHint).normalize();
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

const smooth = (t) => t * t * (3 - 2 * t);

/**
 * Build the desk-work clips.
 * @param {THREE.Object3D} model   character root (GLB scene)
 * @param {THREE.AnimationClip} sitIdle  seated idle clip of the same rig
 * @returns {{typing, read, think, glance, still}} AnimationClips
 */
export function createDeskClips(model, sitIdle) {
  const bones = {};
  model.traverse((b) => { if (b.isBone) bones[b.name] = b; });
  const need = ['LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand', 'Head', 'Neck', 'Spine2', 'LeftEye', 'RightEye'];
  for (const n of need) if (!bones[n]) throw new Error(`Desk clips: rig has no bone "${n}"`);
  const L = DESK_LAYOUT;

  // Generation poses the model directly; restore it afterwards.
  const saved = Object.values(bones).map((b) => [b, b.quaternion.clone(), b.position.clone()]);
  model.updateMatrixWorld(true);
  const modelQ = model.getWorldQuaternion(new THREE.Quaternion());
  const m2w = (v) => model.localToWorld(v.clone());
  const d2w = (v) => v.clone().applyQuaternion(modelQ);

  // ---------------- hand/surface contact ----------------
  // Skin vertices driven mainly by each hand's bones (hand + fingers).
  let skin = null;
  model.traverse((o) => { if (o.isSkinnedMesh && o.material?.name === 'Skin') skin = o; });
  const handVerts = { Left: [], Right: [] };
  if (skin) {
    const si = skin.geometry.attributes.skinIndex, sw = skin.geometry.attributes.skinWeight, sb = skin.skeleton.bones;
    for (let v = 0; v < si.count; v++) {
      let best = 0, bi = 0;
      for (let c = 0; c < 4; c++) { const w = sw.getComponent(v, c); if (w > best) { best = w; bi = si.getComponent(v, c); } }
      const n = sb[bi]?.name || '';
      if (/^LeftHand/.test(n)) handVerts.Left.push(v);
      else if (/^RightHand/.test(n)) handVerts.Right.push(v);
    }
  }
  const lastArm = {};
  const _v = new THREE.Vector3();
  /** How far (m) the hand dips below the surface under it; negative = clearance. */
  const penetration = (side) => {
    let worst = -Infinity;
    for (const v of handVerts[side]) {
      skin.getVertexPosition(v, _v); skin.localToWorld(_v); model.worldToLocal(_v);
      const h = surfaceHeight(_v.x, _v.z);
      if (h > -Infinity) worst = Math.max(worst, h - _v.y);
    }
    return worst;
  };
  /** Lift each IK'd hand until its lowest point sits `clear` m above the surface. */
  const keepHandsAbove = (clear) => {
    if (!skin) return;
    for (const side of ['Left', 'Right']) {
      const a = lastArm[side];
      if (!a) continue;
      for (let i = 0; i < 4; i++) {
        const pen = penetration(side);
        if (pen === -Infinity || pen <= -clear + 1e-4) break;
        a.target.y += pen + clear;
        P.arm(side, a.target, a.opts);
      }
    }
  };

  // ---------------- pose helpers ----------------
  const P = {
    spine(pitch, yaw = 0) {
      bones.Spine2.quaternion.multiply(_q.setFromAxisAngle(AX.x, pitch)).multiply(_q.setFromAxisAngle(AX.y, yaw));
      model.updateMatrixWorld(true);
    },
    /** pitch > 0 looks down, yaw > 0 turns to his left (+X), roll tilts. */
    head(pitch, yaw = 0, roll = 0) {
      for (const [b, k] of [[bones.Neck, 0.4], [bones.Head, 0.6]]) {
        b.quaternion.multiply(_q.setFromAxisAngle(AX.y, yaw * k))
          .multiply(_q.setFromAxisAngle(AX.x, pitch * k))
          .multiply(_q.setFromAxisAngle(AX.z, roll * k));
      }
      model.updateMatrixWorld(true);
    },
    /** Wrist to `target` (model space) with the palm orientation given. */
    arm(side, target, opts) {
      const { pole, fwd, thumb } = opts;
      lastArm[side] = { target: target.clone(), opts };
      const sx = side === 'Left' ? 1 : -1;
      solveArm(bones[side + 'Arm'], bones[side + 'ForeArm'], bones[side + 'Hand'], m2w(target),
        m2w(pole ?? new THREE.Vector3(sx * 0.45, 0.55, -0.8)));
      setWorldQuaternion(bones[side + 'Hand'], basisQuaternion(d2w(fwd), d2w(thumb ?? new THREE.Vector3(-sx, 0, 0))));
      model.updateMatrixWorld(true);
    },
    /** Finger curls per joint (proximal→distal); `extra(f)` adds per finger. */
    fingers(side, curl, extra = () => 0, thumbCurl = 0.2) {
      for (const f of FINGERS) {
        const e = extra(f);
        for (let j = 1; j <= 3; j++) {
          const b = bones[`${side}Hand${f}${j}`];
          if (b) b.quaternion.multiply(_q.setFromAxisAngle(AX.x, curl[j - 1] + e * (j === 1 ? 1 : 0.6)));
        }
      }
      for (let j = 1; j <= 3; j++) {
        const b = bones[`${side}HandThumb${j}`];
        if (b) b.quaternion.multiply(_q.setFromAxisAngle(AX.x, thumbCurl));
      }
      model.updateMatrixWorld(true);
    },
    /**
     * Point both eyes at a model-space target, clamped to a comfortable range
     * relative to the head. Looking down is limited because the eyelids don't
     * follow the eyeballs on this rig (the iris would vanish under the lid).
     */
    eyes(target) {
      const head = bones.Head;
      const headQ = head.getWorldQuaternion(new THREE.Quaternion());
      const headInv = headQ.clone().invert();
      for (const eye of [bones.LeftEye, bones.RightEye]) {
        const dir = m2w(target).sub(eye.getWorldPosition(new THREE.Vector3())).applyQuaternion(headInv).normalize();
        const yaw = THREE.MathUtils.clamp(Math.atan2(dir.x, dir.z), -0.45, 0.45);
        const pitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1)), -0.14, 0.22);
        const want = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).applyQuaternion(headQ);
        const eq = eye.getWorldQuaternion(new THREE.Quaternion());
        const cur = AX.y.clone().applyQuaternion(eq);
        setWorldQuaternion(eye, new THREE.Quaternion().setFromUnitVectors(cur, want).multiply(eq));
      }
    },
  };

  // Deterministic randomness (same clips every load).
  let seed = 1337;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const schedule = (duration, minGap, maxGap) => {
    const list = [];
    for (let t = rnd() * 0.4; t < duration - 0.2; t += minGap + rnd() * (maxGap - minGap)) list.push(t);
    return list;
  };
  const pulse = (list, t, len) => {
    let v = 0;
    for (const s of list) { const dt = t - s; if (dt >= 0 && dt < len) v = Math.max(v, Math.sin((dt / len) * Math.PI)); }
    return v;
  };

  const duration = sitIdle.duration * 2; // seamless loop over the sit-idle base

  /** Bake a clip: poseFn(t) runs after the sit-idle pose for each frame. */
  const poseCache = new Map();
  const bake = (name, poseFn, clear = 0.004, fps = 30) => {
    const frames = Math.round(duration * fps);
    const times = new Float32Array(frames + 1);
    const names = Object.keys(bones);
    const rec = Object.fromEntries(names.map((n) => [n, new Float32Array((frames + 1) * 4)]));
    const hips = new Float32Array((frames + 1) * 3);
    for (let i = 0; i <= frames; i++) {
      const t = (i / frames) * duration;
      times[i] = t;
      // Sit still: head moves naturally, the back barely rocks (see
      // applySeatedPose), plus slow, subtle breathing.
      applySeatedPose(sitIdle, bones, t, poseCache);
      bones.Spine2.quaternion.multiply(_q.setFromAxisAngle(AX.x, 0.01 * Math.sin((t / duration) * Math.PI * 2)));
      model.updateMatrixWorld(true);
      lastArm.Left = lastArm.Right = null;
      poseFn(t);
      keepHandsAbove(clear);
      for (const n of names) bones[n].quaternion.toArray(rec[n], i * 4);
      if (bones.Hips) bones.Hips.position.toArray(hips, i * 3);
    }
    const tracks = names.map((n) => new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, times, rec[n]));
    if (bones.Hips) tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, hips));
    return new THREE.AnimationClip(name, duration, tracks);
  };

  const wristRest = (sx, spread = 0.095) => new THREE.Vector3(sx * spread, L.palmRest.y + 0.062, L.palmRest.z - 0.035);

  // Every desk activity keeps both hands on the laptop in the typing
  // position. Only typing moves the fingers; the others change the head,
  // eyes and posture. Simple, and hands never leave the keyboard area.
  const taps = {};
  for (const side of ['Left', 'Right']) for (const f of FINGERS) taps[side + f] = schedule(duration, 0.22, 1.0);
  const handsOnLaptop = (t, typing) => {
    for (const [side, sx] of [['Left', 1], ['Right', -1]]) {
      const press = typing ? FINGERS.reduce((m, f) => Math.max(m, pulse(taps[side + f], t, 0.15)), 0) : 0;
      const drift = typing ? Math.sin(t * 1.3 + (sx > 0 ? 0 : 2.1)) * 0.012 + Math.sin(t * 3.7 + sx) * 0.004 : 0;
      P.arm(side, wristRest(sx).add(new THREE.Vector3(drift, 0.006 - press * 0.005, 0)),
        { fwd: new THREE.Vector3(-sx * 0.15, -0.1, 1) });
      P.fingers(side, [0.1, 0.22, 0.18], (f) => (typing ? pulse(taps[side + f], t, 0.15) * 0.45 : 0), 0.2);
    }
  };

  // ---------------- typing ----------------
  const SPINE = 0.065; // shared torso lean so switching activity never rocks the body
  const typing = bake('Desk: typing', (t) => {
    P.spine(SPINE);
    P.head(0.3, 0.03 * Math.sin(t * 0.7));
    handsOnLaptop(t, true);
    // eyes follow the line being typed, slowly
    P.eyes(L.screen.clone().add(new THREE.Vector3(0.05 * Math.sin(t * 0.9), -0.02 + 0.02 * Math.sin(t * 0.37), 0)));
  });

  // ---------------- read (hands still, eyes scan the code) ----------------
  const read = bake('Desk: reading', (t) => {
    P.spine(SPINE);
    P.head(0.27, 0.02 * Math.sin(t * 0.5));
    handsOnLaptop(t, false);
    // eyes scan a line left->right, jump back, next line down
    const line = (t / 0.85) % 1, row = Math.floor(t / 0.85) % 5;
    const x = line < 0.85 ? -0.07 + (line / 0.85) * 0.14 : 0.07 - ((line - 0.85) / 0.15) * 0.14;
    P.eyes(L.screen.clone().add(new THREE.Vector3(x, 0.04 - row * 0.02, 0)));
  });

  // ---------------- think (stop typing, head tilts up) ----------------
  const think = bake('Desk: thinking', (t) => {
    const sway = Math.sin((t / duration) * Math.PI * 2);
    P.spine(SPINE);
    P.head(-0.2 + 0.03 * Math.sin(t * 0.8), 0.12 * sway, 0.04);
    handsOnLaptop(t, false);
    P.eyes(new THREE.Vector3(0.6 * sway, 1.9, 2.5)); // up and slightly aside, iris stays visible
  });

  // ---------------- glance (hands still, look around) ----------------
  const glance = bake('Desk: looking around', (t) => {
    const u = (t / duration) * Math.PI * 2;
    const yaw = 0.45 * Math.sin(u) * smooth(Math.abs(Math.sin(u * 0.5)));
    P.spine(SPINE);
    P.head(0.02, yaw, 0.02);
    handsOnLaptop(t, false);
    P.eyes(new THREE.Vector3(Math.sin(yaw * 1.3) * 6, 1.4, 6));
  });

  // ---------------- still (benches: sit still, just breathe) ----------------
  const still = bake('Seated: still', () => {});

  for (const [b, q, p] of saved) { b.quaternion.copy(q); b.position.copy(p); }
  model.updateMatrixWorld(true);
  return { typing, read, think, glance, still };
}

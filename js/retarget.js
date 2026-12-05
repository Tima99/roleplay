// =====================================================================
//  Animation retargeting between humanoid skeletons.
//
//  Lets clips made for another rig (a T-pose Mixamo-style skeleton, a
//  different MakeHuman export, CMU-based packs…) drive the DEV LIFE
//  character. Method:
//   1. Rest alignment: rotate each target bone of the bind pose so it points
//      the same way as the matching source bone (top-down, bone -> child
//      direction). This puts the target into the source's rest pose, e.g. an
//      A-pose rig into a T-pose, without touching bone axes.
//   2. Per frame, per mapped bone ("world-space rest delta"):
//        delta       = sourceWorld(t) * inverse(sourceBindWorld)
//        targetWorld = delta * alignedTargetBindWorld
//        targetLocal = inverse(targetParentWorld(t)) * targetWorld
//  Bind poses come from each skin's inverse bind matrices, so it handles
//  different rest poses (T vs A), bone axis/roll conventions and body
//  proportions. Hips translation is scaled by the hip-height ratio.
//  Both rigs are expected to face the same way (+Z for Ara/Mixamo exports).
// =====================================================================
import * as THREE from 'three';

/** "mixamorig:LeftArm" / "mixamorigLeftArm" / "LeftArm" -> "leftarm" */
export const normalizeBoneName = (n) => n.replace(/^mixamorig[:_]?/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase();

function bindData(root) {
  let skinned = null;
  root.traverse((o) => { if (!skinned && o.isSkinnedMesh) skinned = o; });
  if (!skinned) throw new Error('retargetClip: no skinned mesh found');
  const { bones, boneInverses } = skinned.skeleton;
  const bind = new Map(); // bone -> world (armature space) bind quaternion + position
  const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  bones.forEach((b, i) => {
    m.copy(boneInverses[i]).invert().decompose(p, q, s);
    bind.set(b, { q: q.clone(), p: p.clone() });
  });
  return { bones, bind };
}

/**
 * @param {THREE.Object3D} sourceRoot  scene of the rig the clip was made for
 * @param {THREE.AnimationClip} clip    clip on the source rig
 * @param {THREE.Object3D} targetRoot  scene of the DEV LIFE character
 * @param {object} [o]
 * @param {Object<string,string>} [o.boneMap] target bone name -> source bone name
 *        (defaults to matching normalised names, e.g. Mixamo prefixes stripped)
 * @param {number} [o.fps=30]  resampling rate
 * @param {string} [o.hips='Hips'] target hips bone (gets translation)
 * @returns {THREE.AnimationClip}
 */
export function retargetClip(sourceRoot, clip, targetRoot, o = {}) {
  const fps = o.fps ?? 30;
  const src = bindData(sourceRoot), tgt = bindData(targetRoot);
  const srcByName = new Map(src.bones.map((b) => [normalizeBoneName(b.name), b]));

  // target bone -> source bone
  const map = new Map();
  for (const tb of tgt.bones) {
    const wanted = o.boneMap?.[tb.name] ?? tb.name;
    const sb = srcByName.get(normalizeBoneName(wanted));
    if (sb) map.set(tb, sb);
  }
  if (map.size < 10) throw new Error(`retargetClip: only ${map.size} bones matched; pass a boneMap`);

  // ---- 1. rest alignment (target bind pose -> source rest pose) ----
  const firstBoneChild = (b, pred) => b.children.find((c) => c.isBone && pred(c));
  const aligned = new Map(); // target bone -> aligned bind world quaternion
  const alignOrder = [];
  const walk = (b) => { alignOrder.push(b); b.children.forEach((c) => c.isBone && walk(c)); };
  tgt.bones.filter((b) => !b.parent?.isBone).forEach(walk);
  for (const tb of alignOrder) {
    const parentInherited = tb.parent?.isBone && aligned.has(tb.parent)
      ? aligned.get(tb.parent).clone().multiply(tgt.bind.get(tb.parent).q.clone().invert())
      : new THREE.Quaternion();
    let q = parentInherited.clone().multiply(tgt.bind.get(tb).q);
    const sb = map.get(tb);
    const tc = sb && firstBoneChild(tb, (c) => map.has(c));
    if (tc) {
      const tDir = tgt.bind.get(tc).p.clone().sub(tgt.bind.get(tb).p).applyQuaternion(parentInherited).normalize();
      const sDir = src.bind.get(map.get(tc)).p.clone().sub(src.bind.get(sb).p).normalize();
      if (tDir.lengthSq() > 0 && sDir.lengthSq() > 0) q = new THREE.Quaternion().setFromUnitVectors(tDir, sDir).multiply(q);
    }
    aligned.set(tb, q);
  }

  const tgtHips = tgt.bones.find((b) => b.name === (o.hips ?? 'Hips')) || tgt.bones[0];
  const srcHips = map.get(tgtHips);
  const hipScale = srcHips ? tgt.bind.get(tgtHips).p.y / src.bind.get(srcHips).p.y : 1;

  // Sample the source with a private mixer, then restore its pose.
  const saved = src.bones.map((b) => [b, b.quaternion.clone(), b.position.clone()]);
  const mixer = new THREE.AnimationMixer(sourceRoot);
  const action = mixer.clipAction(clip);
  action.play();

  const frames = Math.max(2, Math.round(clip.duration * fps) + 1);
  const times = new Float32Array(frames);
  const quats = new Map(tgt.bones.map((b) => [b, new Float32Array(frames * 4)]));
  const hipPos = new Float32Array(frames * 3);

  const srcRootInv = new THREE.Quaternion();
  const tgtWorld = new Map();
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), v = new THREE.Vector3();

  // Target bones in parent-before-child order.
  const order = [];
  const visit = (b) => { order.push(b); b.children.forEach((c) => c.isBone && visit(c)); };
  tgt.bones.filter((b) => !b.parent?.isBone).forEach(visit);

  for (let f = 0; f < frames; f++) {
    const t = Math.min(clip.duration, f / fps);
    times[f] = t;
    action.time = t;
    mixer.update(0);
    sourceRoot.updateMatrixWorld(true);
    sourceRoot.getWorldQuaternion(srcRootInv).invert();

    for (const tb of order) {
      const sb = map.get(tb);
      const parentWorld = tb.parent?.isBone ? tgtWorld.get(tb.parent) : null;
      let world;
      if (sb) {
        // source world rotation, relative to the source character root
        const sw = qa.copy(srcRootInv).multiply(sb.getWorldQuaternion(qb));
        const delta = sw.multiply(qb.copy(src.bind.get(sb).q).invert());
        world = delta.multiply(aligned.get(tb)).clone();
      } else {
        // unmapped: keep its bind-pose local rotation under the animated parent
        const bindLocal = parentWorld
          ? qa.copy(tgt.bind.get(tb.parent).q).invert().multiply(tgt.bind.get(tb).q)
          : qa.copy(tgt.bind.get(tb).q);
        world = (parentWorld ? parentWorld.clone().multiply(bindLocal) : bindLocal.clone());
      }
      tgtWorld.set(tb, world);
      const local = parentWorld ? qb.copy(parentWorld).invert().multiply(world) : world;
      local.toArray(quats.get(tb), f * 4);
    }

    if (srcHips) {
      // hips displacement from bind, in the source root's frame, scaled
      const sp = srcHips.getWorldPosition(v);
      sourceRoot.worldToLocal(sp);
      sp.sub(src.bind.get(srcHips).p).multiplyScalar(hipScale).add(tgt.bind.get(tgtHips).p);
      if (tgtHips.parent && !tgtHips.parent.isBone) tgtHips.parent.worldToLocal(targetRoot.localToWorld(sp));
      sp.toArray(hipPos, f * 3);
    }
  }

  mixer.stopAllAction();
  mixer.uncacheRoot(sourceRoot);
  for (const [b, q, p] of saved) { b.quaternion.copy(q); b.position.copy(p); }

  const tracks = [...quats].map(([b, arr]) => new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, arr));
  if (srcHips) tracks.push(new THREE.VectorKeyframeTrack(`${tgtHips.name}.position`, times, hipPos));
  return new THREE.AnimationClip(`${clip.name} (retargeted)`, clip.duration, tracks);
}
